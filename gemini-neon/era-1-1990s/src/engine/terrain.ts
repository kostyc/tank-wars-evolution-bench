import { PLAYFIELD_HEIGHT, PLAYFIELD_WIDTH } from './catalog';
import { SeededRNG } from './prng';
import type { ActiveTerrainType } from './types';

// Terrain cell values
export const CELL_EMPTY = 0;
export const CELL_SURFACE = 1;
export const CELL_DIRT_LIGHT = 2;
export const CELL_DIRT_MID = 3;
export const CELL_DIRT_DARK = 4;
export const CELL_ROCK = 5;
export const CELL_ADDED_DIRT = 6;

export class Terrain {
  readonly width: number;
  readonly height: number;
  readonly type: ActiveTerrainType;
  readonly hasWater: boolean;
  readonly waterLevel: number; // Y coordinate of water surface (y >= waterLevel is water)
  readonly cells: Uint8Array;
  dirty = true;

  constructor(type: ActiveTerrainType, rng: SeededRNG, width = PLAYFIELD_WIDTH, height = PLAYFIELD_HEIGHT) {
    this.width = width;
    this.height = height;
    this.type = type;
    this.hasWater = type === 'islands';
    this.waterLevel = height - 22;
    this.cells = new Uint8Array(width * height);
    this.generate(rng);
  }

  private generate(rng: SeededRNG): void {
    const heights = new Float32Array(this.width);
    const w = this.width;
    const h = this.height;

    switch (this.type) {
      case 'rolling_hills': {
        const base = h * 0.62;
        const p1 = rng.range(0, Math.PI * 2);
        const p2 = rng.range(0, Math.PI * 2);
        const p3 = rng.range(0, Math.PI * 2);
        const a1 = rng.range(36, 58);
        const a2 = rng.range(18, 32);
        const a3 = rng.range(6, 14);
        for (let x = 0; x < w; x++) {
          const t = x / w;
          const y =
            base +
            Math.sin(t * Math.PI * 2 * rng.range(1.6, 1.6) + p1) * a1 +
            Math.sin(t * Math.PI * 4 + p2) * a2 +
            Math.sin(t * Math.PI * 9 + p3) * a3;
          heights[x] = clamp(y, h * 0.28, h * 0.85);
        }
        break;
      }
      case 'mountains': {
        // Midpoint displacement + jagged ridge harmonics
        const peaks = rng.int(3, 5);
        const peakX: number[] = [];
        const peakY: number[] = [];
        const peakW: number[] = [];
        for (let i = 0; i < peaks; i++) {
          peakX.push(((i + 0.5) / peaks) * w + rng.range(-45, 45));
          peakY.push(rng.range(h * 0.16, h * 0.36));
          peakW.push(rng.range(55, 110));
        }
        const p1 = rng.range(0, Math.PI * 2);
        const p2 = rng.range(0, Math.PI * 2);
        for (let x = 0; x < w; x++) {
          let y = h * 0.82;
          for (let i = 0; i < peaks; i++) {
            const dist = Math.abs(x - peakX[i]);
            const ridge = peakY[i] + (dist / peakW[i]) * (h * 0.62);
            if (ridge < y) y = ridge;
          }
          y += Math.sin(x * 0.09 + p1) * 7 + Math.sin(x * 0.23 + p2) * 3;
          heights[x] = clamp(y, h * 0.14, h * 0.88);
        }
        break;
      }
      case 'canyons': {
        // High mesas separated by deep steep-walled gorges
        const canyonCount = rng.int(2, 3);
        const centers: number[] = [];
        const widths: number[] = [];
        for (let i = 0; i < canyonCount; i++) {
          centers.push(((i + 1) / (canyonCount + 1)) * w + rng.range(-35, 35));
          widths.push(rng.range(42, 68));
        }
        const p1 = rng.range(0, Math.PI * 2);
        for (let x = 0; x < w; x++) {
          let y = h * 0.35 + Math.sin(x * 0.025 + p1) * 14 + Math.sin(x * 0.12) * 3;
          for (let i = 0; i < canyonCount; i++) {
            const d = Math.abs(x - centers[i]);
            const cw = widths[i];
            if (d < cw) {
              const t = d / cw;
              // Steep canyon wall drop
              const depth = h * 0.50 * (1 - Math.pow(t, 4));
              y = Math.max(y, h * 0.36 + depth);
            }
          }
          heights[x] = clamp(y, h * 0.24, h * 0.90);
        }
        break;
      }
      case 'islands': {
        // 3–4 islands rising above waterLevel, separated by water channels
        const islandCount = rng.int(3, 4);
        const centers: number[] = [];
        const radii: number[] = [];
        const heightsArr: number[] = [];
        for (let i = 0; i < islandCount; i++) {
          centers.push(((i + 0.5) / islandCount) * w + rng.range(-18, 18));
          radii.push(rng.range(52, 76));
          heightsArr.push(rng.range(h * 0.38, h * 0.56));
        }
        const p1 = rng.range(0, Math.PI * 2);
        for (let x = 0; x < w; x++) {
          let y = h + 10; // below bottom = open water
          for (let i = 0; i < islandCount; i++) {
            const d = Math.abs(x - centers[i]);
            const r = radii[i];
            if (d < r) {
              const norm = d / r;
              const arch = Math.cos(norm * Math.PI * 0.5);
              const islandY = this.waterLevel + 16 - arch * (this.waterLevel + 16 - heightsArr[i]);
              if (islandY < y) y = islandY;
            }
          }
          if (y < this.waterLevel + 8) {
            y += Math.sin(x * 0.11 + p1) * 4;
          }
          heights[x] = clamp(y, h * 0.30, h + 4);
        }
        break;
      }
      default: {
        const _exhaustive: never = this.type;
        throw new Error(`Unhandled terrain type: ${String(_exhaustive)}`);
      }
    }

    // Fill bitmap with strata
    for (let x = 0; x < w; x++) {
      const surfaceY = Math.floor(heights[x]);
      for (let y = Math.max(0, surfaceY); y < h; y++) {
        const depth = y - surfaceY;
        let cell = CELL_DIRT_MID;
        if (depth < 4) {
          cell = CELL_SURFACE;
        } else if (depth < 22) {
          cell = CELL_DIRT_LIGHT;
        } else if (depth < 58) {
          cell = ((x + y * 3) & 7) === 0 ? CELL_DIRT_DARK : CELL_DIRT_MID;
        } else if (depth < 105) {
          cell = CELL_DIRT_DARK;
        } else {
          cell = CELL_ROCK;
        }
        this.cells[y * w + x] = cell;
      }
    }
    this.dirty = true;
  }

  /** Flatten a small pad so tanks sit cleanly on spawn. */
  flattenPad(centerX: number, halfWidth: number): number {
    const cx = clampInt(Math.round(centerX), 12, this.width - 13);
    let padY = this.getSurfaceY(cx);
    if (this.hasWater && padY >= this.waterLevel - 6) {
      // Raise a small island shelf if needed
      padY = this.waterLevel - 18;
    }
    padY = clampInt(padY, 36, this.height - 26);

    for (let x = Math.max(0, cx - halfWidth); x <= Math.min(this.width - 1, cx + halfWidth); x++) {
      for (let y = 0; y < padY; y++) {
        this.cells[y * this.width + x] = CELL_EMPTY;
      }
      for (let y = padY; y < this.height; y++) {
        if (this.cells[y * this.width + x] === CELL_EMPTY) {
          const depth = y - padY;
          this.cells[y * this.width + x] = depth < 3 ? CELL_SURFACE : CELL_DIRT_LIGHT;
        } else if (y - padY < 3) {
          this.cells[y * this.width + x] = CELL_SURFACE;
        }
      }
    }
    this.dirty = true;
    return padY;
  }

  isSolid(x: number, y: number): boolean {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width) return false;
    if (iy < 0) return false;
    if (iy >= this.height) return true;
    return this.cells[iy * this.width + ix] !== CELL_EMPTY;
  }

  isWater(x: number, y: number): boolean {
    if (!this.hasWater) return false;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width) return false;
    return iy >= this.waterLevel && !this.isSolid(ix, iy);
  }

  /** Returns the topmost solid Y coordinate at column x (or height if empty). */
  getSurfaceY(x: number): number {
    const ix = clampInt(Math.floor(x), 0, this.width - 1);
    for (let y = 0; y < this.height; y++) {
      if (this.cells[y * this.width + ix] !== CELL_EMPTY) {
        return y;
      }
    }
    return this.height;
  }

  /** Returns the first solid Y at or below startY in column x. */
  getGroundBelow(x: number, startY: number): number {
    const ix = clampInt(Math.floor(x), 0, this.width - 1);
    const sy = clampInt(Math.floor(startY), 0, this.height - 1);
    for (let y = sy; y < this.height; y++) {
      if (this.cells[y * this.width + ix] !== CELL_EMPTY) {
        return y;
      }
    }
    return this.height;
  }

  /** Carve a circular crater. Optionally settle unsupported dirt above the crater. */
  carveCircle(cx: number, cy: number, radius: number, settle = true): number {
    const r = Math.max(1, radius);
    const r2 = r * r;
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + r));
    let removed = 0;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const rowOffset = y * this.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy <= r2) {
          if (this.cells[rowOffset + x] !== CELL_EMPTY) {
            this.cells[rowOffset + x] = CELL_EMPTY;
            removed++;
          }
        }
      }
    }

    if (settle && removed > 0) {
      this.settleDirt(minX, maxX);
    }
    if (removed > 0) {
      this.dirty = true;
    }
    return removed;
  }

  /** Add a mound of dirt (Dirt Bomb), settling it onto existing ground. */
  addDirtCircle(cx: number, cy: number, radius: number): number {
    const r = Math.max(1, radius);
    const r2 = r * r;
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + r));
    let added = 0;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const rowOffset = y * this.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy <= r2) {
          if (this.cells[rowOffset + x] === CELL_EMPTY) {
            this.cells[rowOffset + x] = CELL_ADDED_DIRT;
            added++;
          }
        }
      }
    }

    if (added > 0) {
      this.settleDirt(minX, maxX);
      this.dirty = true;
    }
    return added;
  }

  /**
   * Earthquake effect: shifts vertical columns near impact down/up irregularly
   * and carves shallow fissures so tanks slide and fall.
   */
  applyEarthquake(cx: number, radius: number, rng: SeededRNG): void {
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + radius));

    for (let x = minX; x <= maxX; x++) {
      const dist = Math.abs(x - cx);
      const strength = 1 - dist / radius;
      if (strength <= 0) continue;
      // Drop columns in jagged waves
      const drop = Math.floor(strength * (10 + rng.range(0, 18)));
      if (drop <= 0) continue;
      const surf = this.getSurfaceY(x);
      for (let y = surf; y < Math.min(this.height, surf + drop); y++) {
        this.cells[y * this.width + x] = CELL_EMPTY;
      }
    }

    this.settleDirt(minX, maxX);
    this.dirty = true;
  }

  /**
   * Column-based falling dirt: any unsupported dirt pixels in [minX, maxX]
   * fall straight down until resting on solid ground or the bottom.
   */
  settleDirt(minX = 0, maxX = this.width - 1): boolean {
    const x0 = clampInt(minX, 0, this.width - 1);
    const x1 = clampInt(maxX, 0, this.width - 1);
    let moved = false;

    for (let x = x0; x <= x1; x++) {
      let writeY = this.height - 1;
      for (let readY = this.height - 1; readY >= 0; readY--) {
        const val = this.cells[readY * this.width + x];
        if (val !== CELL_EMPTY) {
          if (writeY !== readY) {
            this.cells[writeY * this.width + x] = val;
            this.cells[readY * this.width + x] = CELL_EMPTY;
            moved = true;
          }
          writeY--;
        }
      }
    }
    if (moved) {
      this.dirty = true;
    }
    return moved;
  }

  /** Returns local slope sign at x: -1 (downhill left), +1 (downhill right), 0 (flat/valley). */
  getDownhillDirection(x: number): -1 | 0 | 1 {
    const ix = clampInt(Math.floor(x), 2, this.width - 3);
    const yL = this.getSurfaceY(ix - 2);
    const yC = this.getSurfaceY(ix);
    const yR = this.getSurfaceY(ix + 2);
    if (yL > yC && yL >= yR) return -1;
    if (yR > yC && yR > yL) return 1;
    return 0;
  }

  /** Count total solid cells (useful for unit tests). */
  countSolidCells(): number {
    let count = 0;
    for (let i = 0; i < this.cells.length; i++) {
      if (this.cells[i] !== CELL_EMPTY) count++;
    }
    return count;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clampInt(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
