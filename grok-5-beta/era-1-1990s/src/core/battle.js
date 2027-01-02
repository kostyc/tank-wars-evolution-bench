// One round of combat. Fixed-step, deterministic, presentation-free.
// The renderer reads `events` to play sounds and draw effects.
import { PHYS, BY_ID, WEAPONS, SHIELD_ORDER } from './data.js';
import { clamp } from './rng.js';
import { makeShell, stepShell, hitsTank, muzzle, blastDamage, fallDamage, driftWind } from './physics.js';
import { damageMoney, killMoney, pay } from './economy.js';

export function relation(a, b) {
  if (!a || !b) return 'enemy';
  if (a === b || a.id === b.id) return 'self';
  if (a.team && a.team !== '-' && a.team === b.team) return 'ally';
  return 'enemy';
}

const side = (t) => (t.team && t.team !== '-' ? `team${t.team}` : `solo${t.id}`);

export class Battle {
  constructor({ players, terrain, wind, walls, windRng, fxRng, first = 0 }) {
    this.terrain = terrain;
    this.wind = wind;
    this.walls = walls;
    this.windRng = windRng;
    this.rng = fxRng;
    this.events = [];
    this.shells = [];
    this.fires = [];
    this.traces = [];
    this.turn = 0;
    this.over = false;
    this.winners = [];
    this.tanks = players.map((p, i) => ({
      id: i, p, name: p.name, team: p.team, x: p.spawnX, y: terrain.surface(p.spawnX),
      hp: PHYS.maxHp, alive: true, angle: p.spawnX < terrain.w / 2 ? 60 : 120, power: 60,
      weapon: 'shell', fuel: PHYS.baseFuel, shield: p.shield ? { ...p.shield } : null,
      vy: 0, fallFrom: null, chute: false, lastHitBy: null, slide: 0, ai: { mem: {} },
    }));
    this.current = first % this.tanks.length;
    this.phase = 'aim';
    this.settleTime = 0;
    this.storm = 0;
    this.beginTurn(true);
  }

  get tank() { return this.tanks[this.current]; }
  emit(type, data = {}) { if (!this.silent) this.events.push({ type, ...data }); }
  alive() { return this.tanks.filter((t) => t.alive); }
  enemies(t) { return this.tanks.filter((o) => o.alive && relation(t, o) === 'enemy'); }
  inv(t) { return t.p.inv; }
  ammo(t, id) { return id === 'shell' ? Infinity : this.inv(t)[id] || 0; }
  weaponsOf(t) { return WEAPONS.filter((w) => this.ammo(t, w.id) > 0); }

  consume(t, id) {
    if (id === 'shell') return;
    const inv = this.inv(t);
    inv[id] = Math.max(0, (inv[id] || 0) - 1);
  }

  beginTurn(firstTurn = false) {
    const t = this.tank;
    this.turn++;
    this.phase = 'aim';
    this.traces = [];
    if (!firstTurn) this.wind = driftWind(this.wind, this.windRng);
    if (this.ammo(t, t.weapon) <= 0) t.weapon = 'shell';
    // Repair kits trigger automatically at the start of the owner's turn.
    if (t.hp <= PHYS.maxHp - BY_ID.repair.heal && this.ammo(t, 'repair') > 0) {
      this.consume(t, 'repair');
      t.hp = Math.min(PHYS.maxHp, t.hp + BY_ID.repair.heal);
      this.emit('repair', { tank: t.id });
    }
    const limit = PHYS.suddenDeathTurns * this.tanks.length;
    if (this.turn > limit) {
      const cycle = Math.floor((this.turn - limit) / Math.max(1, this.alive().length));
      this.storm = PHYS.stormBase + cycle * PHYS.stormStep;
      this.emit('storm', { tank: t.id, amount: this.storm });
      this.hurt(t, this.storm, null, { pierce: true });
      if (!t.alive) { this.phase = 'flight'; this.settleTime = 0; return; }
    }
    this.emit('turn', { tank: t.id });
  }

  // ---- player actions ----
  setAngle(a) { this.tank.angle = clamp(Math.round(a * 10) / 10, 0, 180); }
  setPower(p) { this.tank.power = clamp(Math.round(p * 10) / 10, 0, 100); }
  setWeapon(id) { if (this.ammo(this.tank, id) > 0 && BY_ID[id].kind) this.tank.weapon = id; }
  cycleWeapon(dir) {
    const list = this.weaponsOf(this.tank);
    const i = list.findIndex((w) => w.id === this.tank.weapon);
    this.tank.weapon = list[(i + dir + list.length) % list.length].id;
  }

  buried(t) {
    return this.terrain.solid(t.x, t.y - PHYS.tankH - 2) || this.terrain.surface(t.x) < t.y - PHYS.tankH;
  }

  refill(t) {
    if (t.fuel < 1 && this.ammo(t, 'fuel') > 0) {
      this.consume(t, 'fuel');
      t.fuel += PHYS.fuelPerCan;
      this.emit('fuel', { tank: t.id });
    }
  }

  totalFuel(t) { return t.fuel + this.ammo(t, 'fuel') * PHYS.fuelPerCan; }

  move(dir, t = this.tank) {
    if (this.phase !== 'aim') return false;
    this.refill(t);
    if (t.fuel < 1) return false;
    const nx = t.x + dir;
    if (nx < PHYS.tankHalfW || nx > this.terrain.w - 1 - PHYS.tankHalfW) return false;
    if (this.tanks.some((o) => o !== t && o.alive && Math.abs(o.x - nx) < 12 && Math.abs(o.x - nx) < Math.abs(o.x - t.x) && Math.abs(o.y - t.y) < 10)) return false;
    if (this.buried(t)) {
      // Digging out costs triple fuel.
      if (t.fuel < 3) { if (this.ammo(t, 'fuel') > 0) { this.consume(t, 'fuel'); t.fuel += PHYS.fuelPerCan; } else return false; }
      t.fuel -= 3;
      t.x = nx;
      this.terrain.carve(t.x, t.y - 5, 7, false);
      this.terrain.dropFloating(t.x - 20, t.x + 20);
      this.settleTank(t, null);
      if (!this.checkOver() && !t.alive) this.nextTurn();
      return true;
    }
    let ny = this.terrain.groundBelow(nx, t.y - PHYS.climbMax - 1);
    if (this.terrain.solid(nx, t.y - PHYS.climbMax - 1)) return false;
    if (ny < t.y - PHYS.climbMax) return false;
    t.fuel -= ny < t.y - 1 ? 2 : 1;
    if (t.fuel < 0) t.fuel = 0;
    t.x = nx;
    if (ny - t.y > PHYS.fallSafe) {
      this.settleTank(t, null);
      if (this.checkOver()) return true;
      if (!t.alive) this.nextTurn();
    } else t.y = ny;
    return true;
  }

  // Instantly drop a tank to the ground beneath it.
  settleTank(t, by) {
    const g = this.groundUnder(t);
    if (g > t.y) {
      const d = g - t.y;
      t.y = g;
      this.land(t, d, by);
    }
    this.checkWater(t, by);
  }

  groundUnder(t) {
    let g = Infinity;
    for (const d of [-4, 0, 4]) g = Math.min(g, this.terrain.groundBelow(t.x + d, t.y - 1));
    return g;
  }

  land(t, dist, by) {
    const dmg = fallDamage(dist);
    if (dmg <= 0) return;
    if (t.chute || this.ammo(t, 'chute') > 0) {
      if (!t.chute) this.consume(t, 'chute');
      t.chute = false;
      this.emit('chute', { tank: t.id });
      return;
    }
    this.hurt(t, dmg, by, { pierce: true, fall: true });
  }

  checkWater(t, by) {
    if (t.alive && this.terrain.water !== null && t.y >= this.terrain.water + 2) {
      this.emit('splash', { x: t.x, y: this.terrain.water });
      this.hurt(t, t.hp, by, { pierce: true });
    }
  }

  bestShield(t) { return SHIELD_ORDER.find((id) => this.ammo(t, id) > 0) || null; }

  // Raising a shield is a free action; it does not end the turn.
  raiseShield(t = this.tank, id = this.bestShield(t)) {
    if (!id || this.ammo(t, id) <= 0) return false;
    if (t.shield && (t.shield.hp > 0 || t.shield.deflect)) {
      const cur = t.shield.deflect ? 0 : t.shield.hp;
      if (BY_ID[id].shield <= cur) return false;
    }
    this.consume(t, id);
    const it = BY_ID[id];
    t.shield = { id, hp: it.shield, deflect: !!it.deflect };
    this.emit('shield', { tank: t.id });
    return true;
  }

  autoDefend(t) {
    if (!t.alive || t.shield || this.ammo(t, 'autodef') <= 0 || !this.bestShield(t)) return false;
    this.consume(t, 'autodef');
    this.raiseShield(t);
    this.emit('autodef', { tank: t.id });
    return true;
  }

  fireTracer() {
    const t = this.tank;
    if (this.phase !== 'aim' || this.ammo(t, 'tracer') <= 0) return false;
    this.consume(t, 'tracer');
    const s = { ...makeShell(t, t.angle, t.power), owner: t, kind: 'tracer', mode: 'fly', path: [] };
    this.traces.push(s.path);
    this.shells.push(s);
    this.phase = 'trace';
    this.emit('tracer', { tank: t.id });
    return true;
  }

  fire() {
    const t = this.tank;
    if (this.phase !== 'aim' || this.over) return false;
    if (this.ammo(t, t.weapon) <= 0) t.weapon = 'shell';
    const w = BY_ID[t.weapon];
    this.consume(t, w.id);
    this.phase = 'flight';
    this.settleTime = 0;
    this.flightTime = 0;
    this.lastShot = { tank: t.id, weapon: w.id, angle: t.angle, power: t.power, impact: null };
    this.shooter = t;
    this.emit('fire', { tank: t.id, weapon: w.id });
    if (w.kind === 'rail') this.fireRail(t, w);
    else {
      const s = { ...makeShell(t, t.angle, t.power), owner: t, w, kind: w.kind, mode: 'fly', main: true, bounces: 0 };
      // A buried tank blows its way out at the muzzle.
      if (this.terrain.solid(s.x, s.y) && w.kind !== 'digger') this.terrain.carve(s.x, s.y, 8, false);
      this.shells.push(s);
    }
    if (this.ammo(t, t.weapon) <= 0) t.weapon = 'shell';
    return true;
  }

  fireRail(t, w) {
    const r = (t.angle * Math.PI) / 180;
    const dx = Math.cos(r), dy = -Math.sin(r);
    const o = muzzle(t, t.angle);
    const hit = [];
    let x = o.x, y = o.y;
    for (let d = 0; d <= w.range; d++) {
      x = o.x + dx * d;
      y = o.y + dy * d;
      if (x < 0 || x >= this.terrain.w || y >= this.terrain.h) break;
      if (d % 3 === 0 && this.terrain.solid(x, y)) this.terrain.carve(x, y, 2, false);
      const v = this.tanks.find((k) => k !== t && !hit.includes(k) && hitsTank(k, x, y, 1));
      if (v) {
        hit.push(v);
        if (!this.lastShot.impact) this.lastShot.impact = { x, y };
        this.autoDefend(v);
        if (v.shield && v.shield.deflect) {
          // A deflector absorbs the beam and breaks.
          v.shield = null;
          this.emit('deflect', { tank: v.id });
          break;
        }
        this.hurt(v, w.damage, t);
        if (hit.length > w.pierce) break;
      }
    }
    if (!this.lastShot.impact) this.lastShot.impact = { x, y };
    this.terrain.dropFloating(Math.min(o.x, x) - 10, Math.max(o.x, x) + 10);
    this.emit('rail', { x0: o.x, y0: o.y, x1: x, y1: y });
  }

  // ---- damage ----
  hurt(t, amount, by, opts = {}) {
    if (!t.alive || amount <= 0) return 0;
    let dmg = amount;
    if (!opts.pierce) {
      this.autoDefend(t);
      if (t.shield && !t.shield.deflect) {
        const soak = Math.min(t.shield.hp, dmg);
        t.shield.hp -= soak;
        dmg -= soak;
        this.emit('shieldhit', { tank: t.id, amount: soak });
        if (t.shield.hp <= 0) { t.shield = null; this.emit('shieldbreak', { tank: t.id }); }
      }
    }
    dmg = Math.min(t.hp, Math.round(dmg));
    if (by && by !== t && relation(by, t) === 'enemy') t.lastHitBy = by.id;
    if (dmg <= 0) return 0;
    t.hp -= dmg;
    this.emit('damage', { tank: t.id, amount: dmg, x: t.x, y: t.y });
    if (by) {
      const rel = relation(by, t);
      pay(by.p, damageMoney(dmg, rel));
      if (rel === 'enemy') by.p.damage = (by.p.damage || 0) + dmg;
    }
    if (t.hp <= 0) this.kill(t, by);
    return dmg;
  }

  kill(t, by) {
    t.alive = false;
    t.hp = 0;
    t.shield = null;
    if (by) {
      const rel = relation(by, t);
      pay(by.p, killMoney(rel));
      if (rel === 'enemy') by.p.kills = (by.p.kills || 0) + 1;
    }
    this.lastKilled = t;
    this.emit('death', { tank: t.id, by: by ? by.id : null, x: t.x, y: t.y });
    this.explode(t.x, t.y - 4, PHYS.deathRadius, PHYS.deathDamage, by && by !== t ? by : null, 'death');
  }

  explode(x, y, r, dmg, by, kind = 'blast') {
    this.emit('explode', { x, y, r, kind });
    this.terrain.carve(x, y, r);
    for (const t of this.tanks) {
      if (!t.alive) continue;
      const d = blastDamage(dmg, r, Math.hypot(t.x - x, t.y - 4 - y));
      if (d > 0) this.hurt(t, d, by);
    }
  }

  // ---- simulation ----
  step(dt = PHYS.dt) {
    if (this.over || this.phase === 'aim') return;
    for (const s of this.shells.slice()) this.stepOne(s, dt);
    this.shells = this.shells.filter((s) => !s.dead);
    if (this.phase === 'trace') {
      if (!this.shells.length) this.phase = 'aim';
      return;
    }
    this.stepFires(dt);
    const falling = this.stepTanks(dt);
    this.flightTime = (this.flightTime || 0) + dt;
    if (this.flightTime > 30) { this.shells = []; this.fires = []; }
    if (!this.shells.length && !this.fires.length && !falling) {
      this.settleTime += dt;
      if (this.settleTime >= 0.5) this.endTurn();
    } else this.settleTime = 0;
  }

  stepTanks(dt) {
    let busy = false;
    for (const t of this.tanks) {
      if (!t.alive) continue;
      if (t.slide) {
        const dir = Math.sign(t.slide);
        const nx = t.x + dir;
        t.slide -= dir;
        busy = true;
        if (nx > 8 && nx < this.terrain.w - 9) {
          const g = this.terrain.groundBelow(nx, t.y - 6);
          if (!this.terrain.solid(nx, t.y - 7)) { t.x = nx; if (g < t.y) t.y = g; }
        }
      }
      const g = this.groundUnder(t);
      if (g > t.y) {
        busy = true;
        if (t.fallFrom === null) {
          t.fallFrom = t.y;
          t.vy = 0;
          if (fallDamage(g - t.y) > 0 && this.ammo(t, 'chute') > 0) {
            this.consume(t, 'chute');
            t.chute = true;
            this.emit('chute', { tank: t.id });
          }
        }
        t.vy = t.chute ? 40 : Math.min(300, t.vy + 300 * dt);
        t.y = Math.min(g, t.y + t.vy * dt);
        if (t.y >= g) {
          const d = g - t.fallFrom;
          t.fallFrom = null;
          if (t.chute) t.chute = false;
          else this.land(t, d, this.shooter);
        }
      } else if (t.fallFrom !== null) {
        const d = t.y - t.fallFrom;
        t.fallFrom = null;
        if (t.chute) t.chute = false; else this.land(t, d, this.shooter);
      }
      this.checkWater(t, this.shooter);
    }
    return busy;
  }

  record(s) {
    if (s.main && this.lastShot && !this.lastShot.impact) this.lastShot.impact = { x: s.x, y: s.y };
  }

  stepOne(s, dt) {
    if (s.dead) return;
    if (s.mode === 'roll') return this.stepRoll(s, dt);
    if (s.mode === 'dig') return this.stepDig(s, dt);
    if (s.t > 20) { s.dead = true; return; }

    if (s.kind === 'homing' && s.vy > 0) this.steer(s, dt);
    const px = s.x, py = s.y, pvy = s.vy;
    const r = stepShell(s, this.wind, this.walls, dt, this.terrain.w, this.terrain.h);
    if (s.path) s.path.push(s.x, s.y);
    if (r === 'out') { s.dead = true; this.record(s); return; }
    if (s.kind === 'split' && pvy <= 0 && s.vy > 0) return this.split(s);
    if (r === 'wall' || r === 'ground') { s.y = Math.max(0, s.y); return this.impact(s, null); }

    const span = Math.abs(s.x - px) > 50 ? 0 : Math.hypot(s.x - px, s.y - py);
    const n = Math.max(1, Math.ceil(span / 2));
    const ex = s.x, ey = s.y;
    for (let k = 1; k <= n; k++) {
      const x = n === 1 ? ex : px + ((ex - px) * k) / n;
      const y = n === 1 ? ey : py + ((ey - py) * k) / n;
      for (const t of this.tanks) {
        if (!t.alive) continue;
        if (t === s.owner && s.t < 0.3 && s.main) continue;
        if (s.ignore === t && s.t < s.ignoreUntil) continue;
        if (s.kind !== 'tracer' && s.kind !== 'dirt' && t !== s.owner && Math.abs(x - t.x) < 24 && Math.abs(y - t.y) < 24) this.autoDefend(t);
        if (t.shield && t.shield.deflect && s.kind !== 'tracer' && Math.hypot(x - t.x, y - (t.y - 4)) < 13) {
          return this.deflect(s, t);
        }
        if (hitsTank(t, x, y)) { s.x = x; s.y = y; return this.impact(s, t); }
      }
      if (this.terrain.solid(x, y)) { s.x = x; s.y = y; return this.impact(s, null); }
      if (this.terrain.water !== null && y >= this.terrain.water) {
        s.x = x; s.y = y;
        this.emit('splash', { x, y });
        if (s.kind === 'tracer' || s.kind === 'napalm' || s.kind === 'roller') { this.record(s); s.dead = true; return; }
        return this.impact(s, null);
      }
    }
  }

  deflect(s, t) {
    t.shield = null;
    const nx = s.x - t.x, ny = s.y - (t.y - 4);
    const len = Math.hypot(nx, ny) || 1;
    const ux = nx / len, uy = ny / len;
    const dot = s.vx * ux + s.vy * uy;
    if (dot < 0) { s.vx -= 2 * dot * ux; s.vy -= 2 * dot * uy; } else { s.vx = -s.vx; s.vy = -s.vy; }
    s.vx *= 0.8;
    s.vy = Math.min(s.vy * 0.8, -80);
    s.x = t.x + ux * 15;
    s.y = t.y - 4 + uy * 15;
    s.ignore = t;
    s.ignoreUntil = s.t + 0.5;
    if (s.kind === 'homing') s.kind = 'blast';
    this.emit('deflect', { tank: t.id });
  }

  // Nudge horizontal speed so the projected landing point drifts toward the target.
  steer(s, dt) {
    let best = null, bd = s.w.seek;
    for (const t of this.enemies(s.owner)) {
      const d = Math.hypot(t.x - s.x, t.y - 4 - s.y);
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) return;
    const drop = best.y - 4 - s.y;
    const disc = s.vy * s.vy + 2 * PHYS.gravity * drop;
    if (disc < 0) return;
    const tt = (-s.vy + Math.sqrt(disc)) / PHYS.gravity;
    if (tt < 0.03) return;
    const want = (best.x - s.x) / tt - 0.5 * this.wind * PHYS.windAccel * tt;
    const lim = s.w.turn * dt;
    s.vx += clamp(want - s.vx, -lim, lim);
    s.seeking = true;
  }

  split(s) {
    s.dead = true;
    const n = s.w.count;
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      this.shells.push({ x: s.x, y: s.y, vx: s.vx + k * 14, vy: s.vy, t: s.t, owner: s.owner, w: s.w, kind: 'blast', mode: 'fly', main: k === 0 });
    }
    this.emit('split', { x: s.x, y: s.y });
  }

  impact(s, tank) {
    this.record(s);
    const w = s.w;
    s.dead = true;
    switch (s.kind) {
      case 'tracer': return;
      case 'cluster':
        this.explode(s.x, s.y, 12, 15, s.owner);
        for (let i = 0; i < w.count; i++) {
          const a = ((i + 0.5) / w.count - 0.5) * 1.8 + this.rng.range(-0.1, 0.1);
          const sp = this.rng.range(45, 100);
          this.shells.push({ x: clamp(s.x, 1, this.terrain.w - 2), y: s.y - 4, vx: Math.sin(a) * sp, vy: -Math.cos(a) * sp, t: 0, owner: s.owner, w, kind: 'blast', mode: 'fly', ignore: tank, ignoreUntil: 0.25 });
        }
        return;
      case 'roller':
        if (tank) return this.explode(s.x, s.y, w.radius, w.damage, s.owner);
        s.dead = false; s.mode = 'roll'; s.rt = 0; s.rv = 0;
        s.y = this.terrain.groundBelow(s.x, s.y - 6);
        {
          const l = this.terrain.groundBelow(s.x - 6, s.y - 10), r = this.terrain.groundBelow(s.x + 6, s.y - 10);
          s.dir = l === r ? 0 : r > l ? 1 : -1;
          if (!s.dir) { s.dead = true; this.explode(s.x, s.y, w.radius, w.damage, s.owner); }
        }
        return;
      case 'bouncer': {
        this.explode(s.x, s.y, w.radius, w.damage, s.owner);
        s.bounces++;
        if (s.bounces >= w.count) return;
        s.dead = false;
        s.main = false;
        if (s.x <= 0 || s.x >= this.terrain.w - 1) s.vx = -s.vx;
        s.vx = clamp(s.vx * 0.4, -60, 60);
        s.vy = -clamp(Math.abs(s.vy) * 0.45, 80, 130);
        s.y -= 3;
        s.ignore = tank; s.ignoreUntil = s.t + 0.4;
        while (this.terrain.solid(s.x, s.y) && s.y > 0) s.y--;
        return;
      }
      case 'digger': {
        if (tank) return this.explode(s.x, s.y, w.radius, w.damage, s.owner);
        const sp = Math.hypot(s.vx, s.vy) || 1;
        s.dead = false; s.mode = 'dig'; s.dug = 0; s.sx = s.x;
        // The drill levels out so it bores forward under the surface.
        const dx = s.vx / sp, dy = clamp(s.vy / sp, 0.1, 0.35) * 0.6;
        const l = Math.hypot(dx, dy) || 1;
        s.dx = (Math.abs(dx) < 0.05 ? 0.3 : dx) / l; s.dy = dy / l;
        return;
      }
      case 'dirt':
        this.terrain.addDirt(s.x, s.y, w.radius);
        this.emit('dirt', { x: s.x, y: s.y, r: w.radius });
        return;
      case 'napalm':
        for (let i = 0; i < w.count; i++) {
          const x = clamp(s.x + this.rng.range(-10, 10), 1, this.terrain.w - 2);
          this.fires.push({ x, y: this.terrain.groundBelow(x, s.y - 16), life: w.burn * this.rng.range(0.7, 1.1), owner: s.owner, dir: i % 2 ? 1 : -1, v: this.rng.range(20, 60) });
        }
        this.burnTick = 0;
        this.emit('napalm', { x: s.x, y: s.y });
        return;
      case 'quake':
        return this.quake(s);
      default:
        if (w.flash) this.emit('flash', {});
        this.explode(s.x, s.y, w.radius, w.damage, s.owner, w.flash || w.radius > 40 ? 'nuke' : 'blast');
    }
  }

  stepRoll(s, dt) {
    s.rt += dt;
    const w = s.w;
    const boom = () => { s.dead = true; this.explode(s.x, s.y - 2, w.radius, w.damage, s.owner); };
    if (s.rt > 8) return boom();
    const ahead = this.terrain.groundBelow(s.x + s.dir * 4, s.y - 8);
    const slope = (ahead - s.y) / 4;
    s.rv = clamp(s.rv + (slope * 200 + 10) * dt - 8 * dt, 0, 110);
    const speed = Math.max(s.rv, s.rt < 0.3 ? 30 : 0);
    if (speed <= 0.5) return boom();
    const nx = s.x + s.dir * speed * dt;
    if (nx < 1 || nx > this.terrain.w - 2) return boom();
    if (this.terrain.solid(nx, s.y - 6)) return boom();
    s.x = nx;
    const g = this.terrain.groundBelow(s.x, s.y - 6);
    s.y = g - s.y > 4 ? s.y + 4 : g;
    if (this.terrain.water !== null && s.y >= this.terrain.water) return boom();
    for (const t of this.tanks) {
      if (hitsTank(t, s.x, s.y - 2, 1)) {
        if (t !== s.owner) this.autoDefend(t);
        if (t.shield && t.shield.deflect) {
          t.shield = null; s.dir = -s.dir; s.x += s.dir * 6; s.rv = 100; s.rt = Math.min(s.rt, 0.1);
          this.emit('deflect', { tank: t.id });
          return;
        }
        return boom();
      }
    }
  }

  stepDig(s, dt) {
    const w = s.w;
    const d = 90 * dt;
    s.x += s.dx * d;
    s.y += s.dy * d;
    s.dug += d;
    s.dy = Math.min(0.6, s.dy + 0.1 * dt);
    this.terrain.carve(s.x, s.y, 5, false);
    const hit = this.tanks.find((t) => t !== s.owner && hitsTank(t, s.x, s.y, 6));
    if (hit || s.dug >= w.tunnel || s.x < 2 || s.x > this.terrain.w - 3 || s.y > this.terrain.h - 6) {
      s.dead = true;
      this.terrain.dropFloating(Math.min(s.sx, s.x) - 30, Math.max(s.sx, s.x) + 30);
      this.explode(s.x, s.y, w.radius, w.damage, s.owner);
    }
  }

  stepFires(dt) {
    if (!this.fires.length) return;
    for (const f of this.fires) {
      f.life -= dt;
      const T = this.terrain;
      const g = T.groundBelow(f.x, f.y - 4);
      if (g > f.y + 1) { f.y = Math.min(g, f.y + 150 * dt); continue; }
      f.y = g;
      const l = T.groundBelow(f.x - 3, f.y - 5), r = T.groundBelow(f.x + 3, f.y - 5);
      if (l > f.y || r > f.y) f.dir = l === r ? f.dir : r > l ? 1 : -1;
      else f.v = Math.max(0, f.v - 60 * dt);
      const nx = f.x + f.dir * f.v * dt;
      if (nx > 1 && nx < T.w - 2 && !T.solid(nx, f.y - 4)) f.x = nx;
      if (T.water !== null && f.y >= T.water) f.life = 0;
    }
    this.burnTick -= dt;
    if (this.burnTick <= 0) {
      this.burnTick += 0.3;
      for (const t of this.tanks) {
        if (!t.alive) continue;
        const near = this.fires.filter((f) => Math.abs(f.x - t.x) < 11 && Math.abs(f.y - t.y) < 12);
        if (near.length) this.hurt(t, Math.min(BY_ID.napalm.damage, 2 + Math.ceil(near.length / 4)), near[0].owner);
      }
    }
    this.fires = this.fires.filter((f) => f.life > 0);
  }

  quake(s) {
    const w = s.w, T = this.terrain;
    const x0 = clamp(Math.floor(s.x - w.radius), 0, T.w - 1), x1 = clamp(Math.ceil(s.x + w.radius), 0, T.w - 1);
    for (let x = x0; x <= x1; x++) T.settleColumn(x);
    T.touch(x0, x1);
    // Slump steep slopes toward their neighbours.
    for (let it = 0; it < 12; it++) {
      const prev = T.top.slice(x0, x1 + 1);
      for (let x = x0 + 1; x < x1; x++) {
        const i = x - x0;
        const avg = (prev[i - 1] + prev[i] + prev[i + 1]) / 3;
        const k = 1 - Math.abs(x - s.x) / w.radius;
        if (Math.abs(avg - prev[i]) > 0.3) T.setTop(x, prev[i] + (avg - prev[i]) * Math.min(1, k * 1.5));
      }
    }
    for (const t of this.tanks) {
      if (!t.alive) continue;
      const d = Math.abs(t.x - s.x);
      if (d > w.radius) continue;
      const k = 1 - d / w.radius;
      // Open a fissure under each shaken tank and shove it away from the epicentre.
      const depth = Math.round(18 + 30 * k);
      const l = T.surface(t.x - 20), r = T.surface(t.x + 20);
      const dir = Math.abs(l - r) > 6 ? (r > l ? 1 : -1) : t.x >= s.x ? 1 : -1;
      const push = Math.round(8 + 16 * k);
      t.slide = dir * push;
      const cx = Math.round(t.x + (dir * push) / 2), half = 16 + push / 2;
      for (let x = Math.max(0, Math.floor(cx - half)); x <= Math.min(T.w - 1, cx + half); x++) {
        const f = Math.min(1, (1 - Math.abs(x - cx) / (half + 1)) * 2.5);
        T.setTop(x, Math.min(T.h - 4, T.top[x] + depth * f));
      }
      if (T.surface(t.x) < t.y) t.y = T.surface(t.x);
      this.hurt(t, Math.round(w.damage * (0.5 + k)), s.owner, { pierce: true });
    }
    for (const t of this.tanks) if (t.alive && T.solid(t.x, t.y - 1) && t.x >= x0 && t.x <= x1) t.y = T.surface(t.x);
    T.touch(x0 - 45, x1 + 45);
    this.emit('quake', { x: s.x, y: s.y, r: w.radius });
  }

  checkOver() {
    const alive = this.alive();
    const sides = new Set(alive.map(side));
    if (sides.size > 1) return false;
    this.over = true;
    this.phase = 'over';
    this.winners = alive.length ? this.tanks.filter((t) => side(t) === side(alive[0])) : [];
    for (const t of this.tanks) t.p.shield = t.alive && t.shield ? { ...t.shield } : null;
    this.emit('over', { winners: this.winners.map((t) => t.id) });
    return true;
  }

  endTurn() {
    this.flightTime = 0;
    if (this.checkOver()) return;
    this.nextTurn();
  }

  nextTurn() {
    if (this.checkOver()) return;
    do this.current = (this.current + 1) % this.tanks.length; while (!this.tank.alive);
    this.shooter = null;
    this.beginTurn();
  }

  // Run the current shot to completion (headless).
  resolve() {
    let n = 0;
    while (!this.over && this.phase !== 'aim' && n++ < 5000) this.step();
    if (n >= 5000) throw new Error('shot did not resolve');
  }
}
