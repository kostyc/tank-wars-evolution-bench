// Computer players: target choice (Aggression), aim (Intelligence),
// weapon choice and shopping (Skill).
import { BY_ID, SHOP, PHYS } from './data.js';
import { predict } from './physics.js';
import { clamp } from './rng.js';
import { relation } from './battle.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function leaderScore(p) {
  return p.wins * 10000 + p.earned;
}

// ---------------- Aggression ----------------
export function chooseTarget(b, me, rng) {
  const foes = b.enemies(me);
  if (!foes.length) return null;
  const agg = me.p.agg;
  const nearest = foes.reduce((a, c) => (dist(me, c) < dist(me, a) ? c : a));
  if (agg <= 1) return nearest;
  const k = (agg - 1) / 4; // 0.25 .. 1
  const leader = foes.reduce((a, c) => (leaderScore(c.p) > leaderScore(a.p) ? c : a));
  let best = null, bs = -Infinity;
  for (const f of foes) {
    let s = -(dist(me, f) / 640) * (1.6 - k * 1.3);
    if (f === leader && leaderScore(f.p) > 0) s += 1.0 * k;
    s += ((PHYS.maxHp - f.hp) / PHYS.maxHp) * 1.4 * k;
    if (f.hp <= 35) s += 0.5 * k;
    if (me.lastHitBy === f.id) s += 1.1 * k;
    s += rng.range(0, 0.3) * (1.2 - k);
    if (s > bs) { bs = s; best = f; }
  }
  return best;
}

// ---------------- Intelligence ----------------
function missDist(r, target) {
  if (r.hit === target) return 0;
  const d = Math.hypot(r.x - target.x, r.y - (target.y - 4));
  return r.out ? d + 400 : d;
}

// Full ballistic search over angle and power using the real physics.
export function solveShot(b, me, target, opts = {}) {
  const wind = opts.wind ?? b.wind;
  const dir = target.x >= me.x ? 1 : -1;
  const angles = opts.angles || [45, 55, 65, 35, 75, 82];
  const evalShot = (a, p, dt) => {
    const r = predict(b.terrain, b.tanks, me, a, p, wind, b.walls, { dt, target: opts.near ? target : null });
    let d = opts.near ? Math.min(missDist(r, target), r.minD + 6) : missDist(r, target);
    if (r.hit === target) d = 0;
    if (Math.hypot(r.x - me.x, r.y - me.y) < (opts.safe || 20)) d += 300;
    return d;
  };
  let best = { a: dir > 0 ? 60 : 120, p: 60, d: Infinity };
  const cands = [];
  for (const base of angles) {
    const a = dir > 0 ? base : 180 - base;
    let local = { a, p: 50, d: Infinity };
    for (let p = 15; p <= 100; p += 6) {
      const d = evalShot(a, p, 1 / 30);
      if (d < local.d) local = { a, p, d };
    }
    cands.push(local);
  }
  cands.sort((u, v) => u.d - v.d);
  for (const c of cands.slice(0, opts.refine || 2)) {
    let cur = { ...c, d: evalShot(c.a, c.p, PHYS.dt) };
    for (const [sa, sp] of [[3, 3], [1.5, 1.5], [0.7, 0.7], [0.3, 0.3]]) {
      for (let it = 0; it < 4; it++) {
        let moved = false;
        for (const [da, dp] of [[0, sp], [0, -sp], [sa, 0], [-sa, 0]]) {
          const a = clamp(cur.a + da, 0, 180), p = clamp(cur.p + dp, 5, 100);
          const d = evalShot(a, p, PHYS.dt);
          if (d < cur.d) { cur = { a, p, d }; moved = true; }
        }
        if (!moved || cur.d === 0) break;
      }
    }
    if (cur.d < best.d) best = cur;
    if (best.d === 0) break;
  }
  if (best.d > 30 && !opts.wide) {
    // Blocked: try lobbing high or going the long way round via walls.
    const extra = solveShot(b, me, target, { ...opts, wide: true, angles: [87, 84, 79, 72, 60, 40, 25, 15, 100, 120], refine: 3 });
    if (extra.d < best.d) best = extra;
  }
  return best;
}

// Open-loop estimate ignoring wind and terrain.
function roughShot(me, target, elev = 55) {
  const dx = target.x - me.x, dy = me.y - target.y;
  const a = (elev * Math.PI) / 180;
  const X = Math.abs(dx);
  const denom = 2 * Math.cos(a) ** 2 * (X * Math.tan(a) - dy);
  const v = denom > 1 ? Math.sqrt((PHYS.gravity * X * X) / denom) : PHYS.maxSpeed * 0.8;
  return { a: dx >= 0 ? elev : 180 - elev, p: clamp((v / PHYS.maxSpeed) * 100, 10, 100) };
}

export function aim(b, me, target, rng, weapon) {
  const lvl = me.p.int;
  const w = BY_ID[weapon];
  if (w.kind === 'rail') {
    const o = { x: me.x, y: me.y - 5 };
    let a = (Math.atan2(-(target.y - 4 - o.y), target.x - o.x) * 180) / Math.PI;
    if (a < -90) a += 360;
    a = clamp(a + rng.gauss() * [0, 12, 6, 3, 1.5, 0.5][lvl], 0, 180);
    return { a, p: me.power };
  }
  const dir = target.x >= me.x ? 1 : -1;
  const mem = me.ai.mem[target.id];
  let s;
  if (lvl === 1) {
    const e = rng.range(20, 85);
    s = { a: dir > 0 ? e : 180 - e, p: rng.range(25, 95) };
    if (rng.chance(0.15)) s.a = rng.range(10, 170);
  } else if (lvl === 2) {
    s = roughShot(me, target, 60);
    s.a += rng.gauss() * 4;
    s.p += rng.gauss() * 6;
  } else if (lvl === 3) {
    // Bracket: start from a rough guess, then correct from the last miss.
    if (mem && mem.impact && Math.abs(mem.tx - target.x) < 40) {
      const err = (target.x - mem.impact.x) * dir; // + means short
      const adj = clamp(err * 0.12, -12, 12);
      s = { a: mem.a, p: mem.p + adj + rng.gauss() * 1.2 };
      if (Math.abs(mem.impact.x - me.x) < 40 || s.p > 100) s = roughShot(me, target, Math.min(80, (dir > 0 ? mem.a : 180 - mem.a) + 10));
    } else {
      s = roughShot(me, target, 60);
      s.p += rng.gauss() * 4;
      s.a += rng.gauss() * 2;
    }
  } else if (lvl === 4) {
    s = solveShot(b, me, target, { wind: b.wind * 0.9, angles: [50, 65, 78, 85], refine: 2 });
    s = { a: s.a + rng.gauss() * 0.8, p: s.p + rng.gauss() * 1.1 };
  } else {
    let aimAt = target;
    if (w.kind === 'roller') {
      // Land uphill of the target so the roller comes down onto it.
      const l = b.terrain.surface(target.x - 25), r = b.terrain.surface(target.x + 25);
      const off = l < r ? -22 : 22;
      if (Math.min(l, r) < target.y - 4) aimAt = ghost(b, target, off);
    } else if (w.kind === 'digger') {
      aimAt = ghost(b, target, -dir * 25);
    }
    const safe = w.radius > 30 ? w.radius : 20;
    s = solveShot(b, me, aimAt, { safe });
    if (w.kind === 'homing' && s.d > 20) s = solveShot(b, me, aimAt, { safe, near: true });
    if (aimAt !== target && s.d > 25) s = solveShot(b, me, target, { safe });
    s = { a: s.a + rng.gauss() * 0.35, p: s.p + rng.gauss() * 0.45 };
  }
  return { a: clamp(s.a, 0, 180), p: clamp(s.p, 5, 100) };
}

function ghost(b, t, off) {
  const x = clamp(Math.round(t.x + off), 5, b.terrain.w - 6);
  return { id: -1, x, y: b.terrain.surface(x), alive: true, ghost: true };
}

// ---------------- Skill: weapon choice ----------------
function obstruction(b, me, t) {
  let worst = 0;
  for (let i = 1; i < 20; i++) {
    const f = i / 20;
    const x = me.x + (t.x - me.x) * f;
    const y = me.y - 6 + (t.y - me.y) * f;
    worst = Math.max(worst, y - b.terrain.surface(x));
  }
  return worst;
}

export function weaponValue(b, me, t, w) {
  const d = dist(me, t);
  const shield = t.shield && !t.shield.deflect ? t.shield.hp : 0;
  const ehp = t.hp + shield;
  const T = b.terrain;
  const slope = Math.abs(T.surface(t.x - 20) - T.surface(t.x + 20));
  const valley = T.surface(t.x - 25) < t.y - 5 && T.surface(t.x + 25) < t.y - 5;
  const crowd = b.enemies(me).filter((o) => o !== t && dist(o, t) < Math.max(50, w.radius)).length;
  const block = obstruction(b, me, t);
  let dmg;
  switch (w.kind) {
    case 'rail':
      if (d > w.range - 5 || t.y - 4 > me.y - 5 + 2) return -1;
      dmg = w.damage * 1.15; break;
    case 'split': dmg = w.damage * 1.8 + crowd * 15 - (block > 40 ? 10 : 0); break;
    case 'cluster': dmg = w.damage * 2.4 + crowd * 10; break;
    case 'roller': dmg = w.damage * (valley ? 1.3 : slope > 12 ? 1.05 : 0.7); break;
    case 'bouncer': dmg = w.damage * 1.5 + crowd * 10; break;
    case 'digger': dmg = w.damage * (block > 15 ? 1.1 : 0.75); break;
    case 'napalm': dmg = valley ? 60 : slope > 10 ? 42 : 30; break;
    case 'homing': dmg = w.damage * 1.25 + (d > 300 ? 8 : 0); break;
    case 'quake': {
      // Bypasses shields; deadly near water.
      let v = 25 + (shield ? 30 : 0) + crowd * 10;
      if (T.water !== null && T.water - t.y < 50) v += 40;
      if (d < w.radius + 15) return -1;
      return v;
    }
    case 'dirt': return -1;
    default: dmg = w.damage * (w.radius > 30 ? 1.05 : 0.9);
  }
  if (t.shield && t.shield.deflect) return w.id === 'shell' ? 100 : 0; // pop it cheaply
  if (w.kind === 'blast' && d < w.radius + 18) return w.id === 'shell' ? 1 : -1;
  if (['split', 'cluster', 'bouncer', 'napalm'].includes(w.kind) && d < 60) return -1;
  for (const o of b.tanks) if (o.alive && relation(me, o) === 'ally' && dist(o, t) < w.radius + 10) return -1;
  const useful = Math.min(dmg, ehp);
  const cost = w.price ? w.price / w.qty : 0;
  let v = useful - cost / 250;
  if (dmg >= ehp) v += 15;
  if (shield >= 50 && w.damage >= 80) v += 10;
  return v;
}

export function chooseWeapon(b, me, t, rng) {
  const owned = b.weaponsOf(me);
  const sk = me.p.skill;
  if (owned.length === 1) return 'shell';
  if (sk === 1) return rng.pick(owned).id;
  const usable = owned.filter((w) => w.kind !== 'dirt');
  if (sk === 2) return rng.chance(0.5) ? rng.pick(usable).id : usable.reduce((a, c) => (c.damage > a.damage ? c : a)).id;
  if (sk === 3) {
    const safe = usable.filter((w) => (w.kind !== 'rail' || dist(me, t) < w.range) && dist(me, t) > w.radius + 15);
    if (!safe.length) return 'shell';
    return safe.reduce((a, c) => (c.price / (c.qty || 1) > a.price / (a.qty || 1) ? c : a)).id;
  }
  let best = 'shell', bv = -Infinity;
  for (const w of usable) {
    const v = weaponValue(b, me, t, w) + (sk === 4 ? rng.range(-10, 10) : 0);
    if (v > bv) { bv = v; best = w.id; }
  }
  return best;
}

// Decide everything for this turn. Returns a plan the caller executes.
export function planTurn(b, rng) {
  const me = b.tank;
  const { skill, int } = me.p;
  if (skill >= 2 || rng.chance(0.3)) b.raiseShield(me);

  let target = chooseTarget(b, me, rng);
  // Movement: escape burial, water edges, or crowding.
  let moved = 0;
  const drive = (dir, n) => { for (let i = 0; i < n; i++) { if (!b.move(dir, me) || b.over || b.tank !== me) break; moved += dir; } };
  if (b.buried(me)) drive(target && target.x < me.x ? 1 : -1, 15);
  else if (skill >= 3 && target) {
    const T = b.terrain;
    const away = target.x > me.x ? -1 : 1;
    const safeAhead = (dir) => T.water === null || T.surface(me.x + dir * 30) < T.water - 15;
    if (dist(me, target) < 70 && safeAhead(away)) drive(away, 30);
    else if (T.water !== null && T.water - me.y < 25) {
      const up = T.surface(me.x - 20) < T.surface(me.x + 20) ? -1 : 1;
      if (safeAhead(up)) drive(up, 20);
    }
  } else if (skill <= 2 && rng.chance(0.2) && b.terrain.water === null) drive(rng.chance(0.5) ? 1 : -1, 15);
  if (b.over || b.tank !== me || !me.alive) return null;
  if (!target.alive) target = chooseTarget(b, me, rng);

  const weapon = chooseWeapon(b, me, target, rng);
  let s = aim(b, me, target, rng, weapon);
  // Mid-level CPUs use a tracer to correct their first shot at a target.
  if (int >= 2 && int <= 4 && b.ammo(me, 'tracer') > 0 && BY_ID[weapon].kind !== 'rail') {
    b.setAngle(s.a); b.setPower(s.p);
    const r = predict(b.terrain, b.tanks, me, me.angle, me.power, b.wind, b.walls, { path: true });
    b.consume(me, 'tracer');
    b.traces.push(r.path);
    b.emit('tracer', { tank: me.id });
    const dir = target.x >= me.x ? 1 : -1;
    if (!r.out) s = { a: s.a, p: clamp(s.p + clamp((target.x - r.x) * dir * 0.1, -10, 10), 5, 100) };
  }
  return { target, weapon, a: s.a, p: s.p, moved };
}

export function remember(b, me, plan) {
  if (!plan || !b.lastShot) return;
  me.ai.mem[plan.target.id] = { a: plan.a, p: plan.p, impact: b.lastShot.impact, tx: plan.target.x };
}

export function applyPlan(b, plan) {
  b.setWeapon(plan.weapon);
  b.setAngle(plan.a);
  b.setPower(plan.p);
  return b.fire();
}

// ---------------- Skill: shopping ----------------
const PRIORITY = [
  ['shield2', 1], ['heavy', 5], ['homing', 3], ['mininuke', 2], ['chute', 3], ['repair', 2],
  ['shield3', 1], ['autodef', 2], ['nuke', 1], ['napalm', 3], ['railgun', 3], ['roller', 4],
  ['splitter', 3], ['deflector', 2], ['cluster', 3], ['bouncer', 3], ['digger', 4], ['quake', 2], ['fuel', 1],
];

export function cpuShop(p, buy, rng, roundsLeft) {
  const have = (id) => p.inv[id] || 0;
  const sk = p.skill;
  if (sk === 1) {
    for (let i = 0; i < 6; i++) {
      const afford = SHOP.filter((it) => it.price <= p.money);
      if (!afford.length || rng.chance(0.25)) break;
      buy(rng.pick(afford).id);
    }
    return;
  }
  if (sk === 2) {
    const pool = ['heavy', 'heavy', 'cluster', 'bouncer', 'roller', 'shield1', 'mininuke', 'fuel', 'tracer', 'dirt', 'splitter'];
    for (let i = 0; i < 8; i++) buy(rng.pick(pool));
    return;
  }
  if (sk === 3) {
    for (const [id, n] of [['shield1', 2], ['heavy', 5], ['chute', 3], ['tracer', 2], [rng.pick(['mininuke', 'napalm', 'splitter', 'roller', 'digger', 'quake', 'railgun', 'bouncer']), 2], ['shield2', 1], ['cluster', 3], ['homing', 3], ['repair', 2], ['nuke', 1]]) {
      if (have(id) < n) buy(id);
    }
    return;
  }
  // Skilled buyers keep a reserve toward a key item unless this is the last buy.
  const last = roundsLeft <= 1;
  const saving = !last && !have('nuke') && !have('shield3');
  const reserve = saving ? (sk === 5 ? 800 : 400) : 0;
  const list = sk === 4 ? [...PRIORITY.slice(0, 10), ['tracer', 1], ['bouncer', 3]] : PRIORITY;
  // Spend big first when the savings goal is reached.
  if (sk === 5) for (const id of ['shield3', 'nuke']) if (!have(id) && p.money >= BY_ID[id].price + 600) buy(id);
  for (let pass = 0; pass < (last ? 3 : 1); pass++) {
    for (const [id, n] of list) {
      const it = BY_ID[id];
      const essential = id === 'shield2' || id === 'heavy' || id === 'chute';
      if (id === 'shield2' && (have('shield3') || (p.shield && p.shield.hp >= 40))) continue;
      if (have(id) >= n * (pass + 1)) continue;
      if (p.money - it.price < (essential ? 0 : reserve)) continue;
      buy(id);
    }
  }
  if (!have('shield1') && !have('shield2') && !have('shield3') && !p.shield) buy('shield1');
}
