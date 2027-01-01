import { WORLD_H, WORLD_W, clamp } from "./constants.js";

export function createTerrain(width = WORLD_W, height = WORLD_H) {
  return {
    w: width,
    h: height,
    solid: new Uint8Array(width * height),
    waterline: null,
    type: "rolling",
  };
}

export function idx(t, x, y) {
  return y * t.w + x;
}

export function inBounds(t, x, y) {
  return x >= 0 && y >= 0 && x < t.w && y < t.h;
}

export function isSolid(t, x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || ix >= t.w) return false;
  if (iy < 0) return false;
  if (iy >= t.h) return true;
  return t.solid[iy * t.w + ix] === 1;
}

export function isWater(t, x, y) {
  if (t.waterline == null) return false;
  return y >= t.waterline && !isSolid(t, x, y);
}

export function surfaceY(t, x) {
  const ix = clamp(Math.floor(x), 0, t.w - 1);
  for (let y = 0; y < t.h; y++) {
    if (t.solid[y * t.w + ix]) return y;
  }
  return t.waterline != null ? t.waterline : t.h - 1;
}

export function fillFromHeightmap(t, heights) {
  t.solid.fill(0);
  for (let x = 0; x < t.w; x++) {
    const top = clamp(Math.round(heights[x]), 8, t.h - 2);
    for (let y = top; y < t.h; y++) {
      if (t.waterline != null && y >= t.waterline && top > t.waterline) {
        // island columns stay solid down through water so tanks have a floor
      }
      t.solid[y * t.w + x] = 1;
    }
  }
}

function smooth(heights, passes = 2) {
  for (let p = 0; p < passes; p++) {
    const next = heights.slice();
    for (let x = 1; x < heights.length - 1; x++) {
      next[x] = (heights[x - 1] + heights[x] * 2 + heights[x + 1]) / 4;
    }
    for (let i = 0; i < heights.length; i++) heights[i] = next[i];
  }
}

function noise1d(rng, n, scale) {
  const raw = new Float64Array(n);
  const step = Math.max(4, Math.floor(scale));
  const knots = Math.ceil(n / step) + 2;
  const k = [];
  for (let i = 0; i < knots; i++) k.push(rng.signed());
  for (let x = 0; x < n; x++) {
    const i = Math.floor(x / step);
    const f = (x % step) / step;
    const u = f * f * (3 - 2 * f);
    raw[x] = k[i] * (1 - u) + k[i + 1] * u;
  }
  return raw;
}

export function generateTerrain(rng, type, width = WORLD_W, height = WORLD_H) {
  const t = createTerrain(width, height);
  let resolved = type;
  if (resolved === "random") {
    resolved = rng.pick(["rolling", "mountains", "canyons", "islands"]);
  }
  t.type = resolved;
  const heights = new Float64Array(width);
  const n1 = noise1d(rng, width, resolved === "mountains" ? 18 : 36);
  const n2 = noise1d(rng, width, 12);

  if (resolved === "rolling") {
    t.waterline = null;
    for (let x = 0; x < width; x++) {
      heights[x] = height * 0.62 + n1[x] * 38 + n2[x] * 10 + Math.sin(x * 0.02) * 12;
    }
  } else if (resolved === "mountains") {
    t.waterline = null;
    for (let x = 0; x < width; x++) {
      const ridge = Math.abs(n1[x]) * 90;
      heights[x] = height * 0.55 + n1[x] * 50 - ridge * 0.35 + n2[x] * 16;
    }
  } else if (resolved === "canyons") {
    t.waterline = null;
    for (let x = 0; x < width; x++) {
      heights[x] = height * 0.48 + n1[x] * 22;
    }
    const cuts = 2 + rng.int(0, 2);
    for (let c = 0; c < cuts; c++) {
      const cx = rng.int(60, width - 60);
      const cw = rng.int(28, 70);
      const depth = rng.int(50, 110);
      for (let x = cx - cw; x <= cx + cw; x++) {
        if (x < 0 || x >= width) continue;
        const d = 1 - Math.abs(x - cx) / cw;
        heights[x] += depth * d * d;
      }
    }
  } else {
    t.waterline = Math.floor(height * 0.78);
    for (let x = 0; x < width; x++) {
      heights[x] = t.waterline + 18 + n1[x] * 8;
    }
    const islands = 3 + rng.int(0, 2);
    for (let i = 0; i < islands; i++) {
      const cx = Math.floor(((i + 0.5) / islands) * width + rng.int(-20, 20));
      const cw = rng.int(50, 90);
      const peak = rng.int(70, 130);
      for (let x = cx - cw; x <= cx + cw; x++) {
        if (x < 0 || x >= width) continue;
        const d = 1 - Math.abs(x - cx) / cw;
        const y = t.waterline - peak * d * d + n2[x] * 6;
        heights[x] = Math.min(heights[x], y);
      }
    }
  }

  smooth(heights, resolved === "mountains" ? 1 : 3);
  fillFromHeightmap(t, heights);
  if (t.waterline != null) {
    for (let x = 0; x < width; x++) {
      if (heights[x] >= t.waterline - 2) {
        for (let y = t.waterline; y < height; y++) t.solid[y * width + x] = 0;
      }
    }
  }
  return t;
}

export function carveCircle(t, cx, cy, radius) {
  const r = Math.max(1, radius);
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(t.w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(t.h - 1, Math.ceil(cy + r));
  let removed = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2 && t.solid[y * t.w + x]) {
        t.solid[y * t.w + x] = 0;
        removed++;
      }
    }
  }
  return removed;
}

export function addMound(t, cx, cy, radius) {
  const r = Math.max(2, radius);
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(t.w - 1, Math.ceil(cx + r));
  for (let x = x0; x <= x1; x++) {
    const dx = (x - cx) / r;
    const h = Math.round(r * Math.sqrt(Math.max(0, 1 - dx * dx)));
    const top = surfaceY(t, x);
    for (let y = top - h; y < top; y++) {
      if (y >= 0 && y < t.h) t.solid[y * t.w + x] = 1;
    }
  }
}

export function carveTunnel(t, x, y, vx, vy, length, radius) {
  const speed = Math.hypot(vx, vy) || 1;
  const dx = vx / speed;
  const dy = vy / speed;
  let px = x;
  let py = y;
  for (let i = 0; i < length; i++) {
    carveCircle(t, px, py, radius);
    px += dx;
    py += dy;
  }
  return { x: px, y: py };
}

export function settleDirt(t) {
  let moved = 0;
  for (let x = 0; x < t.w; x++) {
    const solids = [];
    for (let y = 0; y < t.h; y++) {
      if (t.solid[y * t.w + x]) solids.push(1);
    }
    const floor = t.waterline != null ? t.waterline : t.h;
    const keep = Math.min(solids.length, floor);
    const start = floor - keep;
    for (let y = 0; y < t.h; y++) {
      const next = y >= start && y < floor ? 1 : 0;
      if (t.solid[y * t.w + x] !== next) {
        t.solid[y * t.w + x] = next;
        moved++;
      }
    }
  }
  return moved;
}

export function quake(t, cx, cy, radius, rng) {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(t.w - 1, Math.ceil(cx + radius));
  for (let x = x0; x <= x1; x++) {
    const falloff = 1 - Math.abs(x - cx) / radius;
    const shift = Math.round(rng.signed() * 7 * falloff);
    if (shift === 0) continue;
    const col = [];
    for (let y = 0; y < t.h; y++) col.push(t.solid[y * t.w + x]);
    for (let y = 0; y < t.h; y++) t.solid[y * t.w + x] = 0;
    for (let y = 0; y < t.h; y++) {
      const ny = y + shift;
      if (col[y] && ny >= 0 && ny < t.h) t.solid[ny * t.w + x] = 1;
    }
  }
  settleDirt(t);
}

export function slopeAt(t, x) {
  const yL = surfaceY(t, x - 2);
  const yR = surfaceY(t, x + 2);
  return yR - yL;
}

export function cloneTerrain(t) {
  return {
    w: t.w,
    h: t.h,
    solid: new Uint8Array(t.solid),
    waterline: t.waterline,
    type: t.type,
  };
}

export function countSolid(t) {
  let n = 0;
  for (let i = 0; i < t.solid.length; i++) n += t.solid[i];
  return n;
}
