import { WORLD } from './config.js';
import { clamp, lerp } from './rng.js';

const smooth = (t) => t * t * (3 - 2 * t);

function noise1(rng, n) {
  const v = Array.from({ length: n + 2 }, () => rng.next());
  return (x) => {
    const i = Math.floor(x);
    return lerp(v[i % n], v[(i + 1) % n], smooth(x - i));
  };
}

function fbm(rng, octaves = 4) {
  const layers = Array.from({ length: octaves }, (_, i) => noise1(rng, 8 << i));
  return (x) => {
    let s = 0, a = 0.5, f = 1, norm = 0;
    for (const l of layers) { s += l(x * f) * a; norm += a; a *= 0.5; f *= 2; }
    return s / norm;
  };
}

/** Height profile (world units) for each column. */
export function generateProfile(type, rng, cols) {
  const h = new Float32Array(cols);
  if (!rng || type === 'flat') return h.fill(160);
  const n = fbm(rng, 5);
  const off = rng.range(0, 4);
  if (type === 'hills') {
    const f = rng.range(1.5, 3), ph = rng.range(0, 6.28), base = rng.range(150, 200);
    for (let i = 0; i < cols; i++) {
      const u = i / cols;
      h[i] = base + 55 * Math.sin(u * f * 6.283 + ph) + (n(u * 3 + off) - 0.5) * 140;
    }
  } else if (type === 'mountains') {
    const peaks = Array.from({ length: rng.int(2, 4) }, () => ({ c: rng.range(0.1, 0.9), w: rng.range(0.1, 0.22), a: rng.range(170, 300) }));
    for (let i = 0; i < cols; i++) {
      const u = i / cols;
      let p = 0;
      for (const k of peaks) p = Math.max(p, k.a * Math.pow(Math.max(0, 1 - Math.abs(u - k.c) / k.w), 1.3));
      h[i] = 110 + p + (n(u * 6 + off) - 0.5) * 90;
    }
  } else if (type === 'canyons') {
    const cuts = rng.int(2, 4);
    const canyons = Array.from({ length: cuts }, (_, k) => ({ c: (k + rng.range(0.3, 0.7)) / cuts, w: rng.range(0.035, 0.07), d: rng.range(150, 230) }));
    const tops = Array.from({ length: cuts + 1 }, () => rng.range(290, 390));
    for (let i = 0; i < cols; i++) {
      const u = i / cols;
      let seg = 0;
      for (const c of canyons) if (u > c.c) seg++;
      let v = tops[seg] + (n(u * 5 + off) - 0.5) * 50;
      for (const c of canyons) {
        const d = Math.abs(u - c.c);
        const t = smooth(clamp((c.w * 1.5 - d) / (c.w * 0.7), 0, 1));
        v -= c.d * t;
      }
      h[i] = v;
    }
  } else if (type === 'islands') {
    const count = rng.int(3, 5);
    const isles = Array.from({ length: count }, (_, k) => ({ c: (k + 0.5) / count + rng.range(-0.02, 0.02), w: (0.5 / count) * rng.range(0.85, 1.0), a: rng.range(90, 190) }));
    for (let i = 0; i < cols; i++) {
      const u = i / cols;
      let p = 0;
      for (const k of isles) {
        const d = Math.abs(u - k.c) / k.w;
        if (d < 1) p = Math.max(p, k.a * Math.pow(1 - d * d, 0.8));
      }
      h[i] = 40 + p + (n(u * 7 + off) - 0.5) * 40;
    }
  } else {
    h.fill(160);
  }
  for (let i = 0; i < cols; i++) h[i] = clamp(h[i], 24, WORLD.height - 120);
  return h;
}

/** Destructible occupancy grid. Row 0 is the bottom of the world. */
export class Terrain {
  constructor(type = 'flat', rng = null) {
    this.type = type;
    this.cell = WORLD.cell;
    this.cols = WORLD.width / this.cell;
    this.rows = WORLD.height / this.cell;
    this.grid = new Uint8Array(this.cols * this.rows);
    this.top = new Int16Array(this.cols); // number of cells up to the highest solid cell
    this.water = type === 'islands' ? WORLD.waterLevel : -Infinity;
    this.version = 0;
    this.dirty = [this.cols, -1];
    this.falling = false;
    this.fallRange = [this.cols, -1];
    const prof = generateProfile(type, rng, this.cols);
    for (let c = 0; c < this.cols; c++) this.setColumn(c, prof[c]);
    this.markDirty(0, this.cols - 1);
  }

  setColumn(c, height) {
    const n = clamp(Math.round(height / this.cell), 0, this.rows);
    for (let r = 0; r < this.rows; r++) this.grid[r * this.cols + c] = r < n ? 1 : 0;
    this.top[c] = n;
    this.markDirty(c, c);
  }

  markDirty(a, b) {
    if (a < this.dirty[0]) this.dirty[0] = Math.max(0, a);
    if (b > this.dirty[1]) this.dirty[1] = Math.min(this.cols - 1, b);
    this.version++;
  }

  takeDirty() {
    const d = this.dirty;
    this.dirty = [this.cols, -1];
    return d[1] >= d[0] ? d : null;
  }

  clone() {
    const t = Object.create(Terrain.prototype);
    Object.assign(t, this);
    t.grid = this.grid.slice();
    t.top = this.top.slice();
    t.dirty = [0, this.cols - 1];
    t.fallRange = [this.cols, -1];
    return t;
  }

  col(x) { return clamp(Math.floor(x / this.cell), 0, this.cols - 1); }

  solid(x, y) {
    if (y < 0) return true;
    const c = Math.floor(x / this.cell), r = Math.floor(y / this.cell);
    if (c < 0 || c >= this.cols || r >= this.rows) return false;
    return this.grid[r * this.cols + c] === 1;
  }

  /** Top of the highest solid cell in the column. */
  surface(x) { return this.top[this.col(x)] * this.cell; }

  /** Highest ground at or below y (handles overhangs and tunnels). */
  groundBelow(x, y) {
    const c = this.col(x);
    let r = Math.min(this.top[c], Math.floor(y / this.cell)) - 1;
    while (r >= 0 && !this.grid[r * this.cols + c]) r--;
    return (r + 1) * this.cell;
  }

  refreshTop(c) {
    let r = this.top[c] - 1;
    while (r >= 0 && !this.grid[r * this.cols + c]) r--;
    this.top[c] = r + 1;
  }

  needFall(a, b) {
    this.falling = true;
    this.fallRange[0] = Math.max(0, Math.min(this.fallRange[0], a));
    this.fallRange[1] = Math.min(this.cols - 1, Math.max(this.fallRange[1], b));
  }

  disc(x, y, radius, value) {
    const cs = this.cell;
    const c0 = Math.max(0, Math.floor((x - radius) / cs)), c1 = Math.min(this.cols - 1, Math.floor((x + radius) / cs));
    const r0 = Math.max(0, Math.floor((y - radius) / cs)), r1 = Math.min(this.rows - 1, Math.floor((y + radius) / cs));
    let changed = 0;
    for (let c = c0; c <= c1; c++) {
      const dx = (c + 0.5) * cs - x;
      const span = radius * radius - dx * dx;
      if (span < 0) continue;
      const dy = Math.sqrt(span);
      const a = Math.max(r0, Math.ceil((y - dy) / cs - 0.5)), b = Math.min(r1, Math.floor((y + dy) / cs - 0.5));
      for (let r = a; r <= b; r++) {
        const i = r * this.cols + c;
        if (this.grid[i] !== value) { this.grid[i] = value; changed++; }
      }
      if (value && b + 1 > this.top[c] && b >= a) this.top[c] = b + 1;
      if (!value) this.refreshTop(c);
    }
    if (changed) { this.markDirty(c0, c1); this.needFall(c0, c1); }
    return changed;
  }

  carve(x, y, radius) { return this.disc(x, y, radius, 0); }
  fill(x, y, radius) { return this.disc(x, y, radius, 1); }

  /** Drop unsupported dirt by up to `steps` cells. Returns true while dirt is still moving. */
  settle(steps = 3) {
    if (!this.falling) return false;
    const [a, b] = this.fallRange;
    const g = this.grid, W = this.cols;
    let moved = false;
    for (let c = a; c <= b; c++) {
      const top = this.top[c];
      let r = 0;
      while (r < top && g[r * W + c]) r++;
      if (r >= top) continue;
      // Find each floating run and shift it down.
      let floor = r;
      while (r < top) {
        while (r < top && !g[r * W + c]) r++;
        if (r >= top) break;
        let e = r;
        while (e < top && g[e * W + c]) e++;
        const drop = Math.min(steps, r - floor);
        for (let k = 0; k < drop; k++) { g[(r - 1 - k) * W + c] = 1; g[(e - 1 - k) * W + c] = 0; }
        if (drop > 0) moved = true;
        floor = e - drop;
        r = e;
      }
      this.refreshTop(c);
    }
    if (moved) this.markDirty(a, b);
    else { this.falling = false; this.fallRange = [this.cols, -1]; }
    return moved;
  }

  settleAll() { while (this.settle(this.rows)); }

  /** Approximate surface normal at a point. */
  normal(x, y) {
    let nx = 0, ny = 0;
    const d = 6;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cx = Math.cos(a), cy = Math.sin(a);
      if (this.solid(x + cx * d, y + cy * d)) { nx -= cx; ny -= cy; }
    }
    const l = Math.hypot(nx, ny);
    return l < 1e-3 ? { x: 0, y: 1 } : { x: nx / l, y: ny / l };
  }

  /** Slope (dy/dx) of the ground near (x, y). */
  slope(x, y, span = 8) {
    const l = this.groundBelow(x - span, y + 14), r = this.groundBelow(x + span, y + 14);
    return (r - l) / (2 * span);
  }

  /** Flatten steep slopes inside a radius (earthquake). */
  slump(x, radius, passes = 1) {
    const a = this.col(x - radius), b = this.col(x + radius);
    for (let p = 0; p < passes; p++) {
      for (let c = a; c < b; c++) {
        const d = this.top[c] - this.top[c + 1];
        if (Math.abs(d) < 2) continue;
        const hi = d > 0 ? c : c + 1, lo = d > 0 ? c + 1 : c;
        const move = Math.max(1, Math.floor(Math.abs(d) / 6));
        for (let k = 0; k < move; k++) {
          this.grid[(this.top[hi] - 1) * this.cols + hi] = 0; this.top[hi]--;
          if (this.top[lo] < this.rows) { this.grid[this.top[lo] * this.cols + lo] = 1; this.top[lo]++; }
        }
      }
    }
    this.markDirty(a, b);
  }

  /** Pick n spawn x positions on reasonably flat, dry ground. */
  spawnPoints(n, rng) {
    const pts = [];
    const margin = 60, span = (WORLD.width - 2 * margin) / n;
    for (let i = 0; i < n; i++) {
      let best = null, bestScore = Infinity;
      for (let k = 0; k < 24; k++) {
        const x = margin + span * (i + 0.15 + 0.7 * rng.next());
        const s = this.surface(x);
        let rough = 0;
        for (let d = -14; d <= 14; d += 4) rough = Math.max(rough, Math.abs(this.surface(x + d) - s));
        const wet = s < this.water + 24 ? 1000 : 0;
        let localMax = 0;
        for (let d = -120; d <= 120; d += 20) localMax = Math.max(localMax, this.surface(x + d));
        const pit = this.type === 'canyons' ? Math.max(0, localMax - s - 40) * 2 : 0;
        const score = rough + wet + pit + rng.next() * 6;
        if (score < bestScore) { bestScore = score; best = x; }
      }
      pts.push(best);
    }
    for (const x of pts) {
      let h = this.surface(x);
      if (h < this.water + 30) {
        h = this.water + 40;
        for (let d = -44; d <= 44; d += this.cell) {
          const c = this.col(x + d);
          const target = h - Math.max(0, Math.abs(d) - 18) * 3;
          if (this.top[c] * this.cell < target) this.setColumn(c, target);
        }
      }
      for (let d = -16; d <= 16; d += this.cell) this.setColumn(this.col(x + d), h);
    }
    return pts;
  }
}
