import * as THREE from 'three';
import { Rng } from '../core/rng.js';

/** Tileable value-noise fbm packed into RGBA. */
function tileNoise(size, seed) {
  const rng = new Rng(seed);
  const out = new Float32Array(size * size);
  let amp = 0.5, total = 0;
  for (let per = 4; per <= 64; per *= 2) {
    const lat = Float32Array.from({ length: per * per }, () => rng.next());
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * per, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      const y0 = iy * per, y1 = ((iy + 1) % per) * per;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * per, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const ix1 = (ix + 1) % per;
        const a = lat[y0 + ix] + (lat[y0 + ix1] - lat[y0 + ix]) * sx;
        const b = lat[y1 + ix] + (lat[y1 + ix1] - lat[y1 + ix]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, (out[i] / total - 0.5) * 2.2 + 0.5));
  return out;
}

let cached = null;
export function noiseTexture() {
  if (cached) return cached;
  const S = 256;
  const ch = [tileNoise(S, 11), tileNoise(S, 23), tileNoise(S, 37)];
  const rng = new Rng(5);
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    data[i * 4] = ch[0][i] * 255; data[i * 4 + 1] = ch[1][i] * 255; data[i * 4 + 2] = ch[2][i] * 255; data[i * 4 + 3] = rng.next() * 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  cached = t;
  return t;
}

/** Cheap CPU value noise for geometry. */
export function makeNoise2(seed) {
  const rng = new Rng(seed);
  const N = 256, lat = Float32Array.from({ length: N * N }, () => rng.next());
  const n = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const x0 = ix & 255, x1 = (ix + 1) & 255, y0 = (iy & 255) << 8, y1 = ((iy + 1) & 255) << 8;
    const a = lat[y0 + x0] + (lat[y0 + x1] - lat[y0 + x0]) * u;
    const b = lat[y1 + x0] + (lat[y1 + x1] - lat[y1 + x0]) * u;
    return a + (b - a) * v;
  };
  return (x, y, oct = 4) => {
    let s = 0, a = 0.5, t = 0;
    for (let i = 0; i < oct; i++) { s += n(x, y) * a; t += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; }
    return s / t;
  };
}
