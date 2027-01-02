import { WORLD, ECONOMY, RULES, WEAPONS, WEAPON, ITEM, CATALOG_BY_ID, SHIELD_ORDER, WALLS, TERRAINS, blastDamage, fallDamage, interestOn } from './config.js';
import { Rng, clamp } from './rng.js';
import { Terrain } from './terrain.js';
import { launchVelocity, muzzle, integrate, applyWalls, newWind, driftWind, hitsTank, tankCenter } from './physics.js';

const DT = WORLD.dt;

export function makePlayer(cfg, id) {
  return {
    id,
    name: String(cfg.name || `Player ${id + 1}`).slice(0, 16),
    color: cfg.color ?? id,
    type: cfg.type === 'human' ? 'human' : 'cpu',
    int: clamp(cfg.int ?? 3, 1, 5),
    skill: clamp(cfg.skill ?? 3, 1, 5),
    agg: clamp(cfg.agg ?? 3, 1, 5),
    money: ECONOMY.startMoney,
    earnings: 0,
    wins: 0,
    kills: 0,
    damageDealt: 0,
    shots: 0,
    hits: 0,
    inv: {},
    fuel: RULES.startFuel,
    weapon: 'shell',
    angle: 60,
    power: 55,
    saving: null,
  };
}

/**
 * Deterministic match simulation. Advance with step(); observe through `events`.
 * Phases: aim -> flight -> (aim | roundEnd) -> shop -> (aim | matchEnd)
 */
export class Match {
  constructor(setup, { record = true } = {}) {
    this.setup = { rounds: 10, walls: 'random', terrain: 'random', timer: 0, seed: '2027', ...setup };
    this.setup.rounds = clamp(Math.round(this.setup.rounds), 1, 1000);
    this.players = this.setup.players.map(makePlayer);
    this.record = record;
    this.events = [];
    this.round = 0;
    this.phase = 'init';
    this.rng = Rng.stream(this.setup.seed, 'fx');
    this.windRng = Rng.stream(this.setup.seed, 'wind');
    this.cpuRng = this.players.map((p) => Rng.stream(this.setup.seed, 'cpu', p.id));
    this.wind = 0;
    this.time = 0;
    this.turnCount = 0;
    this.lastWinner = -1;
    this.shopQueue = [];
    this.startRound();
  }

  emit(type, data = {}) {
    if (this.record) this.events.push({ type, ...data });
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ---------- rounds ----------

  startRound() {
    this.round++;
    const rng = Rng.stream(this.setup.seed, 'round', this.round);
    this.walls = this.setup.walls === 'random' ? rng.pick(WALLS.slice(0, 4)) : this.setup.walls;
    const type = this.setup.terrain === 'random' ? rng.pick(TERRAINS.slice(0, 4)) : this.setup.terrain;
    this.terrain = new Terrain(type, Rng.stream(this.setup.seed, 'terrain', this.round));
    this.wind = newWind(this.windRng);
    const spots = rng.shuffle(this.terrain.spawnPoints(this.players.length, rng));
    this.tanks = this.players.map((p, i) => {
      const x = spots[i];
      p.angle = x < WORLD.width / 2 ? 60 : 120;
      p.power = 55;
      if (!this.ammo(p, p.weapon)) p.weapon = 'shell';
      const auto = (p.inv.autodef || 0) > 0;
      if (auto) p.inv.autodef--;
      return {
        id: p.id, x, y: this.terrain.surface(x), vy: 0, hp: RULES.maxHp, alive: true,
        shield: null, auto, fallFrom: null, chute: false, grudge: -1, grudgeAmt: 0,
        lastHitBy: -1, slide: 0, buried: false, roundMoney: 0, roundDamage: 0, roundKills: 0,
        mem: {},
      };
    });
    this.order = this.players.map((_, i) => (i + this.round - 1) % this.players.length);
    this.turnIdx = -1;
    this.projectiles = [];
    this.fires = [];
    this.quakes = [];
    this.tracer = null;
    this.roundTurns = 0;
    this.roundResult = null;
    this.emit('roundStart', { round: this.round, walls: this.walls, terrain: type });
    this.nextTurn(true);
  }

  get tank() { return this.tanks[this.order[this.turnIdx]]; }
  get player() { return this.players[this.order[this.turnIdx]]; }
  alive() { return this.tanks.filter((t) => t.alive); }

  nextTurn(first = false) {
    do { this.turnIdx = (this.turnIdx + 1) % this.order.length; } while (!this.tank.alive);
    if (!first) this.wind = driftWind(this.wind, this.windRng);
    this.phase = 'aim';
    this.turnCount++;
    this.roundTurns++;
    this.turnClock = this.setup.timer || 0;
    this.shieldsRaised = 0;
    this.tracer = null;
    const t = this.tank, p = this.player;
    if (!this.ammo(p, p.weapon)) p.weapon = 'shell';
    if (t.hp < RULES.maxHp && p.inv.repair > 0) {
      p.inv.repair--;
      const amt = Math.min(RULES.repair, RULES.maxHp - t.hp);
      t.hp += amt;
      this.emit('repair', { id: t.id, x: t.x, y: t.y, amount: amt });
    }
    this.emit('turn', { id: t.id });
  }

  // ---------- player actions ----------

  ammo(p, id) { return id === 'shell' ? Infinity : p.inv[id] || 0; }
  ownedWeapons(p) { return WEAPONS.filter((w) => this.ammo(p, w.id) > 0); }

  setAim(angle, power) {
    const p = this.player;
    if (angle !== undefined) p.angle = Math.round(clamp(angle, 0, 180) * 10) / 10;
    if (power !== undefined) p.power = Math.round(clamp(power, 0, 100) * 10) / 10;
  }

  selectWeapon(id) {
    if (this.phase !== 'aim' || !WEAPON[id] || !this.ammo(this.player, id)) return false;
    this.player.weapon = id;
    return true;
  }

  cycleWeapon(dir = 1) {
    const list = this.ownedWeapons(this.player);
    const i = list.findIndex((w) => w.id === this.player.weapon);
    this.player.weapon = list[(i + dir + list.length) % list.length].id;
    return this.player.weapon;
  }

  isBuried(t) { return this.terrain.solid(t.x, t.y + WORLD.tankHeight + 2) || this.terrain.solid(t.x, t.y + 8); }

  /** Drive the active tank. Returns the distance moved. */
  move(dir, dist = WORLD.moveSpeed * DT) {
    if (this.phase !== 'aim') return 0;
    const t = this.tank, p = this.player;
    if (p.fuel <= 0 || this.isBuried(t)) return 0;
    const step = Math.min(dist, p.fuel);
    const nx = clamp(t.x + dir * step, 14, WORLD.width - 14);
    if (nx === t.x) return 0;
    if (this.tanks.some((o) => o !== t && o.alive && Math.abs(o.x - nx) < 24 && Math.abs(o.y - t.y) < 16 && Math.abs(o.x - nx) < Math.abs(o.x - t.x))) return 0;
    const probe = nx + dir * 6;
    const g = this.terrain.groundBelow(probe, t.y + WORLD.maxClimb + 2);
    if (this.terrain.solid(probe, t.y + WORLD.maxClimb + 1) || g - t.y > WORLD.maxClimb) return 0;
    const moved = Math.abs(nx - t.x);
    t.x = nx;
    p.fuel = Math.max(0, p.fuel - moved);
    const under = this.supportY(t);
    if (under > t.y) t.y = under;
    else if (t.y - under <= 4) t.y = under;
    return moved;
  }

  supportY(t) {
    const y = t.y + 2;
    return Math.max(this.terrain.groundBelow(t.x, y), this.terrain.groundBelow(t.x - 6, y), this.terrain.groundBelow(t.x + 6, y));
  }

  bestShield(p) { return SHIELD_ORDER.find((s) => p.inv[s] > 0) || null; }

  equipShield(t, id) {
    const p = this.players[t.id];
    p.inv[id]--;
    t.shield = { type: id, hp: ITEM[id].shield, max: ITEM[id].shield };
    this.emit('shieldUp', { id: t.id, x: t.x, y: t.y, shield: id });
  }

  raiseShield(id = null) {
    if (this.phase !== 'aim' || this.shieldsRaised >= RULES.maxShieldsPerTurn) return false;
    const p = this.player;
    const s = id || this.bestShield(p);
    if (!s || !(p.inv[s] > 0)) return false;
    this.equipShield(this.tank, s);
    this.shieldsRaised++;
    if (RULES.shieldEndsTurn) this.endTurn();
    return true;
  }

  fireTracer() {
    if (this.phase !== 'aim' || !(this.player.inv.tracer > 0)) return false;
    this.player.inv.tracer--;
    this.tracer = { points: [], owner: this.player.id };
    this.launch(this.tank, 'tracer', this.player.angle, this.player.power);
    this.beginFlight(true);
    return true;
  }

  fire() {
    if (this.phase !== 'aim') return false;
    const p = this.player, t = this.tank;
    if (!this.ammo(p, p.weapon)) p.weapon = 'shell';
    const id = p.weapon;
    if (id !== 'shell') p.inv[id]--;
    p.shots++;
    this.shot = { owner: p.id, weapon: id, hit: false, kills: [], damage: 0, angle: p.angle, power: p.power };
    this.beginFlight(false);
    this.launch(t, id, p.angle, p.power);
    if (!this.ammo(p, id)) p.weapon = 'shell';
    return true;
  }

  beginFlight(isTracer) {
    this.phase = 'flight';
    this.flightTime = 0;
    this.calmTime = 0;
    this.tracing = isTracer;
    if (isTracer) this.shot = { owner: this.player.id, weapon: 'tracer', hit: false, kills: [], damage: 0 };
  }

  // ---------- projectiles ----------

  launch(t, id, angle, power) {
    const m = muzzle(t, angle);
    const v = launchVelocity(angle, power);
    this.emit('fire', { id: t.id, weapon: id, x: m.x, y: m.y, angle, power });
    if (id === 'railgun') { this.fireRail(t, angle); return; }
    this.spawn({ kind: id, owner: t.id, x: m.x, y: m.y, vx: v.vx, vy: v.vy, grace: 0.25 });
  }

  spawn(o) {
    const p = { id: (this.nextPid = (this.nextPid || 0) + 1), age: 0, state: 'fly', bounces: 0, grace: 0, dead: false, ...o };
    this.projectiles.push(p);
    return p;
  }

  fireRail(t, angle) {
    const w = WEAPON.railgun;
    const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    const sx = t.x, sy = t.y + 10;
    let x = sx, y = sy, pierced = 0, dug = 0;
    const hit = new Set([t.id]);
    for (let d = 0; d <= w.range; d += 2) {
      x = sx + dx * d; y = sy + dy * d;
      if (x < 0 || x >= WORLD.width || y < 0 || y < this.terrain.water) break;
      let stop = false;
      for (const o of this.tanks) {
        if (!o.alive || hit.has(o.id) || !hitsTank(o, x, y, 2)) continue;
        hit.add(o.id);
        this.autoDefend(o);
        if (o.shield?.type === 'deflector') { this.breakDeflector(o); stop = true; break; }
        this.damage(o, w.damage, t.id, 'rail');
        this.emit('explode', { x, y, radius: 14, kind: 'rail' });
        if (++pierced > 1) { stop = true; break; }
      }
      if (stop) break;
      if (this.terrain.solid(x, y)) {
        this.terrain.carve(x, y, 5);
        dug += 2;
        if (dug > 60) break;
      }
    }
    this.emit('rail', { x0: sx, y0: sy, x1: x, y1: y, id: t.id });
    this.terrain.carve(x, y, w.radius);
  }

  autoDefend(t) {
    if (!t.auto || t.shield || !t.alive) return;
    const s = this.bestShield(this.players[t.id]);
    if (s) { this.equipShield(t, s); this.emit('autoDefense', { id: t.id }); }
  }

  breakDeflector(t) {
    t.shield = null;
    this.emit('deflect', { id: t.id, x: t.x, y: t.y + 7 });
  }

  stepProjectile(p) {
    p.age += DT;
    if (p.age > 20) { this.impact(p, null, true); return; }
    if (p.state === 'roll') return this.stepRoller(p);
    if (p.state === 'dig') return this.stepDigger(p);

    const w = WEAPON[p.kind];
    if (w?.kind === 'homing' && p.vy < 0 && p.age > 0.6) this.steer(p);

    const px = p.x, py = p.y, pvy = p.vy;
    integrate(p, p.kind === 'bomblet' ? this.wind * 0.3 : this.wind, DT);

    if (w?.kind === 'split' && pvy > 0 && p.vy <= 0) {
      p.dead = true;
      this.emit('split', { x: p.x, y: p.y });
      for (let i = 0; i < w.count; i++) {
        this.spawn({ kind: 'warhead', owner: p.owner, x: p.x, y: p.y, vx: p.vx + (i - 2) * 28, vy: p.vy + 10 });
      }
      return;
    }
    if (p.kind === 'tracer' && this.tracer && Math.round(p.age / DT) % 2 === 0) this.tracer.points.push(p.x, p.y);

    const wall = applyWalls(p, this.walls);
    if (wall === 'out') { p.dead = true; this.emit('lost', { x: p.x, y: p.y }); return; }
    if (wall === 'hit') { this.impact(p, null); return; }
    if (wall === 'bounce') this.emit('wallBounce', { x: p.x, y: p.y });
    const sx = wall === 'wrap' ? p.x : px, sy = wall === 'wrap' ? p.y : py;

    const n = Math.max(1, Math.ceil(Math.hypot(p.x - sx, p.y - sy) / 3));
    for (let k = 1; k <= n; k++) {
      const x = sx + ((p.x - sx) * k) / n, y = sy + ((p.y - sy) * k) / n;
      for (const t of this.tanks) {
        if (!t.alive || (t.id === p.owner && p.age < p.grace) || t.id === p.ignore) continue;
        if (p.kind !== 'tracer' && p.kind !== 'dirt' && t.auto && !t.shield && hitsTank(t, x, y, 50)) this.autoDefend(t);
        if (t.shield?.type === 'deflector' && p.kind !== 'tracer' && hitsTank(t, x, y, 10)) {
          this.breakDeflector(t);
          p.vx = -p.vx * 0.8;
          p.vy = Math.max(220, Math.abs(p.vy) * 0.8);
          p.x = x; p.y = y + 4;
          p.ignore = t.id; p.ignoreUntil = p.age + 0.5;
          return;
        }
        if (hitsTank(t, x, y)) { p.x = x; p.y = y; this.impact(p, t); return; }
      }
      if (y < this.terrain.water) {
        p.x = x; p.y = this.terrain.water;
        this.emit('splash', { x, y: p.y });
        if (p.kind === 'dirt' || p.kind === 'nuke' || p.kind === 'mininuke' || p.kind === 'quake') this.impact(p, null);
        else p.dead = true;
        return;
      }
      if (this.terrain.solid(x, y)) {
        p.x = x; p.y = y;
        p.lx = sx + ((p.x - sx) * (k - 1)) / n; p.ly = sy + ((p.y - sy) * (k - 1)) / n;
        this.impact(p, null);
        return;
      }
    }
    if (p.ignore !== undefined && p.age > p.ignoreUntil) p.ignore = undefined;
  }

  steer(p) {
    let best = null, bd = 320;
    for (const t of this.tanks) {
      if (!t.alive || t.id === p.owner) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) return;
    if (!p.locked) { p.locked = true; this.emit('lock', { x: p.x, y: p.y, id: best.id }); }
    const sp = Math.hypot(p.vx, p.vy);
    const cur = Math.atan2(p.vy, p.vx), want = Math.atan2(best.y + 7 - p.y, best.x - p.x);
    let diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
    diff = clamp(diff, -1.6 * DT, 1.6 * DT);
    p.vx = Math.cos(cur + diff) * sp;
    p.vy = Math.sin(cur + diff) * sp;
  }

  impact(p, tank, expired = false) {
    p.dead = true;
    const { x, y, owner } = p;
    if (p.kind === 'tracer') { this.tracer?.points.push(x, y); this.emit('tracerEnd', { x, y }); return; }
    if (p.kind === 'warhead') return this.explode(x, y, WEAPON.splitter.radius, WEAPON.splitter.damage, owner, 'warhead');
    if (p.kind === 'bomblet') return this.explode(x, y, WEAPON.cluster.radius, WEAPON.cluster.damage, owner, 'bomblet');
    const w = WEAPON[p.kind];
    switch (w.kind) {
      case 'cluster':
        this.emit('split', { x, y });
        this.explode(x, y, 12, 8, owner, 'bomblet');
        for (let i = 0; i < w.count; i++) {
          const f = (i / (w.count - 1)) * 2 - 1;
          const b = this.spawn({ kind: 'bomblet', owner, x, y: Math.max(y, this.terrain.groundBelow(x, y + 20)) + 8, vx: f * 95 + this.rng.range(-15, 15), vy: this.rng.range(130, 230) });
          if (tank) { b.ignore = tank.id; b.ignoreUntil = 0.35; }
        }
        return;
      case 'roll':
        if (tank || expired) return this.explode(x, y, w.radius, w.damage, owner, w.id);
        p.dead = false; p.state = 'roll'; p.age = 0; p.still = 0;
        p.y = this.terrain.groundBelow(x, y + 6);
        p.vx = clamp(p.vx * 0.4, -120, 120);
        this.emit('rollStart', { x, y: p.y });
        return;
      case 'bounce': {
        this.explode(x, y, w.radius, w.damage, owner, w.id);
        p.bounces++;
        if (p.bounces >= w.count || expired) return;
        const nrm = tank ? { x: 0, y: 1 } : this.terrain.normal(x, y);
        const dot = p.vx * nrm.x + p.vy * nrm.y;
        let vx = p.vx - 2 * dot * nrm.x, vy = p.vy - 2 * dot * nrm.y;
        vx = Math.sign(p.vx || 1) * clamp(Math.abs(vx) * 0.6, 60, 180); vy = clamp(Math.abs(vy) * 0.65, 170, 300);
        Object.assign(p, { dead: false, vx, vy, y: y + 6, grace: 0 });
        if (tank) { p.ignore = tank.id; p.ignoreUntil = p.age + 0.4; }
        this.emit('bounce', { x, y });
        return;
      }
      case 'dig': {
        if (tank || expired) return this.explode(x, y, w.radius, w.damage, owner, w.id);
        const sp = Math.hypot(p.vx, p.vy) || 1;
        Object.assign(p, { dead: false, state: 'dig', dug: 0, dx: p.vx / sp, dy: Math.min(-0.25, p.vy / sp) });
        this.emit('dig', { x, y });
        return;
      }
      case 'dirt':
        this.terrain.fill(x, y + 10, w.radius);
        this.emit('dirt', { x, y, radius: w.radius });
        return;
      case 'napalm':
        this.emit('napalm', { x, y });
        for (let i = 0; i < w.count; i++) {
          const fx = clamp(x + this.rng.range(-16, 16), 2, WORLD.width - 2);
          this.fires.push({ x: fx, y: this.terrain.groundBelow(fx, y + 24), vx: this.rng.range(-90, 90), life: w.burn + this.rng.range(-0.5, 0.5), owner });
        }
        return;
      case 'quake':
        this.quakes.push({ x, y, t: 0, owner, radius: w.radius });
        this.emit('quake', { x, y, radius: w.radius, duration: w.duration });
        for (const t of this.tanks) {
          if (!t.alive || Math.abs(t.x - x) > w.radius) continue;
          this.damage(t, w.damage, owner, 'quake');
          t.lastHitBy = owner;
          // Crack the ground under each tank so it drops.
          const dir = t.x === x ? 1 : Math.sign(x - t.x);
          t.slide = dir * this.rng.range(30, 55);
          this.terrain.carve(t.x + dir * 30, t.y - 10, 34);
          this.terrain.carve(t.x + dir * 34, t.y - 50, 26);
        }
        return;
      default:
        return this.explode(x, y, w.radius, w.damage, owner, w.id);
    }
  }

  stepRoller(p) {
    const w = WEAPON.roller;
    const g = this.terrain.groundBelow(p.x, p.y + 6);
    if (p.y - g > 3) {
      p.vy = (p.vy || 0) - WORLD.gravity * DT;
      p.y = Math.max(g, p.y + p.vy * DT);
      p.x = clamp(p.x + p.vx * DT, 2, WORLD.width - 2);
    } else {
      p.y = g; p.vy = 0;
      const s = this.terrain.slope(p.x, p.y, 8);
      p.vx -= s * 420 * DT;
      p.vx *= 1 - 0.9 * DT;
      p.vx = clamp(p.vx, -220, 220);
      const nx = p.x + p.vx * DT;
      if (nx < 2 || nx > WORLD.width - 2 || this.terrain.solid(nx + Math.sign(p.vx) * 3, p.y + 10)) p.vx *= -0.3;
      else p.x = nx;
    }
    for (const t of this.tanks) {
      if (t.alive && Math.abs(t.x - p.x) < 14 && Math.abs(t.y - p.y) < 16) {
        p.dead = true; this.explode(p.x, p.y + 4, w.radius, w.damage, p.owner, w.id); return;
      }
    }
    if (p.y < this.terrain.water) { p.dead = true; this.emit('splash', { x: p.x, y: this.terrain.water }); return; }
    p.still = Math.abs(p.vx) < 12 ? p.still + DT : 0;
    if (p.still > 0.4 || p.age > 7) { p.dead = true; this.explode(p.x, p.y + 4, w.radius, w.damage, p.owner, w.id); }
  }

  stepDigger(p) {
    const w = WEAPON.digger;
    const d = 110 * DT;
    p.dy -= 0.5 * DT;
    const l = Math.hypot(p.dx, p.dy);
    p.dx /= l; p.dy /= l;
    p.x = clamp(p.x + p.dx * d, 4, WORLD.width - 4);
    p.y += p.dy * d;
    p.dug += d;
    this.terrain.carve(p.x, p.y, 9);
    const near = this.tanks.some((t) => t.alive && hitsTank(t, p.x, p.y, 6));
    if (p.dug >= w.tunnel || p.y < 12 || near) { p.dead = true; this.explode(p.x, p.y, w.radius, w.damage, p.owner, w.id); }
  }

  explode(x, y, radius, damage, owner, kind) {
    this.terrain.carve(x, y, radius);
    this.emit('explode', { x, y, radius, kind });
    for (const t of this.tanks) {
      if (!t.alive) continue;
      const c = tankCenter(t);
      const d = Math.max(0, Math.hypot(c.x - x, c.y - y) - WORLD.tankRadius * 0.6);
      const dmg = blastDamage(radius, damage, d);
      if (dmg <= 0) continue;
      this.autoDefend(t);
      if (t.shield?.type === 'deflector') { this.breakDeflector(t); continue; }
      this.damage(t, dmg, owner, kind);
    }
  }

  // ---------- damage & money ----------

  pay(id, amount) {
    const p = this.players[id];
    if (amount >= 0) { p.money += amount; p.earnings += amount; }
    else { amount = -Math.min(p.money, -amount); p.money += amount; }
    if (this.tanks[id]) this.tanks[id].roundMoney += amount;
    return amount;
  }

  /** Apply damage through shields and settle the money. Returns HP removed. */
  damage(t, amount, by, cause = 'blast') {
    if (!t.alive || amount <= 0) return 0;
    let absorbed = 0;
    if (t.shield && t.shield.type !== 'deflector' && cause !== 'fall') {
      absorbed = Math.min(t.shield.hp, amount);
      t.shield.hp -= absorbed;
      amount -= absorbed;
      if (t.shield.hp <= 0.01) { t.shield = null; this.emit('shieldBreak', { id: t.id, x: t.x, y: t.y }); }
    }
    const dealt = Math.min(t.hp, amount);
    t.hp -= dealt;
    if (by >= 0 && by !== undefined) {
      t.lastHitBy = by;
      if (by === t.id) {
        this.pay(by, -Math.round(dealt * ECONOMY.selfDamagePenalty));
      } else {
        const att = this.players[by], at = this.tanks[by];
        this.pay(by, Math.round((dealt + absorbed * ECONOMY.shieldFactor) * ECONOMY.perDamage));
        att.damageDealt += dealt;
        at.roundDamage += dealt;
        t.grudge = by;
        t.grudgeAmt = dealt + absorbed;
        if (this.shot && this.shot.owner === by) {
          this.shot.damage += dealt + absorbed;
          if (!this.shot.hit) { this.shot.hit = true; att.hits++; }
        }
      }
    }
    this.emit('damage', { id: t.id, by, amount: dealt, absorbed, x: t.x, y: t.y, cause });
    if (t.hp <= 0.001) this.kill(t, by, cause);
    return dealt;
  }

  kill(t, by, cause) {
    if (!t.alive) return;
    t.alive = false; t.hp = 0; t.shield = null;
    if (by >= 0 && by !== t.id) {
      this.players[by].kills++;
      this.tanks[by].roundKills++;
      this.pay(by, ECONOMY.killBonus);
    } else if (by === t.id) {
      this.pay(by, -ECONOMY.selfKillPenalty);
    }
    if (this.shot && this.phase === 'flight') this.shot.kills.push(t.id);
    this.emit('kill', { id: t.id, by, cause, x: t.x, y: t.y });
    if (cause !== 'water') this.explode(t.x, t.y + 7, RULES.deathBlast.radius, RULES.deathBlast.damage, by >= 0 ? by : -1, 'death');
    else this.emit('splash', { x: t.x, y: this.terrain.water, big: true });
  }

  // ---------- continuous effects ----------

  stepFires() {
    if (!this.fires.length) return;
    const w = WEAPON.napalm;
    const burn = new Map();
    for (const f of this.fires) {
      f.life -= DT;
      const g = this.terrain.groundBelow(f.x, f.y + 6);
      if (f.y - g > 3) f.y = Math.max(g, f.y - 220 * DT);
      else {
        f.y = g;
        f.vx += -this.terrain.slope(f.x, f.y, 6) * 300 * DT;
        f.vx = clamp(f.vx * (1 - 1.5 * DT), -110, 110);
      }
      const nx = f.x + f.vx * DT;
      if (nx < 2 || nx > WORLD.width - 2 || this.terrain.solid(nx, f.y + 8)) f.vx = 0; else f.x = nx;
      if (f.y < this.terrain.water) f.life = 0;
      for (const t of this.tanks) {
        if (t.alive && Math.abs(t.x - f.x) < 16 && Math.abs(t.y - f.y) < 16) {
          const b = burn.get(t.id) || { n: 0, owner: f.owner };
          b.n++; burn.set(t.id, b);
        }
      }
    }
    this.fires = this.fires.filter((f) => f.life > 0);
    for (const [id, b] of burn) {
      const t = this.tanks[id];
      this.autoDefend(t);
      // Each blob adds damage up to a cap of four blobs.
      t.burnAcc = (t.burnAcc || 0) + Math.min(4, b.n) * w.damage * 0.5 * DT;
      if (t.burnAcc >= 3 || !this.fires.length) { this.damage(t, t.burnAcc, b.owner, 'fire'); t.burnAcc = 0; }
    }
  }

  stepQuakes() {
    if (!this.quakes.length) return;
    const w = WEAPON.quake;
    for (const q of this.quakes) {
      q.t += DT;
      if (Math.round(q.t / DT) % 4 === 0) this.terrain.slump(q.x, q.radius, 2);
      for (const t of this.tanks) {
        if (!t.alive || !t.slide) continue;
        const nx = clamp(t.x + t.slide * DT, 14, WORLD.width - 14);
        if (!this.terrain.solid(nx + Math.sign(t.slide) * 6, t.y + 8)) t.x = nx;
        t.slide *= 1 - 0.8 * DT;
      }
    }
    this.quakes = this.quakes.filter((q) => q.t < w.duration);
    if (!this.quakes.length) for (const t of this.tanks) t.slide = 0;
  }

  stepTanks() {
    let moving = false;
    for (const t of this.tanks) {
      if (!t.alive) continue;
      t.buried = this.isBuried(t);
      const g = this.supportY(t);
      if (t.y > g + 0.01) {
        if (t.fallFrom === null) t.fallFrom = t.y;
        const p = this.players[t.id];
        if (!t.chute && p.inv.parachute > 0 && t.fallFrom - g > RULES.fallSafe) {
          t.chute = true; p.inv.parachute--;
          this.emit('parachute', { id: t.id, x: t.x, y: t.y });
        }
        t.vy -= WORLD.gravity * 1.4 * DT;
        if (t.chute) t.vy = Math.max(t.vy, -70);
        t.y = Math.max(g, t.y + t.vy * DT);
        moving = true;
      }
      if (t.y < this.terrain.water - 4) {
        const by = t.lastHitBy >= 0 ? t.lastHitBy : this.phase === 'flight' ? this.shot.owner : -1;
        this.kill(t, by, 'water');
        continue;
      }
      if (t.y <= g + 0.01 && t.fallFrom !== null) {
        const dist = t.fallFrom - t.y;
        t.fallFrom = null; t.vy = 0;
        if (dist > 8) this.emit('land', { id: t.id, x: t.x, y: t.y, dist });
        if (t.chute) t.chute = false;
        else {
          const dmg = fallDamage(dist);
          if (dmg > 0) this.damage(t, dmg, this.phase === 'flight' && this.shot ? this.shot.owner : -1, 'fall');
        }
      }
    }
    return moving;
  }

  // ---------- main loop ----------

  step() {
    this.time += DT;
    if (this.phase === 'aim') {
      const moving = this.stepTanks();
      if (this.alive().length <= 1 && !moving) { this.endRound(); return; }
      if (!this.tank.alive) { this.nextTurn(); return; }
      if (this.setup.timer && this.player.type === 'human') {
        this.turnClock -= DT;
        if (this.turnClock <= 0) { this.emit('timeout', { id: this.player.id }); this.endTurn(); }
      }
      return;
    }
    if (this.phase !== 'flight') return;
    this.flightTime += DT;
    for (const p of this.projectiles) if (!p.dead) this.stepProjectile(p);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    const digging = this.projectiles.some((p) => p.state === 'dig');
    const settling = digging ? true : this.terrain.settle(3);
    this.stepFires();
    this.stepQuakes();
    const moving = this.stepTanks();
    const busy = this.projectiles.length || this.fires.length || this.quakes.length || settling || moving;
    this.calmTime = busy ? 0 : this.calmTime + DT;
    if (this.flightTime > WORLD.maxTurnSeconds) {
      this.projectiles = []; this.fires = []; this.quakes = [];
      this.terrain.settleAll();
      for (const t of this.tanks) { if (t.alive) { t.y = Math.min(t.y, this.supportY(t)); t.fallFrom = null; t.vy = 0; t.chute = false; t.slide = 0; } }
      this.calmTime = 1;
    }
    if (this.calmTime >= (this.tracing ? 0.05 : 0.5)) {
      for (const t of this.tanks) t.buried = t.alive && this.isBuried(t);
      if (this.tracing) { this.phase = 'aim'; this.tracing = false; this.emit('tracerDone', {}); return; }
      this.emit('shotDone', { shot: this.shot });
      this.endTurn();
    }
  }

  endTurn() {
    if (this.alive().length <= 1) this.endRound();
    else this.nextTurn();
  }

  endRound() {
    const alive = this.alive();
    const winner = alive.length === 1 ? alive[0].id : -1;
    if (winner >= 0) { this.players[winner].wins++; this.pay(winner, ECONOMY.winBonus); }
    this.lastWinner = winner;
    const interest = this.players.map((p) => this.pay(p.id, interestOn(p.money)));
    this.roundResult = {
      round: this.round, winner, turns: this.roundTurns,
      rows: this.tanks.map((t) => ({ id: t.id, money: t.roundMoney, damage: Math.round(t.roundDamage), kills: t.roundKills, interest: interest[t.id] })),
    };
    this.phase = 'roundEnd';
    this.emit('roundEnd', this.roundResult);
  }

  // ---------- shop ----------

  openShop() {
    if (this.phase !== 'roundEnd') return;
    const start = this.lastWinner >= 0 ? this.order.indexOf(this.lastWinner) : 0;
    this.shopQueue = this.order.map((_, i) => this.order[(start + i) % this.order.length]);
    this.phase = 'shop';
    this.emit('shop', { id: this.shopQueue[0] });
  }

  get shopper() { return this.phase === 'shop' ? this.players[this.shopQueue[0]] : null; }

  canBuy(p, id) {
    const it = CATALOG_BY_ID[id];
    if (!it || p.money < it.price) return false;
    if (id === 'fuel') return p.fuel < RULES.maxFuel;
    return (p.inv[id] || 0) < 99;
  }

  buy(p, id) {
    if (!this.canBuy(p, id)) return false;
    const it = CATALOG_BY_ID[id];
    p.money -= it.price;
    if (id === 'fuel') p.fuel = Math.min(RULES.maxFuel, p.fuel + RULES.fuelPerCan);
    else p.inv[id] = (p.inv[id] || 0) + it.bundle;
    this.emit('buy', { id: p.id, item: id });
    return true;
  }

  finishShopping() {
    if (this.phase !== 'shop') return;
    this.shopQueue.shift();
    if (this.shopQueue.length) { this.emit('shop', { id: this.shopQueue[0] }); return; }
    if (this.round >= this.setup.rounds) {
      this.phase = 'matchEnd';
      this.emit('matchEnd', { standings: this.standings().map((p) => p.id) });
    } else this.startRound();
  }

  standings() {
    return [...this.players].sort((a, b) => b.wins - a.wins || b.earnings - a.earnings || a.id - b.id);
  }

  // ---------- replay support ----------

  snapshot() {
    const copy = (o) => structuredClone(o);
    return {
      terrain: this.terrain.clone(),
      players: copy(this.players), tanks: copy(this.tanks),
      rng: this.rng.state, windRng: this.windRng.state,
      s: { wind: this.wind, turnIdx: this.turnIdx, phase: this.phase, turnCount: this.turnCount, roundTurns: this.roundTurns, turnClock: this.turnClock, shieldsRaised: this.shieldsRaised, time: this.time, nextPid: this.nextPid, lastWinner: this.lastWinner },
    };
  }

  /** Independent copy of the match at a snapshot, used for kill-cam replays. */
  static fromSnapshot(src, snap) {
    const m = Object.create(Match.prototype);
    Object.assign(m, src, snap.s);
    m.terrain = snap.terrain.clone();
    m.players = structuredClone(snap.players);
    m.tanks = structuredClone(snap.tanks);
    m.rng = new Rng(snap.rng); m.windRng = new Rng(snap.windRng);
    m.cpuRng = src.cpuRng.map((r) => new Rng(r.state));
    m.events = []; m.record = true;
    m.projectiles = []; m.fires = []; m.quakes = []; m.tracer = null; m.shot = null; m.shopQueue = [];
    return m;
  }
}
