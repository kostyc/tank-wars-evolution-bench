import {
  GAME_HEIGHT,
  GAME_WIDTH,
  TANK_HEIGHT,
  TANK_WIDTH,
} from "../core/constants.js";
import type { GameEngine } from "../core/game-engine.js";
import { PAL } from "./palette.js";
import { drawText } from "./font.js";

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  flash = 0;
  legendCollapsed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d");
    this.ctx = ctx;
    canvas.width = GAME_WIDTH;
    canvas.height = GAME_HEIGHT;
  }

  draw(engine: GameEngine, helpOpen: boolean, pause: boolean): void {
    const ctx = this.ctx;
    if (this.flash > 0) {
      ctx.fillStyle = PAL.white;
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      this.flash--;
      return;
    }
    ctx.fillStyle = PAL.black;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  this.drawSky(engine);
    this.drawTerrain(engine);
    this.drawNapalm(engine);
    for (const t of engine.tanks) {
      if (t.alive) this.drawTank(t);
    }
    for (const p of engine.projectiles) {
      ctx.fillStyle = p.tracer ? PAL.yellow : PAL.lightRed;
      ctx.fillRect(Math.floor(p.x) - 1, Math.floor(p.y) - 1, 3, 3);
    }
    for (const e of engine.events.splice(0)) {
      if (e.nukeFlash) this.flash = 8;
      ctx.fillStyle = PAL.yellow;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawHud(engine, pause);
    if (helpOpen) this.drawHelp();
    else if (!this.legendCollapsed) this.drawLegend();
  }

  drawSky(engine: GameEngine): void {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
    g.addColorStop(0, "#000055");
    g.addColorStop(1, "#000022");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    const wind = engine.wind;
    drawText(ctx, `WIND ${wind >= 0 ? ">>" : "<<"} ${Math.abs(wind).toFixed(1)}`, 8, 8, PAL.lightCyan);
    drawText(ctx, `RND ${engine.round}/${engine.settings.rounds}`, 520, 8, PAL.yellow);
    drawText(ctx, `WALL ${engine.wallMode.toUpperCase()}`, 400, 8, PAL.lightGray);
  }

  drawTerrain(engine: GameEngine): void {
    const ctx = this.ctx;
    const t = engine.terrain;
    if (t.hasWater) {
      ctx.fillStyle = PAL.blue;
      ctx.fillRect(80, t.waterLevel, GAME_WIDTH - 160, GAME_HEIGHT - t.waterLevel);
    }
    ctx.fillStyle = PAL.brown;
    ctx.beginPath();
    ctx.moveTo(0, GAME_HEIGHT);
    for (let x = 0; x < GAME_WIDTH; x++) {
      ctx.lineTo(x, t.height[x]);
    }
    ctx.lineTo(GAME_WIDTH, GAME_HEIGHT);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PAL.green;
    for (let x = 0; x < GAME_WIDTH; x += 4) {
      const y = t.height[x];
      ctx.fillRect(x, y - 2, 3, 2);
    }
  }

  drawNapalm(engine: GameEngine): void {
    const ctx = this.ctx;
    for (const n of engine.napalm) {
      ctx.fillStyle = PAL.lightRed;
      ctx.fillRect(n.x - 3, n.y - 2, 6, 4);
    }
  }

  drawTank(t: { x: number; y: number; angle: number; color: string; hp: number; activeShield: { kind: string } | null }): void {
    const ctx = this.ctx;
    ctx.fillStyle = t.color;
    ctx.fillRect(t.x - TANK_WIDTH / 2, t.y, TANK_WIDTH, TANK_HEIGHT);
    const rad = (t.angle * Math.PI) / 180;
    const bx = t.x + Math.cos(rad) * 10;
    const by = t.y + 4 - Math.sin(rad) * 10;
    ctx.strokeStyle = PAL.lightGray;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y + 4);
    ctx.lineTo(bx, by);
    ctx.stroke();
    if (t.activeShield) {
      ctx.strokeStyle = PAL.lightCyan;
      ctx.strokeRect(t.x - TANK_WIDTH / 2 - 2, t.y - 2, TANK_WIDTH + 4, TANK_HEIGHT + 4);
    }
    ctx.fillStyle = PAL.red;
    const w = Math.max(0, (t.hp / 100) * TANK_WIDTH);
    ctx.fillRect(t.x - TANK_WIDTH / 2, t.y - 4, w, 2);
  }

  drawHud(engine: GameEngine, pause: boolean): void {
    const ctx = this.ctx;
    const t = engine.currentTank();
    drawText(ctx, `TURN: ${t.name}`, 8, GAME_HEIGHT - 56, PAL.white);
    drawText(ctx, `HP ${t.hp} $ ${t.money}`, 8, GAME_HEIGHT - 44, PAL.lightGreen);
    drawText(
      ctx,
      `WPN ${engine.selectedWeapon} ANG ${t.angle.toFixed(0)} PWR ${engine.getPower()}`,
      8,
      GAME_HEIGHT - 32,
      PAL.yellow,
    );
    const ammo =
      t.inventory.ammo[engine.selectedWeapon] ?? (engine.selectedWeapon === "Shell" ? "INF" : 0);
    drawText(ctx, `AMMO ${ammo} FUEL ${t.fuel}`, 8, GAME_HEIGHT - 20, PAL.lightGray);
    if (pause) {
      drawText(ctx, "PAUSED", 280, 220, PAL.lightMagenta, 2);
    }
    if (engine.phase === "shop") {
      ctx.fillStyle = "rgba(0,0,40,0.9)";
      ctx.fillRect(40, 60, 560, 360);
      drawText(ctx, "SHOP", 280, 80, PAL.yellow, 2);
      const id = engine.shopQueue[engine.shopIndex];
      const shopTank = engine.tanks[id];
      drawText(ctx, `${shopTank.name} $${shopTank.money}`, 80, 110, PAL.white);
    }
    if (engine.phase === "matchEnd") {
      ctx.fillStyle = "rgba(0,0,0,0.85)";
      ctx.fillRect(80, 120, 480, 240);
      const w = engine.matchWinner();
      drawText(ctx, "MATCH OVER", 240, 140, PAL.yellow, 2);
      drawText(ctx, `Winner: ${w?.name ?? "?"}`, 120, 180, PAL.white);
      let y = 210;
      for (const tk of engine.tanks) {
        drawText(
          ctx,
          `${tk.name} wins ${tk.roundWins} $${tk.totalEarnings}`,
          100,
          y,
          PAL.lightGray,
        );
        y += 14;
      }
      drawText(ctx, "ENTER menu", 220, 340, PAL.cyan);
    }
  }

  drawLegend(): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(GAME_WIDTH - 152, GAME_HEIGHT - 100, 148, 96);
    drawText(ctx, "L aim R pwr", GAME_WIDTH - 148, GAME_HEIGHT - 92, PAL.lightGray);
    drawText(ctx, "SPC fire AD mv", GAME_WIDTH - 148, GAME_HEIGHT - 78, PAL.lightGray);
    drawText(ctx, "QE wpn S shld", GAME_WIDTH - 148, GAME_HEIGHT - 64, PAL.lightGray);
    drawText(ctx, "T trace H help", GAME_WIDTH - 148, GAME_HEIGHT - 50, PAL.lightGray);
    drawText(ctx, "P pause ESC", GAME_WIDTH - 148, GAME_HEIGHT - 36, PAL.lightGray);
  }

  drawHelp(): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,80,0.95)";
    ctx.fillRect(24, 24, 592, 432);
    drawText(ctx, "TANK WARS EVOLUTION", 180, 40, PAL.yellow, 2);
    const lines = [
      "1990s era - hot seat + CPU",
      "14 weapons - shop after each round",
      "Arrows: angle/power (shift=fine)",
      "Space fire  AD move  S shield",
      "Q/E weapon  T tracer  P pause",
      "F fullscreen  Cmd+Q quit",
      "CPUs: 5 presets + custom I/S/A",
      "Press H to close",
    ];
    let y = 90;
    for (const line of lines) {
      drawText(ctx, line, 48, y, PAL.white);
      y += 18;
    }
  }
}