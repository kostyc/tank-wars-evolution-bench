import { CPU_PRESETS, type TerrainType, type TurnTimer, type WallMode } from "../core/constants.js";
import {
  DEFAULT_PRESENTATION,
  type GraphicsQuality,
  type PresentationSettings,
} from "../render/accessibility.js";
import type { SavedSettings } from "../storage/save.js";
import type { SetupAction } from "./setup-screen.js";

const WALLS: WallMode[] = ["open", "wrap", "bounce", "concrete", "random"];
const TERRAINS: TerrainType[] = ["rolling", "mountains", "canyons", "islands", "random"];
const TIMERS: TurnTimer[] = [0, 15, 30, 60];
const QUALITIES: GraphicsQuality[] = ["low", "medium", "high"];

export class SetupDom {
  settings: SavedSettings;
  presentation: PresentationSettings;
  selectedRow = 0;
  el: HTMLDivElement;
  private rows = [
    "seed",
    "rounds",
    "players",
    "wall",
    "terrain",
    "timer",
    "quality",
    "colorblind",
    "uiScale",
    "reducedMotion",
    "start",
  ] as const;

  constructor(settings: SavedSettings, presentation: PresentationSettings = DEFAULT_PRESENTATION) {
    this.settings = settings;
    this.presentation = { ...DEFAULT_PRESENTATION, ...presentation };
    this.el = document.createElement("div");
    this.el.className = "setup-screen";
    this.render();
  }

  show(visible: boolean): void {
    this.el.classList.toggle("hidden", !visible);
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

  render(): void {
    this.ensurePlayers();
    const p = this.presentation;
    const items: { label: string; value: string }[] = [
      { label: "Seed", value: this.settings.seed },
      { label: "Rounds", value: String(this.settings.rounds) },
      { label: "Players", value: String(this.settings.playerCount) },
      { label: "Walls", value: this.settings.wall },
      { label: "Terrain", value: this.settings.terrain },
      { label: "Timer", value: this.settings.turnTimer ? `${this.settings.turnTimer}s` : "Off" },
      { label: "Graphics", value: p.graphicsQuality },
      { label: "Colorblind palette", value: p.colorblindMode ? "On" : "Off" },
      { label: "UI scale", value: p.uiScale.toFixed(2) },
      { label: "Reduced motion", value: p.reducedMotion ? "On" : "Off" },
      { label: "Start match", value: "▶" },
    ];
    const menu = items
      .map(
        (it, i) =>
          `<div class="setup-row ${i === this.selectedRow ? "selected" : ""}" data-row="${i}"><span>${it.label}</span><span>${it.value}</span></div>`,
      )
      .join("");
    const players = Array.from({ length: this.settings.playerCount }, (_, i) => {
      const pl = this.settings.players[i];
      return `<div class="setup-player">${pl.name} <em>${pl.type}</em></div>`;
    }).join("");
    this.el.innerHTML = `
      <div class="setup-card">
        <h1>Tank Wars Evolution</h1>
        <p class="subtitle">2027 — Modern Graphics</p>
        <div class="setup-grid">
          <div class="setup-menu">${menu}</div>
          <div class="setup-players"><h3>Roster</h3>${players}<p class="hint">Tab: toggle P2–P8 Human/CPU</p></div>
        </div>
        <p class="setup-footer">↑↓ select · ←→ edit · Enter start</p>
      </div>`;
  }

  handleKey(key: string): SetupAction | null {
    const row = this.rows[this.selectedRow];
    if (key === "ArrowUp") {
      this.selectedRow = (this.selectedRow + this.rows.length - 1) % this.rows.length;
      this.render();
      return null;
    }
    if (key === "ArrowDown") {
      this.selectedRow = (this.selectedRow + 1) % this.rows.length;
      this.render();
      return null;
    }
    if (row === "start" && key === "Enter") return { type: "start" };
    const delta = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
    if (!delta) return null;
    if (row === "rounds") {
      this.settings.rounds = Math.min(20, Math.max(1, this.settings.rounds + delta));
    } else if (row === "players") {
      this.settings.playerCount = Math.min(8, Math.max(2, this.settings.playerCount + delta));
    } else if (row === "wall") {
      const i = WALLS.indexOf(this.settings.wall);
      this.settings.wall = WALLS[(i + delta + WALLS.length) % WALLS.length];
    } else if (row === "terrain") {
      const i = TERRAINS.indexOf(this.settings.terrain);
      this.settings.terrain = TERRAINS[(i + delta + TERRAINS.length) % TERRAINS.length];
    } else if (row === "timer") {
      const i = TIMERS.indexOf(this.settings.turnTimer);
      this.settings.turnTimer = TIMERS[(i + delta + TIMERS.length) % TIMERS.length];
    } else if (row === "quality") {
      const i = QUALITIES.indexOf(this.presentation.graphicsQuality);
      this.presentation.graphicsQuality = QUALITIES[(i + delta + QUALITIES.length) % QUALITIES.length];
    } else if (row === "colorblind") {
      this.presentation.colorblindMode = !this.presentation.colorblindMode;
    } else if (row === "uiScale") {
      this.presentation.uiScale = Math.min(1.35, Math.max(0.85, this.presentation.uiScale + delta * 0.05));
    } else if (row === "reducedMotion") {
      this.presentation.reducedMotion = !this.presentation.reducedMotion;
    }
    this.render();
    return null;
  }
}