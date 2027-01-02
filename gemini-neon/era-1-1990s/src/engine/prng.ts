/**
 * Deterministic seeded PRNG (Mulberry32) with string-seed hashing.
 * Ensures identical terrain, wind sequence, and CPU decisions for a given seed.
 */
export function hashSeed(seed: string | number): number {
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export class SeededRNG {
  private state: number;

  constructor(seed: string | number) {
    this.state = hashSeed(seed) || 0x9e3779b9;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** Approximate standard normal (mean 0, std 1) via Irwin-Hall (6 uniforms). */
  gaussian(): number {
    let sum = 0;
    for (let i = 0; i < 6; i++) {
      sum += this.next();
    }
    return (sum - 3) * Math.SQRT2;
  }

  /** Pick one element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  /** Returns a forked child RNG derived from the current stream. */
  fork(label: string | number): SeededRNG {
    const childSeed = (this.int(0, 0x7fffffff) ^ hashSeed(label)) >>> 0;
    return new SeededRNG(childSeed);
  }
}
