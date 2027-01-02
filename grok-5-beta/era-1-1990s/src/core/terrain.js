// Destructible bitmap terrain. 1 = dirt, 0 = air.
import { WORLD } from './data.js';
import { clamp } from './rng.js';

export class Terrain {
  constructor(w = WORLD.W, h = WORLD.H) {
    this.w = w;
    this.h = h;
    this.cells = new Uint8Array(w * h);
    this.top = new Int16Array(w).fill(h);
    this.water = null; // y of the water line, or null
    this.kind = 'hills';
    this.version = 0;
    this.dirty = [0, w - 1];
  }

  static fromHeights(heights, w = WORLD.W, h = WORLD.H) {
    const t = new Terrain(w, h);
    for (let x = 0; x < w; x++) {
      const top = clamp(Math.round(heights[x]), 0, h);
      t.top[x] = top;
      for (let y = top; y < h; y++) t.cells[y * w + x] = 1;
    }
    return t;
  }

  static flat(y = 300) {
    return Terrain.fromHeights(new Array(WORLD.W).fill(y));
  }

  solid(x, y) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || x >= this.w || y < 0) return false;
    if (y >= this.h) return true;
    return this.cells[y * this.w + x] === 1;
  }

  surface(x) {
    return this.top[clamp(Math.floor(x), 0, this.w - 1)];
  }

  // First solid y at or below y in column x.
  groundBelow(x, y) {
    x = clamp(Math.floor(x), 0, this.w - 1);
    let yy = Math.max(0, Math.floor(y));
    if (yy <= this.top[x]) return this.top[x];
    while (yy < this.h && !this.cells[yy * this.w + x]) yy++;
    return yy;
  }

  touch(x0, x1) {
    x0 = clamp(Math.floor(x0), 0, this.w - 1);
    x1 = clamp(Math.ceil(x1), 0, this.w - 1);
    for (let x = x0; x <= x1; x++) {
      let y = 0;
      while (y < this.h && !this.cells[y * this.w + x]) y++;
      this.top[x] = y;
    }
    this.version++;
    if (!this.dirty) this.dirty = [x0, x1];
    else this.dirty = [Math.min(this.dirty[0], x0), Math.max(this.dirty[1], x1)];
  }

  // Remove a disc. With settle, dirt above the hole falls into it.
  carve(cx, cy, r, settle = true) {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    let removed = 0;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const half = r * r - dx * dx;
      if (half < 0) continue;
      const hh = Math.sqrt(half);
      const ya = Math.max(0, Math.ceil(cy - hh));
      const yb = Math.min(this.h - 1, Math.floor(cy + hh));
      for (let y = ya; y <= yb; y++) {
        if (this.cells[y * this.w + x]) { this.cells[y * this.w + x] = 0; removed++; }
      }
      if (settle && yb >= 0) this.settleColumn(x, yb);
    }
    this.touch(x0, x1);
    return removed;
  }

  // Dirt above `bottom` in column x falls until it rests on something.
  settleColumn(x, bottom = this.h - 1) {
    let write = Math.min(this.h - 1, bottom);
    for (let y = write; y >= this.top[x] && y >= 0; y--) {
      if (this.cells[y * this.w + x]) {
        if (y !== write) { this.cells[write * this.w + x] = 1; this.cells[y * this.w + x] = 0; }
        write--;
      }
    }
  }

  // Add a mound of dirt centred on (cx, cy); it falls onto the ground.
  addDirt(cx, cy, r) {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    let added = 0;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const half = r * r - dx * dx;
      if (half < 0) continue;
      const hh = Math.sqrt(half) * 0.75;
      const n = Math.round(hh * 2);
      const base = this.top[x];
      for (let y = Math.max(0, base - n); y < base; y++) { this.cells[y * this.w + x] = 1; added++; }
    }
    this.touch(x0, x1);
    return added;
  }

  // Drop any chunk of dirt in the span that is no longer connected to the ground.
  dropFloating(xa, xb) {
    const x0 = clamp(Math.floor(xa), 0, this.w - 1);
    const x1 = clamp(Math.ceil(xb), 0, this.w - 1);
    const w = x1 - x0 + 1;
    const seen = new Uint8Array(w * this.h);
    const stack = [];
    const push = (x, y) => {
      if (x < x0 || x > x1 || y < 0 || y >= this.h) return;
      const i = y * w + (x - x0);
      if (seen[i] || !this.cells[y * this.w + x]) return;
      seen[i] = 1;
      stack.push(x, y);
    };
    for (let x = x0; x <= x1; x++) push(x, this.h - 1);
    for (let y = 0; y < this.h; y++) {
      if (x0 > 0) push(x0, y);
      if (x1 < this.w - 1) push(x1, y);
    }
    while (stack.length) {
      const y = stack.pop();
      const x = stack.pop();
      push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
    }
    let dropped = false;
    for (let x = x0; x <= x1; x++) {
      for (let y = this.h - 1; y >= this.top[x]; y--) {
        if (this.cells[y * this.w + x] && !seen[y * w + (x - x0)]) {
          let g = y;
          while (g + 1 < this.h && !this.cells[(g + 1) * this.w + x]) g++;
          this.cells[y * this.w + x] = 0;
          this.cells[g * this.w + x] = 1;
          dropped = true;
        }
      }
    }
    if (dropped) this.touch(x0, x1);
    return dropped;
  }

  // Reshape a column's surface to a new top (used by earthquakes and spawn pads).
  setTop(x, ny) {
    ny = clamp(Math.round(ny), 0, this.h);
    const old = this.top[x];
    if (ny < old) for (let y = ny; y < old; y++) this.cells[y * this.w + x] = 1;
    else for (let y = old; y < ny; y++) this.cells[y * this.w + x] = 0;
    this.top[x] = ny;
  }

  flatten(cx, half) {
    const y = this.surface(cx);
    for (let x = Math.max(0, cx - half); x <= Math.min(this.w - 1, cx + half); x++) this.setTop(x, y);
    this.touch(cx - half, cx + half);
    return y;
  }

  count() {
    let n = 0;
    for (let i = 0; i < this.cells.length; i++) n += this.cells[i];
    return n;
  }
}

function smoothNoise(rng, w, spacing) {
  const n = Math.ceil(w / spacing) + 2;
  const pts = Array.from({ length: n }, () => rng.range(-1, 1));
  const out = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    const f = x / spacing;
    const i = Math.floor(f);
    const t = f - i;
    const s = t * t * (3 - 2 * t);
    out[x] = pts[i] + (pts[i + 1] - pts[i]) * s;
  }
  return out;
}

export function generateTerrain(kind, rng, players = 4) {
  const { W, H } = WORLD;
  const a = smoothNoise(rng, W, 160);
  const b = smoothNoise(rng, W, 60);
  const c = smoothNoise(rng, W, 20);
  const hs = new Float64Array(W);
  let water = null;
  let pads = null;

  if (kind === 'mountains') {
    const peaks = Array.from({ length: rng.int(3, 5) }, () => ({ x: rng.range(0, W), h: rng.range(90, 190), w: rng.range(70, 140) }));
    for (let x = 0; x < W; x++) {
      let up = 0;
      for (const p of peaks) up = Math.max(up, p.h * Math.max(0, 1 - Math.abs(x - p.x) / p.w));
      hs[x] = 330 - up - a[x] * 25 - b[x] * 14 - c[x] * 5;
    }
  } else if (kind === 'canyons') {
    const cuts = Array.from({ length: rng.int(2, 3) }, (_, i) => ({ x: (i + rng.range(0.4, 0.9)) * (W / 3), w: rng.range(22, 40), d: rng.range(110, 160) }));
    for (let x = 0; x < W; x++) {
      let down = 0;
      for (const k of cuts) {
        const d = Math.abs(x - k.x);
        down = Math.max(down, k.d * clamp((k.w + 12 - d) / 14, 0, 1));
      }
      hs[x] = 190 + a[x] * 25 + b[x] * 8 + c[x] * 3 + down;
    }
  } else if (kind === 'islands') {
    water = 330;
    const n = clamp(Math.min(players, players > 4 ? rng.int(3, 4) : rng.int(2, 3)), 2, 4);
    const slot = W / n;
    pads = [];
    for (let x = 0; x < W; x++) hs[x] = H - 12 + c[x] * 4;
    for (let i = 0; i < n; i++) {
      const cx = slot * (i + 0.5) + rng.range(-6, 6);
      const half = slot * rng.range(0.4, 0.44);
      const peak = rng.range(40, 80);
      for (let x = Math.max(0, Math.floor(cx - half * 1.2)); x < Math.min(W, cx + half * 1.2); x++) {
        const d = Math.abs(x - cx) / half;
        const shape = Math.max(0, 1 - d * d);
        const y = water + 50 - (peak + 50) * Math.pow(shape, 0.45) - b[x] * 10 * shape - c[x] * 3;
        hs[x] = Math.min(hs[x], y);
      }
      pads.push({ cx, half });
    }
  } else {
    const ph = rng.range(0, 6.28);
    const fr = rng.range(1.5, 3);
    for (let x = 0; x < W; x++) {
      hs[x] = 270 + Math.sin((x / W) * fr * Math.PI * 2 + ph) * 30 + a[x] * 50 + b[x] * 14 + c[x] * 3;
    }
  }
  for (let x = 0; x < W; x++) hs[x] = clamp(hs[x], 110, H - 8);
  const t = Terrain.fromHeights(hs, W, H);
  t.kind = kind;
  t.water = water;
  t.islands = pads;
  return t;
}

// Choose spawn x positions spread across the map.
export function spawnPoints(t, n, rng) {
  const xs = [];
  if (t.islands) {
    const k = t.islands.length;
    for (let i = 0; i < k; i++) {
      const cnt = Math.floor(n / k) + (i < n % k ? 1 : 0);
      const { cx, half } = t.islands[i];
      const span = half * 1.3;
      for (let j = 0; j < cnt; j++) xs.push(Math.round(cx - span / 2 + (span * (j + 0.5)) / cnt + rng.range(-3, 3)));
    }
  } else {
    const margin = 30;
    const slot = (t.w - margin * 2) / n;
    for (let i = 0; i < n; i++) {
      let best = null;
      for (let tries = 0; tries < 12; tries++) {
        const x = Math.round(margin + slot * (i + rng.range(0.25, 0.75)));
        let rough = 0;
        for (let d = -8; d <= 8; d++) rough = Math.max(rough, Math.abs(t.surface(x + d) - t.surface(x)));
        if (!best || rough < best.rough) best = { x, rough };
        if (rough < 6) break;
      }
      xs.push(best.x);
    }
  }
  for (let i = xs.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
}
