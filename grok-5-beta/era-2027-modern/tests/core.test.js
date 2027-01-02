import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, ECONOMY, RULES, WEAPONS, WEAPON, ITEMS, ITEM, PRESETS, blastDamage, fallDamage, interestOn } from '../src/core/config.js';
import { Rng } from '../src/core/rng.js';
import { Terrain } from '../src/core/terrain.js';
import { launchVelocity, integrate, applyWalls, traceShot, newWind, driftWind } from '../src/core/physics.js';
import { Match } from '../src/core/game.js';
import { computeAim, chooseTarget, chooseWeapon, cpuShop, runUntilSettled, playCpuTurn } from '../src/core/ai.js';
import { runSim } from '../src/core/sim.js';

const cpu = (o = {}) => ({ name: 'c', type: 'cpu', int: 3, skill: 3, agg: 3, ...o });

function arena(n = 2, xs = [200, 700, 1000], o = {}) {
  const m = new Match({ seed: 'test', rounds: 3, walls: 'open', terrain: 'flat', players: Array.from({ length: n }, (_, i) => cpu({ name: 'P' + i, ...o })) });
  m.wind = 0;
  m.tanks.forEach((t, i) => { t.x = xs[i]; t.y = m.terrain.surface(xs[i]); });
  return m;
}
function give(m, id, n = 5) { m.player.inv[id] = n; m.selectWeapon(id); }
function shootAt(m, id, target = m.tanks[1]) {
  give(m, id);
  const a = computeAim(m, m.tank, target, id);
  m.setAim(a.angle, a.power);
  m.drainEvents();
  m.fire();
  runUntilSettled(m);
  return m.drainEvents();
}

// ---------- physics ----------
test('launch velocity follows angle and power', () => {
  const v = launchVelocity(90, 100);
  assert.ok(Math.abs(v.vx) < 1e-9 && Math.abs(v.vy - WORLD.maxSpeed) < 1e-9);
  assert.ok(launchVelocity(180, 50).vx < 0);
  assert.equal(Math.hypot(...Object.values(launchVelocity(45, 0))), 0);
});

test('projectile follows a ballistic arc', () => {
  const p = { x: 0, y: 0, ...launchVelocity(45, 50) };
  const v0 = p.vy;
  let apex = 0, t = 0;
  do { integrate(p, 0); t += WORLD.dt; apex = Math.max(apex, p.y); } while (p.y > 0);
  const expectApex = (v0 * v0) / (2 * WORLD.gravity);
  const expectRange = (WORLD.maxSpeed * 0.5) ** 2 / WORLD.gravity;
  assert.ok(Math.abs(apex - expectApex) / expectApex < 0.03);
  assert.ok(Math.abs(p.x - expectRange) / expectRange < 0.03);
});

test('walls: open, wrap, bounce, concrete', () => {
  const mk = () => ({ x: -5, y: 100, vx: -100, vy: 0 });
  assert.equal(applyWalls(mk(), 'open'), 'out');
  let p = mk(); assert.equal(applyWalls(p, 'wrap'), 'wrap'); assert.equal(p.x, WORLD.width - 5);
  p = mk(); assert.equal(applyWalls(p, 'bounce'), 'bounce'); assert.ok(p.vx > 0 && p.x >= 0);
  p = mk(); assert.equal(applyWalls(p, 'concrete'), 'hit'); assert.ok(p.x >= 0);
});

// ---------- wind ----------
test('wind pushes projectiles sideways', () => {
  const terrain = new Terrain('flat');
  const shot = (wind) => traceShot({ x: 400, y: 160, angle: 60, power: 50, wind, walls: 'open', terrain }).x;
  assert.ok(shot(8) > shot(0) + 30);
  assert.ok(shot(-8) < shot(0) - 30);
});

test('wind is bounded and drifts gradually', () => {
  const r = new Rng('w');
  let w = newWind(r);
  for (let i = 0; i < 500; i++) {
    const n = driftWind(w, r);
    assert.ok(Math.abs(n - w) <= WORLD.windDrift + 0.11 && Math.abs(n) <= WORLD.windMax);
    w = n;
  }
});

test('same seed gives same terrain, wind and CPU play', () => {
  const a = runSim({ seed: 'abc', rounds: 3, players: 4 }), b = runSim({ seed: 'abc', rounds: 3, players: 4 });
  assert.deepEqual(a.rounds, b.rounds);
  assert.deepEqual(a.standings, b.standings);
  const mk = (seed) => new Match({ seed, players: [cpu(), cpu()] });
  assert.deepEqual(mk('x').terrain.top, mk('x').terrain.top);
  assert.notDeepEqual(mk('x').terrain.top, mk('y').terrain.top);
});

// ---------- terrain ----------
test('all terrain types generate valid ground', () => {
  for (const type of ['hills', 'mountains', 'canyons', 'islands']) {
    const t = new Terrain(type, new Rng(type));
    const pts = t.spawnPoints(8, new Rng(1));
    for (const x of pts) assert.ok(t.surface(x) > Math.max(0, t.water), type);
  }
});

test('craters remove dirt and unsupported dirt falls', () => {
  const t = new Terrain('flat');
  const h = t.surface(600);
  assert.ok(t.carve(600, h, 30) > 0);
  assert.ok(t.surface(600) <= h - 28);
  t.carve(300, 80, 30);
  assert.ok(!t.solid(300, 80) && t.solid(300, 140), 'tunnel exists');
  t.settleAll();
  assert.ok(t.solid(300, 80), 'tunnel filled');
  assert.ok(t.surface(300) < h - 50, 'surface dropped');
});

test('tanks fall and take fall damage unless parachuted', () => {
  for (const chute of [false, true]) {
    const m = arena(3);
    if (chute) m.players[1].inv.parachute = 1;
    const t = m.tanks[1];
    m.beginFlight(false); m.shot = { owner: 0, kills: [], damage: 0 };
    for (let c = m.terrain.col(650); c < m.terrain.col(750); c++) m.terrain.setColumn(c, 40);
    runUntilSettled(m);
    assert.equal(t.y, 40);
    if (chute) { assert.equal(t.hp, 100); assert.equal(m.players[1].inv.parachute, 0); }
    else assert.ok(Math.abs(100 - t.hp - fallDamage(120)) < 0.01);
  }
});

test('water kills tanks', () => {
  const m = new Match({ seed: 'w', terrain: 'islands', players: [cpu(), cpu(), cpu()] });
  const t = m.tank;
  for (let c = m.terrain.col(t.x - 30); c < m.terrain.col(t.x + 30); c++) m.terrain.setColumn(c, 20);
  for (let i = 0; i < 200; i++) m.step();
  assert.equal(t.alive, false);
});

// ---------- damage & money ----------
test('damage table and falloff', () => {
  assert.equal(WEAPONS.length, 14);
  assert.equal(ITEMS.length, 9);
  assert.ok(WEAPON.shell.radius < WEAPON.heavy.radius && WEAPON.heavy.radius < WEAPON.mininuke.radius && WEAPON.mininuke.radius < WEAPON.nuke.radius);
  assert.equal(blastDamage(40, 50, 0), 50);
  assert.equal(blastDamage(40, 50, 12), 50);
  assert.ok(Math.abs(blastDamage(40, 50, 26) - 30) < 1e-9);
  assert.equal(blastDamage(40, 50, 40), 0);
  assert.equal(fallDamage(RULES.fallSafe), 0);
  assert.equal(fallDamage(10000), RULES.fallMax);
});

test('money for damage, kills, self damage, wins and interest', () => {
  const m = arena(3);
  const [a, b] = m.players;
  m.damage(m.tanks[1], 20, 0);
  assert.equal(a.money, ECONOMY.startMoney + 20 * ECONOMY.perDamage);
  m.damage(m.tanks[0], 10, 0);
  assert.equal(a.money, ECONOMY.startMoney + 20 * ECONOMY.perDamage - 10 * ECONOMY.selfDamagePenalty);
  const before = a.money;
  m.damage(m.tanks[1], 500, 0);
  assert.equal(a.money, before + 80 * ECONOMY.perDamage + ECONOMY.killBonus);
  assert.equal(a.kills, 1);
  assert.equal(b.money, ECONOMY.startMoney);
  m.kill(m.tanks[2], -1, 'fall');
  const pre = a.money + ECONOMY.winBonus;
  m.endRound();
  assert.equal(a.wins, 1);
  assert.equal(a.money, pre + interestOn(pre));
  assert.equal(interestOn(1000), 50);
  assert.equal(interestOn(1e6), ECONOMY.interestCap);
  assert.ok(ECONOMY.winBonus > ECONOMY.killBonus);
});

test('death explosion damages nearby tanks', () => {
  const m = arena(3, [200, 700, 730]);
  m.damage(m.tanks[1], 100, 0);
  assert.ok(m.tanks[2].hp < 100);
});

// ---------- weapons ----------
test('every weapon fires and resolves', () => {
  for (const w of WEAPONS) {
    const m = arena(3, [400, 700, 1100], { int: 5 });
    const ev = shootAt(m, w.id);
    assert.notEqual(m.phase, 'flight', w.id);
    assert.ok(ev.some((e) => e.type === 'fire'));
    if (w.id === 'dirt') { assert.equal(m.tanks[1].hp, 100); assert.ok(m.tanks[1].buried); }
    else if (!['bouncer', 'cluster', 'splitter', 'digger'].includes(w.id)) assert.ok(m.tanks[1].hp < 100, `${w.id} should hurt`);
  }
});

test('splitter makes 5 warheads, cluster 8 bomblets, bouncer 3 blasts', () => {
  const count = (id, kind) => shootAt(arena(3, [150, 550, 1150], { int: 5 }), id).filter((e) => e.type === 'explode' && e.kind === kind).length;
  assert.equal(count('splitter', 'warhead'), 5);
  assert.equal(count('cluster', 'bomblet'), 9); // impact pop + 8
  assert.equal(count('bouncer', 'bouncer'), 3);
});

test('railgun pierces exactly one tank and has short range', () => {
  const m = arena(4, [200, 300, 400, 500]);
  give(m, 'railgun'); m.setAim(0, 50); m.fire(); runUntilSettled(m);
  assert.ok(m.tanks[1].hp < 100 && m.tanks[2].hp < 100);
  assert.equal(m.tanks[3].hp, 100);
  const far = arena(2, [100, 900]);
  give(far, 'railgun'); far.setAim(0, 50); far.fire(); runUntilSettled(far);
  assert.equal(far.tanks[1].hp, 100);
});

test('roller rolls downhill into a tank', () => {
  const m = arena(3, [100, 600, 1100]);
  for (let c = 0; c < m.terrain.cols; c++) { const x = c * 2; m.terrain.setColumn(c, 100 + Math.abs(x - 600) * 0.4); }
  m.tanks.forEach((t) => (t.y = m.terrain.surface(t.x)));
  m.shot = { owner: 0, kills: [], damage: 0 }; m.beginFlight(false);
  m.spawn({ kind: 'roller', owner: 0, x: 500, y: 200, vx: 0, vy: -50 });
  runUntilSettled(m);
  assert.ok(m.tanks[1].hp <= 100 - WEAPON.roller.damage + 1);
});

// ---------- defense ----------
test('shields absorb their rated damage', () => {
  for (const [id, hp] of [['shieldL', 25], ['shieldM', 50], ['shieldH', 100]]) {
    const m = arena(3);
    m.player.inv[id] = 1;
    assert.ok(m.raiseShield());
    assert.equal(m.phase, 'aim');
    m.damage(m.tank, hp + 10, 1);
    assert.equal(m.tank.hp, 90);
    assert.equal(m.tank.shield, null);
  }
});

test('deflector returns one shell', () => {
  const m = arena(3, [300, 700, 1100], { int: 5 });
  m.players[1].inv.deflector = 1; m.equipShield(m.tanks[1], 'deflector');
  const ev = shootAt(m, 'shell');
  assert.ok(ev.some((e) => e.type === 'deflect'));
  assert.equal(m.tanks[1].shield, null);
  assert.equal(m.tanks[1].hp, 100);
});

test('repair kit, fuel, tracer and auto-defense', () => {
  const m = arena(3, [300, 700, 1100], { int: 5 });
  m.tanks[1].hp = 50; m.players[1].inv.repair = 1;
  m.players[1].inv.shieldM = 1; m.tanks[1].auto = true;
  const f = m.player.fuel;
  assert.ok(m.move(1, 5) > 0); assert.equal(m.player.fuel, f - 5);
  m.player.inv.tracer = 1; m.setAim(60, 40);
  assert.ok(m.fireTracer()); runUntilSettled(m);
  assert.equal(m.phase, 'aim'); assert.equal(m.player.id, 0); assert.ok(m.tracer.points.length > 10);
  assert.equal(m.fireTracer(), false);
  const ev = shootAt(m, 'shell');
  assert.ok(ev.some((e) => e.type === 'autoDefense'));
  assert.equal(m.tanks[1].hp, 80);
  m.players[2].inv.autodef = 1; m.startRound();
  assert.ok(m.tanks[2].auto); assert.equal(m.players[2].inv.autodef, 0);
});

// ---------- match flow ----------
test('shop opens after every round, winner first; items carry over; ties by earnings', () => {
  const m = arena(3);
  m.setup.rounds = 2;
  m.kill(m.tanks[0], 2, 'x'); m.kill(m.tanks[1], 2, 'x'); m.endRound(); m.openShop();
  assert.equal(m.shopper.id, 2);
  assert.ok(m.buy(m.shopper, 'heavy'));
  assert.equal(m.buy(m.shopper, 'nope'), false);
  while (m.phase === 'shop') m.finishShopping();
  assert.equal(m.round, 2); assert.equal(m.players[2].inv.heavy, 5);
  m.kill(m.tanks[1], -1, 'x'); m.kill(m.tanks[2], -1, 'x'); m.endRound(); m.openShop();
  assert.equal(m.phase, 'shop');
  while (m.phase === 'shop') m.finishShopping();
  assert.equal(m.phase, 'matchEnd');
  assert.equal(m.standings()[0].id, 2);
});

test('turn timer ends a human turn', () => {
  const m = new Match({ seed: 1, timer: 15, players: [{ type: 'human' }, { type: 'human' }] });
  const first = m.player.id;
  for (let i = 0; i < 60 * 16; i++) m.step();
  assert.notEqual(m.player.id, first);
});

test('snapshot replay reproduces a shot', () => {
  const m = arena(3, [300, 700, 1100], { int: 5 });
  give(m, 'cluster');
  const a = computeAim(m, m.tank, m.tanks[1], 'cluster'); m.setAim(a.angle, a.power);
  const snap = m.snapshot();
  m.fire(); runUntilSettled(m);
  const r = Match.fromSnapshot(m, snap); r.fire(); runUntilSettled(r);
  assert.deepEqual(r.terrain.top, m.terrain.top);
  assert.equal(r.tanks[1].hp, m.tanks[1].hp);
});

// ---------- CPU ----------
test('intelligence 5 hits a still target at least 70% in calm wind', () => {
  let hits = 0, n = 0;
  for (let i = 0; i < 40; i++) {
    const m = new Match({ seed: 'aim' + i, walls: 'open', terrain: ['hills', 'mountains', 'canyons'][i % 3], players: [cpu({ int: 5 }), cpu(), cpu()] }, { record: false });
    m.wind = 0;
    const target = m.tanks[1];
    const a = computeAim(m, m.tank, target, 'shell');
    m.setAim(a.angle, a.power); m.fire(); runUntilSettled(m);
    n++; if (target.hp < 100) hits++;
  }
  assert.ok(hits / n >= 0.7, `hit rate ${hits / n}`);
});

test('higher intelligence aims better', () => {
  const rate = (int) => {
    let hits = 0;
    for (let i = 0; i < 30; i++) {
      const m = arena(2, [150 + i * 5, 650 + i * 10], { int });
      m.cpuRng[0] = new Rng(i);
      const a = computeAim(m, m.tank, m.tanks[1], 'shell');
      m.setAim(a.angle, a.power); m.fire(); runUntilSettled(m);
      if (m.tanks[1].hp < 100) hits++;
    }
    return hits;
  };
  assert.ok(rate(5) > rate(3) && rate(3) > rate(1));
});

test('aggression drives target choice', () => {
  const m = arena(3, [200, 350, 1000]);
  m.players[2].wins = 3; m.tanks[2].hp = 30;
  m.players[0].agg = 1; assert.equal(chooseTarget(m, m.tanks[0]).id, 1);
  m.players[0].agg = 5; assert.equal(chooseTarget(m, m.tanks[0]).id, 2);
});

test('skilled CPU picks sensible weapons and shops', () => {
  const m = arena(3, [200, 500, 1100], { skill: 5 });
  Object.assign(m.player.inv, { railgun: 1, dirt: 1, heavy: 1 });
  assert.equal(chooseWeapon(m, m.tank, m.tanks[1]), 'railgun');
  assert.notEqual(chooseWeapon(m, m.tank, m.tanks[2]), 'railgun');
  m.player.inv = {}; m.player.money = 8000;
  const bought = cpuShop(m, m.player);
  assert.ok(bought.some((b) => ITEM[b]?.shield) && bought.some((b) => WEAPON[b]));
  assert.equal(PRESETS.length, 5);
  playCpuTurn(m); runUntilSettled(m);
  assert.equal(m.phase, 'aim');
});
