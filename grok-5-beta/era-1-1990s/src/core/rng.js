// Seeded pseudo-random numbers. Every gameplay decision draws from one of these
// streams so that a seed fully reproduces a match.

export function hashSeed(seed) {
  const s = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export class Rng {
  constructor(seed) {
    this.state = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0;
    this.next();
  }

  // mulberry32
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  // Approximately normal, mean 0, sd 1.
  gauss() { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732; }

  fork(label) { return new Rng(hashSeed(`${this.state}:${label}`)); }
}

export function stream(seed, label) {
  return new Rng(hashSeed(`${seed}/${label}`));
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
