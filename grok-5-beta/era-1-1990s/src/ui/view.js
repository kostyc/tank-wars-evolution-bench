// Battlefield renderer and cosmetic effects. Uses Math.random only for visuals.
import { C, SKIES, SOILS, FIRE, WATER, SMOKE, PCOL, bayer, SW } from './gfx.js';
import { WORLD } from '../core/data.js';

export const TOP = 44;
const { W, H } = WORLD;

const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class BattleView {
  constructor(battle, round, sun = true) {
    this.b = battle;
    this.sky = new Uint8Array(W * H);
    this.bg = new Uint8Array(W * H);
    this.fx = [];
    this.parts = [];
    this.trail = [];
    this.flash = 0;
    this.shake = 0;
    this.time = 0;
    const sky = SKIES[(round + Math.floor(battle.terrain.top[0])) % SKIES.length];
    this.night = sky === SKIES[1];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const f = (y / H) * (sky.n - 1);
      const i = Math.floor(f) + (f % 1 > bayer(x, y) ? 1 : 0);
      this.sky[y * W + x] = sky.start + Math.min(sky.n - 1, i);
    }
    if (this.night || sky === SKIES[0]) {
      for (let i = 0; i < (this.night ? 140 : 40); i++) {
        const x = Math.floor(hash(i, round) * W), y = Math.floor(hash(round, i + 99) * (this.night ? 260 : 90));
        this.sky[y * W + x] = i % 3 ? C.gray : C.white;
      }
    }
    // Sun or moon.
    const sx = 80 + Math.floor(hash(round, 7) * 480), sy = 50 + Math.floor(hash(round, 9) * 50);
    if (sun) for (let y = -18; y <= 18; y++) for (let x = -18; x <= 18; x++) {
      const d = Math.hypot(x, y);
      if (d < 14) this.sky[(sy + y) * W + sx + x] = this.night ? (hash(x >> 2, y >> 2) > 0.7 ? C.gray : C.white) : d < 10 ? C.white : C.yellow;
      else if (d < 18 && bayer(x + 64, y + 64) < 0.4) this.sky[(sy + y) * W + sx + x] = this.night ? C.dgray : C.yellow;
    }
    this.soil = SOILS[battle.terrain.kind] || SOILS.hills;
    battle.terrain.dirty = [0, W - 1];
    this.refresh();
  }

  refresh() {
    const T = this.b.terrain;
    if (!T.dirty) return;
    const [x0, x1] = T.dirty;
    T.dirty = null;
    const soil = this.soil, kind = T.kind;
    for (let x = x0; x <= x1; x++) {
      let depth = 0;
      for (let y = 0; y < H; y++) {
        const i = y * W + x;
        if (T.cells[i]) {
          depth++;
          let c;
          if (depth <= 2 && (kind !== 'mountains' || y < 200)) c = soil.start + (depth - 1);
          else {
            const band = kind === 'canyons' ? Math.sin(y * 0.25) * 0.12 : Math.sin(y * 0.08 + x * 0.02) * 0.05;
            const f = 0.15 + Math.min(1, (y - 120) / 300) * 0.6 + band + (hash(x, y) - 0.5) * 0.18;
            c = soil.start + 2 + Math.max(0, Math.min(soil.n - 3, Math.floor(f * (soil.n - 2))));
          }
          this.bg[i] = c;
        } else {
          depth = 0;
          if (T.water !== null && y >= T.water) {
            const f = ((y - T.water) / (H - T.water)) * (WATER.n - 1);
            this.bg[i] = WATER.start + Math.min(WATER.n - 1, Math.floor(f) + (f % 1 > bayer(x, y) ? 1 : 0));
          } else this.bg[i] = this.sky[i];
        }
      }
    }
  }

  burst(x, y, n, speed, colors, life = 0.8) {
    for (let i = 0; i < n && this.parts.length < 900; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * speed;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.4, life: life * (0.5 + Math.random() * 0.5), c: colors[i % colors.length] });
    }
  }

  onEvent(e) {
    const t = e.tank !== undefined ? this.b.tanks[e.tank] : null;
    switch (e.type) {
      case 'fire': this.trail = []; break;
      case 'explode':
        this.fx.push({ k: 'boom', x: e.x, y: e.y, r: e.r, t: 0, d: 0.5 + e.r / 70 });
        this.burst(e.x, e.y, Math.min(80, e.r * 1.5), 60 + e.r * 2, [FIRE.at(0.3), FIRE.at(0.6), this.soil.at(0.4)]);
        break;
      case 'flash': this.flash = 0.6; break;
      case 'death': this.burst(e.x, e.y - 4, 50, 160, [PCOL[t.p.color][0], C.white, FIRE.at(0.4)], 1.2); break;
      case 'damage': this.fx.push({ k: 'txt', x: e.x, y: e.y - 16, s: `-${e.amount}`, c: C.lred, t: 0, d: 1.1 }); break;
      case 'repair': this.fx.push({ k: 'txt', x: t.x, y: t.y - 16, s: '+30', c: C.lgreen, t: 0, d: 1.2 }); break;
      case 'shield': case 'autodef': this.fx.push({ k: 'ring', x: t.x, y: t.y - 4, t: 0, d: 0.4 }); break;
      case 'deflect': this.fx.push({ k: 'txt', x: t.x, y: t.y - 20, s: 'DEFLECT!', c: C.lcyan, t: 0, d: 1 }); break;
      case 'rail': this.fx.push({ k: 'rail', ...e, t: 0, d: 0.5 }); break;
      case 'dirt': this.burst(e.x, e.y - 10, 50, 90, [this.soil.at(0.3), this.soil.at(0.5)]); break;
      case 'quake': this.shake = 1.2; break;
      case 'splash': this.burst(e.x, e.y, 25, 90, [WATER.start, C.white]); break;
      case 'split': this.burst(e.x, e.y, 15, 60, [C.white, C.yellow], 0.4); break;
      default: break;
    }
  }

  update(dt) {
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.shake = Math.max(0, this.shake - dt);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.d);
    for (const p of this.parts) { p.life -= dt; p.vy += 160 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const s of this.b.shells) if (s.kind !== 'tracer' && this.trail.length < 6000) this.trail.push(s.x, s.y);
  }

  drawTank(g, t) {
    const [c, d] = PCOL[t.p.color];
    const x = Math.round(t.x), y = Math.round(t.y);
    const a = (t.angle * Math.PI) / 180;
    const bx = x + Math.cos(a) * 11, by = y - 5 - Math.sin(a) * 11;
    g.line(x, y - 5, bx, by, C.black); g.line(x, y - 6, bx, by - 1, c);
    g.rect(x - 8, y - 4, 17, 4, C.black);
    g.rect(x - 7, y - 3, 15, 2, C.dgray);
    for (let i = -6; i <= 6; i += 3) g.px(x + i, y - 2, C.gray);
    g.rect(x - 7, y - 6, 15, 3, c);
    g.rect(x - 7, y - 4, 15, 1, d);
    g.rect(x - 3, y - 9, 7, 3, c);
    g.rect(x - 2, y - 10, 5, 1, c);
    g.rect(x + 1, y - 8, 2, 1, d);
    if (t.shield) {
      const sc = t.shield.deflect ? C.white : t.shield.id === 'shield3' ? C.lmag : t.shield.id === 'shield2' ? C.lcyan : C.lgreen;
      g.ring(x, y - 4, 13, sc, !t.shield.deflect && t.shield.hp < 15);
      if (t.shield.deflect) g.ring(x, y - 4, 12, C.lcyan, true);
    }
    if (t.chute) {
      for (let i = 0; i < 6; i++) g.rect(x - 9 + (5 - i), y - 26 + i, 19 - 2 * (5 - i), 1, i % 2 ? C.white : C.lred);
      g.line(x - 9, y - 21, x - 3, y - 9, C.gray); g.line(x + 9, y - 21, x + 3, y - 9, C.gray);
    }
  }

  draw(g, opts = {}) {
    this.refresh();
    const b = this.b;
    const off = this.shake > 0 ? Math.round((Math.random() - 0.5) * 6) : 0;
    if (off === 0) g.buf.set(this.bg, TOP * SW);
    else for (let y = 0; y < H; y++) { const sy = Math.max(0, Math.min(H - 1, y + off)); g.buf.set(this.bg.subarray(sy * W, sy * W + W), (TOP + y) * SW); }
    g.oy = TOP; g.clipY0 = TOP; g.clipY1 = TOP + H;

    const T = b.terrain;
    if (T.water !== null) for (let x = 0; x < W; x += 1) if (T.top[x] > T.water && ((x + Math.floor(this.time * 10)) >> 2) % 3 === 0) g.px(x, T.water, C.white);
    if (b.walls !== 'open') {
      const wc = b.walls === 'concrete' ? C.gray : b.walls === 'bounce' ? C.lgreen : C.lmag;
      for (let y = 0; y < H; y += b.walls === 'concrete' ? 1 : 6) { g.rect(0, y, 2, b.walls === 'concrete' ? 1 : 3, wc); g.rect(W - 2, y, 2, b.walls === 'concrete' ? 1 : 3, wc); }
    }
    for (let i = 0; i < this.trail.length; i += 6) g.px(this.trail[i], this.trail[i + 1], C.lred);
    for (const tr of b.traces) for (let i = 0; i < tr.length; i += 4) g.rect(tr[i], tr[i + 1], 1, 1, (i >> 2) % 2 ? C.white : C.yellow);

    const placed = [];
    for (const t of b.tanks.slice().sort((p, q) => p.x - q.x)) {
      if (!t.alive) continue;
      this.drawTank(g, t);
      let ty = t.y - (t.shield ? 30 : 24);
      const half = t.name.length * 3 + 2;
      // Lift labels that would overlap a neighbour's.
      while (placed.some((o) => Math.abs(o.x - t.x) < o.half + half && Math.abs(o.y - ty) < 13)) ty -= 14;
      placed.push({ x: t.x, y: ty, half });
      if (opts.names !== false) {
        g.stext(t.name, Math.max(30, Math.min(W - 30, t.x)), ty, PCOL[t.p.color][0], 1, 'c');
        g.rect(t.x - 10, ty + 9, 21, 3, C.black);
        g.rect(t.x - 10, ty + 10, Math.ceil(t.hp / 5), 1, t.hp > 50 ? C.lgreen : t.hp > 25 ? C.yellow : C.lred);
      }
      if (t === b.tank && b.phase === 'aim') {
        const by = (opts.names !== false ? ty - 10 : t.y - 30) + (Math.floor(this.time * 4) % 2) * 2;
        for (let i = 0; i < 5; i++) { g.rect(t.x - 5 + i, by + i, 11 - 2 * i, 2, C.black); g.rect(t.x - 4 + i, by + i, Math.max(1, 9 - 2 * i), 1, C.white); }
      }
    }
    for (const f of b.fires) {
      const h = 2 + Math.floor(Math.random() * 6);
      for (let i = 0; i < h; i++) g.px(f.x + (i > 3 ? Math.round(Math.random() - 0.5) : 0), f.y - i, FIRE.at(0.15 + (i / h) * 0.6));
    }
    for (const s of b.shells) {
      if (s.y < 0) { g.text('▲', s.x, 1, C.yellow, 1, 'c'); continue; }
      const big = s.w && s.w.radius > 40;
      g.rect(s.x - 1, s.y - 1, big ? 4 : 3, big ? 4 : 3, C.black);
      g.rect(s.x - 1, s.y - 1, big ? 3 : 2, big ? 3 : 2, s.kind === 'tracer' ? C.yellow : s.seeking ? C.lred : C.white);
    }
    for (const p of this.parts) g.px(p.x, p.y, p.c);
    for (const f of this.fx) {
      const k = f.t / f.d;
      if (f.k === 'boom') {
        const r = f.r * (k < 0.3 ? 0.4 + (k / 0.3) * 0.6 : 1 - (k - 0.3) * 0.9);
        if (k > 0.6) { g.ring(f.x, f.y, f.r * (0.8 + k * 0.3), SMOKE.at(k), true); g.disc(f.x, f.y, r, FIRE.at(0.6 + k * 0.35)); }
        else { g.disc(f.x, f.y, r, FIRE.at(0.55 + k * 0.3)); g.disc(f.x, f.y, r * 0.75, FIRE.at(0.3 + k * 0.3)); g.disc(f.x, f.y, r * 0.45, FIRE.at(k * 0.4)); }
      } else if (f.k === 'txt') g.stext(f.s, f.x, f.y - k * 14, f.c, 1, 'c');
      else if (f.k === 'ring') g.ring(f.x, f.y, 6 + k * 14, C.lcyan);
      else if (f.k === 'rail') {
        g.line(f.x0, f.y0, f.x1, f.y1, C.white);
        if (k < 0.6) { g.line(f.x0, f.y0 - 1, f.x1, f.y1 - 1, C.lcyan); g.line(f.x0, f.y0 + 1, f.x1, f.y1 + 1, C.lcyan); }
      }
    }
    if (opts.drag) { g.line(opts.drag.x0, opts.drag.y0, opts.drag.x1, opts.drag.y1, C.white); g.ring(opts.drag.x1, opts.drag.y1, 3, C.yellow); }
    if (this.flash > 0) {
      if (this.flash > 0.4) g.rect(0, 0, W, H, C.white);
      else for (let y = 0; y < H; y++) for (let x = y & 1; x < W; x += 2) g.buf[(y + TOP) * SW + x] = C.yellow;
    }
    g.oy = 0; g.clipY0 = 0; g.clipY1 = 480;
  }
}
