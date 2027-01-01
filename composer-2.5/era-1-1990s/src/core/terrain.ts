import { GAME_HEIGHT, GAME_WIDTH, GROUND_BASE } from "./constants.js";
import type { TerrainType } from "./constants.js";
import { SeededRng } from "./rng.js";

/** Height of solid ground surface at each x column (y grows downward). */
export class Terrain {
  height: Float32Array;
  waterLevel: number;
  hasWater: boolean;
  solid: Uint8Array;

  constructor(heights: Float32Array, hasWater: boolean, waterLevel: number) {
    this.height = heights;
    this.hasWater = hasWater;
    this.waterLevel = waterLevel;
    this.solid = new Uint8Array(GAME_WIDTH * GAME_HEIGHT);
    this.rebuildSolid();
  }

  static generate(type: TerrainType, rng: SeededRng): Terrain {
    const resolved =
      type === "random"
        ? rng.pick(["rolling", "mountains", "canyons", "islands"] as const)
        : type;
    const h = new Float32Array(GAME_WIDTH);
    for (let x = 0; x < GAME_WIDTH; x++) {
      let y = GROUND_BASE;
      switch (resolved) {
        case "rolling":
          y =
            GROUND_BASE -
            40 -
            Math.sin(x / 35) * 25 -
            Math.sin(x / 12) * 8;
          break;
        case "mountains":
          y =
            GROUND_BASE -
            60 -
            Math.abs(Math.sin(x / 50)) * 80 -
            Math.sin(x / 18) * 12;
          break;
        case "canyons":
          y =
            GROUND_BASE -
            30 +
            Math.sin(x / 80) * 40 +
            (Math.sin(x / 15) > 0.6 ? 50 : 0);
          break;
        case "islands":
          y = GROUND_BASE - 20 + Math.sin(x / 40) * 15;
          break;
        default:
          break;
      }
      h[x] = Math.max(80, Math.min(GAME_HEIGHT - 40, y + rng.range(-2, 2)));
    }
    const hasWater = resolved === "islands";
    const waterLevel = hasWater ? GROUND_BASE + 30 : GAME_HEIGHT;
    const t = new Terrain(h, hasWater, waterLevel);
    if (hasWater) {
      for (let x = 0; x < GAME_WIDTH; x++) {
        if (x < 80 || x > GAME_WIDTH - 80) t.height[x] = GAME_HEIGHT + 50;
      }
    }
    t.rebuildSolid();
    t.settleDirt();
    return t;
  }

  rebuildSolid(): void {
    this.solid.fill(0);
    for (let x = 0; x < GAME_WIDTH; x++) {
      const top = Math.floor(this.height[x]);
      for (let y = top; y < GAME_HEIGHT; y++) {
        this.solid[y * GAME_WIDTH + x] = 1;
      }
    }
  }

  surfaceY(x: number): number {
    const ix = Math.floor(x);
    if (ix < 0 || ix >= GAME_WIDTH) return GROUND_BASE;
    return this.height[ix];
  }

  isSolid(px: number, py: number): boolean {
    const x = Math.floor(px);
    const y = Math.floor(py);
    if (x < 0 || x >= GAME_WIDTH || y < 0 || y >= GAME_HEIGHT) return false;
    return this.solid[y * GAME_WIDTH + x] === 1;
  }

  inWater(px: number, py: number): boolean {
    return this.hasWater && py > this.waterLevel && px > 80 && px < GAME_WIDTH - 80;
  }

  crater(cx: number, cy: number, radius: number, dig: number): void {
    const r = radius;
    for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(GAME_WIDTH, Math.ceil(cx + r)); x++) {
      const dx = x - cx;
      const maxDy = Math.sqrt(Math.max(0, r * r - dx * dx));
      const bottom = cy + maxDy;
      if (bottom > this.height[x]) {
        this.height[x] = Math.min(GAME_HEIGHT - 5, bottom);
      }
      const topCut = cy - maxDy - dig * 0.3;
      if (topCut < this.height[x]) {
        this.height[x] = Math.max(60, topCut);
      }
    }
    this.rebuildSolid();
    this.settleDirt();
  }

  addMound(cx: number, amount: number): void {
    const r = 28;
    for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(GAME_WIDTH, Math.ceil(cx + r)); x++) {
      const dx = (x - cx) / r;
      const bump = Math.cos(dx * Math.PI * 0.5) * amount;
      this.height[x] = Math.max(60, this.height[x] - bump);
    }
    this.rebuildSolid();
    this.settleDirt();
  }

  digLine(x0: number, y0: number, x1: number, y1: number, width: number): void {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      this.crater(px, py, width, width * 0.5);
    }
  }

  /** Drop unsupported columns until stable. */
  settleDirt(): void {
    let changed = true;
    let iter = 0;
    while (changed && iter < 12) {
      changed = false;
      iter++;
      for (let x = 1; x < GAME_WIDTH - 1; x++) {
        const h = this.height[x];
        const left = this.height[x - 1];
        const right = this.height[x + 1];
        if (h + 4 < left || h + 4 < right) {
          const target = (left + right) / 2 + 1;
          if (target > h) {
            this.height[x] = Math.min(target, h + 6);
            changed = true;
          }
        }
      }
    }
    this.rebuildSolid();
  }

  earthquake(cx: number, strength: number): void {
    for (const t of []) {
      void t;
    }
    for (let x = 0; x < GAME_WIDTH; x++) {
      const dist = Math.abs(x - cx);
      if (dist < 120) {
        this.height[x] += (Math.random() - 0.3) * strength * 0.15;
        this.height[x] = Math.max(60, Math.min(GAME_HEIGHT - 20, this.height[x]));
      }
    }
    this.rebuildSolid();
    this.settleDirt();
  }
}