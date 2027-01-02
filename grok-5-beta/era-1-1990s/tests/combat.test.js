import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, ITEMS, BY_ID, ECON, PHYS } from '../src/core/data.js';
import { blastDamage, fallDamage } from '../src/core/physics.js';
import { damageMoney, killMoney, interest, pay } from '../src/core/economy.js';
import { Terrain } from '../src/core/terrain.js';
import { battle, drop, events } from './helpers.js';

test('all 14 weapons and 9 items exist', () => {
  assert.equal(WEAPONS.length, 14);
  assert.equal(ITEMS.length, 9);
  assert.equal(BY_ID.shell.price, 0);
});

test('damage table: blast sizes ascend and fall off with distance', () => {
  const ids = ['shell', 'heavy', 'mininuke', 'nuke'];
  for (let i = 1; i < 4; i++) {
    assert.ok(BY_ID[ids[i]].radius > BY_ID[ids[i - 1]].radius);
    assert.ok(BY_ID[ids[i]].damage > BY_ID[ids[i - 1]].damage);
  }
  for (const w of WEAPONS) {
    assert.equal(blastDamage(w.damage, w.radius, 0), w.damage);
    assert.ok(blastDamage(w.damage, w.radius, w.radius) <= w.damage);
    assert.equal(blastDamage(w.damage, w.radius, w.radius + PHYS.tankHalfW), 0);
  }
  assert.equal(fallDamage(PHYS.fallSafe), 0);
  assert.equal(fallDamage(PHYS.fallSafe + 50), 30);
});

test('money table', () => {
  assert.equal(damageMoney(10, 'enemy'), 10 * ECON.perDamage);
  assert.ok(damageMoney(10, 'self') < 0);
  assert.ok(damageMoney(10, 'ally') < 0);
  assert.equal(killMoney('enemy'), ECON.kill);
  assert.ok(killMoney('ally') < 0);
  assert.ok(ECON.win > ECON.kill);
  assert.equal(interest(1000), 50);
  assert.equal(interest(1e6), ECON.interestCap);
  const p = { money: 5, earned: 0 };
  pay(p, -100);
  assert.equal(p.money, 0);
});

test('damage and kills pay out; self damage costs', () => {
  const b = battle([100, 400, 600]);
  const [a, v] = b.tanks;
  b.hurt(v, 20, a);
  assert.equal(a.p.money, 5000 + 20 * ECON.perDamage);
  b.hurt(v, 500, a);
  assert.equal(a.p.money, 5000 + 100 * ECON.perDamage + ECON.kill);
  assert.equal(a.p.kills, 1);
  const m = a.p.money;
  b.hurt(a, 10, a);
  assert.equal(a.p.money, m - 10 * ECON.selfPerDamage);
});

test('hitting allies costs money and teams win together', () => {
  const b = battle([100, 300, 500], { extra: [{ team: 'A' }, { team: 'A' }, { team: 'B' }] });
  b.hurt(b.tanks[1], 10, b.tanks[0]);
  assert.ok(b.tanks[0].p.money < 5000);
  b.hurt(b.tanks[2], 100, b.tanks[0]);
  assert.ok(b.checkOver());
  assert.equal(b.winners.length, 2);
});

test('death explosion hurts neighbours', () => {
  const b = battle([100, 400, 416, 600]);
  b.hurt(b.tanks[1], 100, b.tanks[0]);
  assert.ok(b.tanks[2].hp < 100);
});

test('shields absorb their rated damage then break', () => {
  for (const [id, hp] of [['shield1', 25], ['shield2', 50], ['shield3', 100]]) {
    const b = battle([100, 400], { extra: [{ inv: { [id]: 1 } }] });
    assert.ok(b.raiseShield());
    assert.equal(b.phase, 'aim');
    b.hurt(b.tanks[0], hp + 10, b.tanks[1]);
    assert.equal(b.tanks[0].hp, 90);
    assert.equal(b.tanks[0].shield, null);
  }
});

test('deflector bounces one shell and breaks', () => {
  const b = battle([100, 400]);
  b.tanks[1].shield = { id: 'deflector', hp: 0, deflect: true };
  const s = drop(b, 'shell', 404);
  while (b.tanks[1].shield) b.step();
  assert.ok(s.vy < 0);
  assert.equal(events(b, 'deflect').length, 1);
});

test('auto-defense raises the best shield', () => {
  const b = battle([100, 400], { extra: [{}, { inv: { autodef: 1, shield1: 1, shield3: 1, chute: 1 } }] });
  drop(b, 'heavy', 400);
  b.resolve();
  assert.equal(b.tanks[1].hp, 100);
  assert.equal(b.tanks[1].shield.id, 'shield3');
  assert.equal(b.tanks[1].p.inv.autodef, 0);
});

test('falling hurts unless a parachute is held', () => {
  for (const chute of [0, 1]) {
    const b = battle([100, 400], { terrain: Terrain.flat(200), extra: [{}, { inv: { chute } }] });
    for (let x = 380; x <= 420; x++) b.terrain.setTop(x, 260);
    b.terrain.touch(380, 420);
    b.phase = 'flight';
    b.resolve();
    assert.equal(b.tanks[1].y, 260);
    assert.equal(b.tanks[1].hp, chute ? 100 : 100 - fallDamage(60));
  }
});

test('water kills', () => {
  const t = Terrain.flat(300);
  t.water = 330;
  const b = battle([100, 400], { terrain: t });
  for (let x = 380; x <= 420; x++) t.setTop(x, 380);
  b.phase = 'flight';
  b.resolve();
  assert.ok(b.over);
  assert.equal(b.winners[0].id, 0);
});

test('movement burns fuel and fuel cans refill', () => {
  const b = battle([100, 400], { extra: [{ inv: { fuel: 1 } }] });
  assert.ok(b.move(1));
  assert.equal(b.tank.x, 101);
  assert.equal(b.tank.fuel, PHYS.baseFuel - 1);
  b.tank.fuel = 0;
  assert.ok(b.move(1));
  assert.equal(b.tank.fuel, PHYS.fuelPerCan - 1);
  b.tank.fuel = 0;
  assert.ok(!b.move(1));
});

test('repair kit heals 30 at turn start', () => {
  const b = battle([100, 400], { extra: [{}, { inv: { repair: 1 } }] });
  b.tanks[1].hp = 50;
  b.endTurn();
  assert.equal(b.tanks[1].hp, 80);
});

test('tracer draws a path, does no damage and keeps the turn', () => {
  const b = battle([100, 400], { extra: [{ inv: { tracer: 1 } }] });
  const n = b.terrain.count();
  assert.ok(b.fireTracer());
  b.resolve();
  assert.equal(b.current, 0);
  assert.ok(b.traces[0].length > 10);
  assert.equal(b.terrain.count(), n);
  assert.ok(!b.fireTracer());
});

test('angle and power are clamped', () => {
  const b = battle();
  b.setAngle(500); b.setPower(-5);
  assert.equal(b.tank.angle, 180);
  assert.equal(b.tank.power, 0);
});
