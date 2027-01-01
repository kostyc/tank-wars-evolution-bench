import { CPU_PRESETS, type TerrainType, type WallMode } from "../core/constants.js";
import { drawText } from "../render/font.js";
import { PAL } from "../render/palette.js";
import type { SavedSettings } from "../storage/save.js";
export type SetupAction =
  | { type: "start" }
  | { type: "field"; field: keyof SavedSettings; delta: number }
  | { type: "togglePlayerType"; index: number }
  | { type: "seed"; value: string };

export class SetupScreen {
  settings: SavedSettings;
  selectedRow = 0;
  menuItems = [
    "seed",
    "rounds",
    "players",
    "wall",
    "terrain",
    "timer",
    "start",
  ] as const;

  constructor(settings: SavedSettings) {
    this.settings = settings;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = PAL.black;
    ctx.fillRect(0, 0, 640, 480);
    drawText(ctx, "TANK WARS EVOLUTION", 140, 40, PAL.yellow, 2);
    drawText(ctx, "1990s EDITION", 240, 68, PAL.lightCyan);
    let y = 110;
    const items = [
      `Seed: ${this.settings.seed}`,
      `Rounds: ${this.settings.rounds}`,
      `Players: ${this.settings.playerCount}`,
      `Walls: ${this.settings.wall}`,
      `Terrain: ${this.settings.terrain}`,
      `Timer: ${this.settings.turnTimer || "OFF"}`,
      ">>> START MATCH <<<",
    ];
    items.forEach((line, i) => {
      drawText(ctx, line, 80, y, i === this.selectedRow ? PAL.yellow : PAL.lightGray);
      y += 22;
    });
    drawText(ctx, "Up/Dn select  L/R edit  Enter start", 80, 400, PAL.darkGray);
    drawText(ctx, "Tab: toggle P2-8 Human/CPU", 80, 420, PAL.darkGray);
    this.ensurePlayers();
    let py = 250;
    for (let i = 0; i < this.settings.playerCount; i++) {
      const p = this.settings.players[i];
      drawText(
        ctx,
        `P${i + 1} ${p.name.slice(0, 8)} [${p.type.toUpperCase()}]`,
        360,
        py,
        p.type === "human" ? PAL.lightGreen : PAL.lightRed,
      );
      py += 14;
    }
  }

  ensurePlayers(): void {
    while (this.settings.players.length < 8) {
      const n = this.settings.players.length;
      this.settings.players.push({
        name: `CPU ${n + 1}`,
        color: `hsl(${n * 40}, 75%, 55%)`,
        type: "cpu",
        cpu: { ...CPU_PRESETS[2] },
      });
    }
  }

  handleKey(key: string): SetupAction | null {
    if (key === "ArrowUp") {
      this.selectedRow = (this.selectedRow + this.menuItems.length - 1) % this.menuItems.length;
      return null;
    }
    if (key === "ArrowDown") {
      this.selectedRow = (this.selectedRow + 1) % this.menuItems.length;
      return null;
    }
    if (key === "Enter" && this.menuItems[this.selectedRow] === "start") {
      return { type: "start" };
    }
    if (key === "Tab") {
      const idx = 1 + (this.settings.playerCount > 1 ? 1 : 0);
      return { type: "togglePlayerType", index: idx % this.settings.playerCount };
    }
    const row = this.menuItems[this.selectedRow];
    if (key === "ArrowLeft" || key === "ArrowRight") {
      const d = key === "ArrowRight" ? 1 : -1;
      if (row === "rounds") {
        this.settings.rounds = Math.max(1, Math.min(20, this.settings.rounds + d));
      } else if (row === "players") {
        this.settings.playerCount = Math.max(2, Math.min(8, this.settings.playerCount + d));
      } else if (row === "wall") {
        const walls: WallMode[] = ["open", "wrap", "bounce", "concrete", "random"];
        const i = walls.indexOf(this.settings.wall);
        this.settings.wall = walls[(i + d + walls.length) % walls.length];
      } else if (row === "terrain") {
        const terrains: TerrainType[] = ["rolling", "mountains", "canyons", "islands", "random"];
        const i = terrains.indexOf(this.settings.terrain);
        this.settings.terrain = terrains[(i + d + terrains.length) % terrains.length];
      } else if (row === "timer") {
        const timers = [0, 15, 30, 60] as const;
        const i = timers.indexOf(this.settings.turnTimer);
        this.settings.turnTimer = timers[(i + d + timers.length) % timers.length];
      }
    }
    return null;
  }
}