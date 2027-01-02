import { WORLD, WEAPON, ITEM, CATALOG, RULES } from './config.js';
import { clamp } from './rng.js';
import { traceShot, tankCenter } from './physics.js';

// Per-level tuning, index = level - 1.
export const AIM = {
  angleErr: [22, 9, 6, 3, 0.6],
  powerErr: [16, 8, 5.5, 2.6, 0.5],
  windSense: [0, 0.4, 0.7, 0.9, 1],
  learn: [0, 0.75, 0.65, 0.6, 0.7], // error multiplier after each miss on the same target
  samples: [0, 10, 24, 48, 90],
};

// ---------- target choice (Aggression) ----------

export function chooseTarget(m, me) {
  const p = m.players[me.id], rng = m.cpuRng[me.id];
  const foes = m.tanks.filter((t) => t.alive && t.id !== me.id);
  if (!foes.length) return null;
  const dist = (t) => Math.hypot(t.x - me.x, t.y - me.y);
  if (p.agg === 1) return foes.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  const k = (p.agg - 1) / 4;
  const leader = m.standings().find((q) => q.id !== me.id && m.tanks[q.id].alive);
  let best = null, bs = -Infinity;
  for (const t of foes) {
    const q = m.players[t.id];
    let s = (1 - k) * (1 - dist(t) / WORLD.width) * 2;
    s += k * ((leader && leader.id === t.id ? 1.2 : 0) + q.wins * 0.15);
    s += k * (1 - t.hp / RULES.maxHp) * 1.6;
    if (t.id === me.grudge) s += k * 1.5;
    s += rng.next() * 0.5 * (1 - k * 0.7);
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

// ---------- weapon choice (Skill) ----------

function terrainBetween(m, a, b) {
  let peak = 0;
  for (let i = 1; i < 20; i++) {
    const f = i / 20, x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
    peak = Math.max(peak, m.terrain.surface(x) - y);
  }
  return peak;
}

function inValley(m, t) {
  return m.terrain.surface(t.x - 50) > t.y + 10 && m.terrain.surface(t.x + 50) > t.y + 10;
}

export function weaponScore(m, me, target, id) {
  const w = WEAPON[id];
  const d = Math.hypot(target.x - me.x, target.y - me.y);
  const shield = target.shield ? target.shield.hp : 0;
  const ehp = target.hp + shield;
  const block = terrainBetween(m, me, target);
  const crowd = m.tanks.filter((t) => t.alive && t.id !== me.id && t.id !== target.id && Math.abs(t.x - target.x) < Math.max(80, w.radius)).length;
  const valley = inValley(m, target);
  const cost = w.price ? w.price / w.bundle : 0;
  let exp;
  switch (w.kind) {
    case 'blast': exp = w.damage * (0.9 + w.radius / 250) + crowd * w.damage * 0.5; break;
    case 'split': exp = 72 + crowd * 18 - (block > 120 ? 10 : 0); break;
    case 'cluster': exp = 36 + crowd * 12 + (valley ? 10 : 0); break;
    case 'roll': exp = valley ? 68 : target.y < me.y - 40 ? 54 : 40; break;
    case 'bounce': exp = 48 + crowd * 8; break;
    case 'dig': exp = block > 60 || target.buried ? 55 : 30; break;
    case 'dirt': exp = -50; break;
    case 'napalm': exp = (valley ? 85 : 68) + (shield ? 8 : 0); break;
    case 'rail': exp = d < w.range - 20 && block < 40 && target.y >= me.y - 2 ? 90 : -100; break;
    case 'homing': exp = 50 + (5 - m.players[me.id].int) * 8; break;
    case 'quake': exp = (m.terrain.type === 'islands' ? 70 : m.terrain.type === 'hills' ? 34 : 46) + crowd * 12 + (shield ? 10 : 0); break;
    default: exp = 20;
  }
  if (target.shield?.type === 'deflector') return id === 'shell' ? 100 : w.count ? 60 : 0;
  if (['blast', 'split', 'cluster', 'quake', 'bounce', 'napalm'].includes(w.kind) && d < w.radius + 40) exp -= 80;
  if (exp >= ehp) exp = ehp + 15 + crowd * 15; // overkill has little extra value
  return exp - cost / 600;
}

export function chooseWeapon(m, me, target) {
  const p = m.players[me.id], rng = m.cpuRng[me.id];
  const owned = m.ownedWeapons(p).map((w) => w.id);
  if (owned.length === 1) return 'shell';
  if (p.skill === 1) return rng.pick(owned);
  const noise = [0, 70, 40, 15, 2][p.skill - 1];
  let best = 'shell', bs = -Infinity;
  for (const id of owned) {
    const s = weaponScore(m, me, target, id) + rng.range(-noise, noise);
    if (s > bs) { bs = s; best = id; }
  }
  return best;
}

// ---------- aiming (Intelligence) ----------

/** Search angle/power space for a shot that lands on the target. */
export function solveShot(m, me, target, { wind = m.wind, samples = 90, weapon = 'shell', rng } = {}) {
  const c = tankCenter(target);
  if (weapon === 'digger') c.y += 20;
  if (weapon === 'roller') c.y += 6;
  const dx = c.x - me.x;
  const right = dx >= 0;
  const evalShot = (angle, power) => {
    const r = traceShot({ x: me.x, y: me.y, angle, power, wind, walls: m.walls, terrain: m.terrain, target: c, maxTime: 10 });
    const miss = Math.hypot(r.x - c.x, r.y - c.y);
    let err = r.result === 'target' ? 0 : miss + r.closest * 0.25;
    if (r.result === 'out' || r.result === 'timeout') err += 200;
    if (Math.hypot(r.x - me.x, r.y - me.y) < 60) err += 500;
    return { angle, power, err, r };
  };
  let best = null;
  const consider = (a, pw) => {
    const s = evalShot(clamp(a, 2, 178), clamp(pw, 8, 100));
    if (!best || s.err < best.err) best = s;
    return s;
  };
  const refine = (start, rounds) => {
    let cur = start, sa = 4, sp = 4;
    for (let k = 0; k < rounds && cur.err > 0; k++) {
      const { angle, power } = cur;
      for (const [da, dp] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const s = consider(angle + da * sa, power + dp * sp);
        if (s.err < cur.err) cur = s;
      }
      sa *= 0.55; sp *= 0.55;
    }
    return cur;
  };
  // How forgiving a solution is to small aim errors.
  const robustness = (s) => {
    let e = 0;
    for (const [da, dp] of [[0.8, 0], [-0.8, 0], [0, 0.7], [0, -0.7]]) e += Math.min(150, evalShot(s.angle + da, s.power + dp).err);
    return e;
  };
  // Coarse sweep over a fan of elevations, with power estimated from range.
  const angles = Math.max(3, Math.round(Math.sqrt(samples)));
  const per = Math.max(3, Math.round(samples / angles));
  const fan = [];
  for (let i = 0; i < angles; i++) {
    const el = 25 + (60 * (i + 0.5)) / angles;
    const a = right ? el : 180 - el;
    const rad = (el * Math.PI) / 180;
    const ideal = Math.sqrt((Math.abs(dx) * WORLD.gravity) / Math.max(0.15, Math.sin(2 * rad)));
    const base = clamp((ideal / WORLD.maxSpeed) * 100, 15, 95);
    let local = null;
    for (let j = 0; j < per; j++) {
      const s = consider(a, base + (j - (per - 1) / 2) * (40 / per) + (rng ? rng.range(-1, 1) : 0));
      if (!local || s.err < local.err) local = s;
    }
    fan.push(local);
  }
  if (samples < 60) return refine(best, samples >= 40 ? 6 : 3);
  // Expert aim: refine several candidates and keep the most forgiving one.
  fan.sort((a, b) => a.err - b.err);
  let pick = null, score = Infinity;
  for (const cand of fan.slice(0, 4)) {
    const s = refine(cand, 6);
    const sc = s.err * 4 + robustness(s);
    if (sc < score) { score = sc; pick = s; }
  }
  return pick;
}

export function computeAim(m, me, target, weapon) {
  const p = m.players[me.id], rng = m.cpuRng[me.id];
  const L = p.int - 1;
  const c = tankCenter(target);
  const mem = me.mem;
  if (mem.target !== target.id || Math.abs((mem.tx ?? 0) - target.x) > 40) { mem.target = target.id; mem.tries = 0; mem.bias = null; }
  mem.tx = target.x;
  const shrink = Math.pow(AIM.learn[L], Math.min(mem.tries, 5));
  mem.tries++;

  if (weapon === 'railgun') {
    const a = (Math.atan2(c.y - (me.y + 10), c.x - me.x) * 180) / Math.PI;
    const ang = a < -90 ? 180 : a < 0 ? 0 : a;
    return { angle: clamp(ang + rng.gauss() * AIM.angleErr[L] * 0.5 * shrink, 0, 180), power: 50 };
  }

  let base;
  if (p.int === 1) {
    const el = rng.range(30, 75);
    base = { angle: c.x >= me.x ? el : 180 - el, power: rng.range(30, 85) };
    return base;
  }
  base = solveShot(m, me, target, { wind: m.wind * AIM.windSense[L], samples: AIM.samples[L], weapon, rng });
  // Mid-level CPUs keep a persistent bias and walk it in after each miss.
  if (!mem.bias) mem.bias = { a: rng.gauss() * AIM.angleErr[L], p: rng.gauss() * AIM.powerErr[L] };
  const jitter = p.int >= 4 ? 1 : 0.3;
  const keep = p.int >= 4 ? 0 : 1;
  const ea = (mem.bias.a * keep + rng.gauss() * AIM.angleErr[L] * jitter) * shrink;
  const ep = (mem.bias.p * keep + rng.gauss() * AIM.powerErr[L] * jitter) * shrink;
  return { angle: clamp(base.angle + ea, 0, 180), power: clamp(base.power + ep, 5, 100) };
}

/** Decide everything a CPU does this turn. */
export function planTurn(m) {
  const me = m.tank, p = m.player, rng = m.cpuRng[me.id];
  const target = chooseTarget(m, me);
  const plan = { target: target?.id ?? -1, shield: null, move: 0, weapon: 'shell', angle: p.angle, power: p.power, tracer: false };
  const sh = m.bestShield(p);
  if (sh && (!me.shield || (me.shield.type !== 'deflector' && me.shield.hp < 10 && ITEM[sh].shield > me.shield.hp))) {
    const want = p.skill >= 3 ? !(me.auto && p.skill >= 4) : rng.chance(p.skill === 1 ? 0.15 : 0.4);
    if (want) plan.shield = sh;
  }
  if (!target) return plan;
  if (p.skill >= 3 && p.fuel > 20 && !m.isBuried(me)) {
    const crowded = m.tanks.some((t) => t.alive && t.id !== me.id && Math.abs(t.x - me.x) < 70);
    if (crowded || (me.grudge >= 0 && rng.chance(0.15))) {
      const dir = target.x > me.x ? -1 : 1;
      const ahead = me.x + dir * 60;
      if (ahead > 30 && ahead < WORLD.width - 30 && m.terrain.surface(ahead) > m.terrain.water + 30) plan.move = dir * 40;
    }
  }
  plan.weapon = chooseWeapon(m, me, target);
  Object.assign(plan, computeAim(m, me, target, plan.weapon));
  return plan;
}

/** Execute a full CPU turn instantly (headless). */
export function playCpuTurn(m) {
  const plan = planTurn(m);
  if (plan.shield) m.raiseShield(plan.shield);
  if (plan.move) {
    const dir = Math.sign(plan.move);
    for (let i = 0; i < Math.abs(plan.move); i += 2) if (!m.move(dir, 2)) break;
    if (plan.target >= 0) Object.assign(plan, computeAim(m, m.tank, m.tanks[plan.target], plan.weapon));
  }
  if (m.phase !== 'aim') return plan;
  m.selectWeapon(plan.weapon);
  m.setAim(plan.angle, plan.power);
  m.fire();
  return plan;
}

// ---------- shopping (Skill) ----------

const PRIORITY = [
  ['shieldH', 1, 10.5], ['shieldH', 2, 8.5], ['shieldM', 1, 10], ['heavy', 10, 9.6], ['mininuke', 6, 9.2], ['splitter', 6, 8.6],
  ['repair', 3, 8.8], ['napalm', 6, 8.4], ['nuke', 3, 8.2], ['autodef', 1, 8], ['roller', 4, 7],
  ['parachute', 2, 6.5], ['homing', 3, 6.5], ['railgun', 3, 6.5], ['bouncer', 3, 5.5], ['cluster', 3, 5],
  ['quake', 3, 4.8], ['digger', 4, 4.5], ['deflector', 1, 4], ['shieldL', 2, 5], ['fuel', 120, 3],
];

export function cpuShop(m, p) {
  const rng = m.cpuRng[p.id];
  const bought = [];
  const buy = (id) => { if (m.buy(p, id)) { bought.push(id); return true; } return false; };
  const have = (id) => (id === 'fuel' ? p.fuel : p.inv[id] || 0);
  const shopItems = CATALOG.filter((i) => i.id !== 'tracer');

  if (p.skill <= 2) {
    const budget = p.money * (p.skill === 1 ? 0.7 : 0.8);
    let spent = 0;
    for (let i = 0; i < (p.skill === 1 ? 4 : 8); i++) {
      const opts = shopItems.filter((it) => m.canBuy(p, it.id) && spent + it.price <= budget && (p.skill === 1 || it.id !== 'dirt'));
      if (!opts.length) break;
      const it = rng.pick(opts);
      if (buy(it.id)) spent += it.price;
    }
    return bought;
  }

  const left = m.setup.rounds - m.round;
  // Skilled CPUs save toward a key item they cannot afford yet.
  if (p.skill >= 4 && left > 2) {
    const goal = !have('shieldH') && !have('shieldM') ? 'shieldH' : !have('nuke') && !have('mininuke') ? 'nuke' : null;
    p.saving = goal;
  } else p.saving = null;
  let reserve = 0;
  if (p.saving) {
    const price = CATALOG.find((i) => i.id === p.saving).price;
    if (p.money >= price) { buy(p.saving); p.saving = null; }
    else if (p.money > price * 0.45) reserve = p.money * (p.skill === 5 ? 0.6 : 0.4);
  }
  const noise = [0, 0, 6, 2, 0.5][p.skill - 1];
  for (let n = 0; n < 10; n++) {
    let best = null, bs = 0;
    for (const [id, want, pri] of PRIORITY) {
      const it = CATALOG.find((i) => i.id === id);
      if (have(id) >= want || !m.canBuy(p, id) || p.money - it.price < reserve) continue;
      if (id === 'shieldL' && (have('shieldM') || have('shieldH'))) continue;
      if (id === 'autodef' && !m.bestShield(p)) continue;
      const s = pri + rng.range(-noise, noise);
      if (s > bs) { bs = s; best = id; }
    }
    if (!best || !buy(best)) break;
  }
  return bought;
}

/** Run the simulation until the current shot resolves. */
export function runUntilSettled(m, limit = 60 * 40) {
  let i = 0;
  while (m.phase === 'flight' && i++ < limit) m.step();
  return i;
}
