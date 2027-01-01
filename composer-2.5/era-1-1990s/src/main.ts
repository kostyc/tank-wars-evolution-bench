import { GameEngine } from "./core/game-engine.js";
import { runCpuTurn } from "./ai/cpu.js";
import { BeepEngine } from "./audio/beep.js";
import type { MatchSettings } from "./core/types.js";
import { Renderer } from "./render/renderer.js";
import {
  defaultSettings,
  loadSettings,
  saveSettings,
  type SavedSettings,
} from "./storage/save.js";
import { SetupScreen } from "./ui/setup-screen.js";
import { ShopUi } from "./ui/shop.js";
import { SeededRng } from "./core/rng.js";
import { SHOP_PRICES, type ShopItem } from "./core/constants.js";
import { drawText } from "./render/font.js";
import { PAL } from "./render/palette.js";

type AppMode = "menu" | "game";

const params = new URLSearchParams(location.search);
const simMode = params.get("sim") === "1";
const simSeed = params.get("seed") ?? "bench-seed";
const simRounds = parseInt(params.get("rounds") ?? "50", 10);

const app = document.getElementById("app")!;
const canvas = document.createElement("canvas");
app.appendChild(canvas);
const renderer = new Renderer(canvas);
const audio = new BeepEngine();

let mode: AppMode = "menu";
let saved: SavedSettings = loadSettings() ?? defaultSettings();
const setup = new SetupScreen(saved);
const shopUi = new ShopUi();
let engine: GameEngine | null = null;
let helpOpen = false;
let paused = false;
let rng = new SeededRng(saved.seed);
let lastTime = 0;
let turnTimerLeft = 0;
let fpsScale = 1;

function scaleCanvas(): void {
  const sw = window.innerWidth / 640;
  const sh = window.innerHeight / 480;
  fpsScale = Math.min(sw, sh);
  canvas.style.width = `${640 * fpsScale}px`;
  canvas.style.height = `${480 * fpsScale}px`;
}

window.addEventListener("resize", scaleCanvas);
scaleCanvas();

function startMatch(): void {
  saveSettings(saved);
  const players = saved.players.slice(0, saved.playerCount);
  const settings: MatchSettings = {
    seed: saved.seed,
    rounds: saved.rounds,
    players,
    wall: saved.wall,
    terrain: saved.terrain,
    turnTimer: saved.turnTimer,
    shieldUsesTurn: true,
  };
  engine = new GameEngine(settings);
  rng = new SeededRng(settings.seed);
  mode = "game";
  turnTimerLeft = saved.turnTimer;
  audio.menu();
}

function toMatchSettingsForSim(): MatchSettings {
  return {
    seed: simSeed,
    rounds: simRounds,
    players: Array.from({ length: 8 }, (_, i) => ({
      name: `CPU ${i + 1}`,
      color: `hsl(${i * 45},70%,50%)`,
      type: "cpu" as const,
      cpu: { intelligence: 3, skill: 3, aggression: 3 },
    })),
    wall: "bounce",
    terrain: "rolling",
    turnTimer: 0,
    shieldUsesTurn: true,
  };
}

let simLog = "";
async function runSimInBrowser(): Promise<void> {
  engine = new GameEngine(toMatchSettingsForSim());
  rng = new SeededRng(simSeed);
  mode = "game";
  let safety = 0;
  const turnTimes: number[] = [];
  while (engine.phase !== "matchEnd" && safety < 300000) {
    safety++;
    if (engine.phase === "shop") {
      if (engine.shopQueue.length === 0) engine.startShop();
      while (engine.phase === "shop") {
        const id = engine.shopQueue[engine.shopIndex];
        const { cpuShop: cpuShopFn } = await import("./ai/cpu.js");
        cpuShopFn(engine, engine.tanks[id], rng);
        engine.advanceShop();
      }
      continue;
    }
    if (engine.phase === "firing") {
      engine.tickProjectiles();
      continue;
    }
    if (engine.phase === "aim") {
      const t0 = performance.now();
      runCpuTurn(engine);
      engine.resolveFiring(3000);
      turnTimes.push(performance.now() - t0);
      const alive = engine.tanks.filter((t) => t.alive);
      if (alive.length <= 1) engine.checkRoundEnd();
    }
  }
  const w = engine.matchWinner();
  const avg = turnTimes.reduce((a, b) => a + b, 0) / (turnTimes.length || 1);
  simLog = `SIM DONE winner=${w?.name} avgTurn=${avg.toFixed(2)}ms turns=${turnTimes.length}`;
  console.log(simLog);
  document.body.insertAdjacentHTML("beforeend", `<pre id="sim-out">${simLog}</pre>`);
}

if (simMode) {
  void runSimInBrowser();
}

window.addEventListener("keydown", (e) => {
  if (e.key === "f" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    if (!document.fullscreenElement) void canvas.requestFullscreen();
    else void document.exitFullscreen();
  }
  if (e.key === "F" && !e.metaKey && !e.ctrlKey) {
    if (!document.fullscreenElement) void canvas.requestFullscreen();
    else void document.exitFullscreen();
  }
  handleKey(e.key, e.shiftKey);
});

function handleKey(key: string, shift: boolean): void {
  if (mode === "menu") {
    const act = setup.handleKey(key);
    if (act?.type === "start") startMatch();
    if (key === "Tab") {
      setup.ensurePlayers();
      const idx = 1;
      const p = setup.settings.players[idx];
      p.type = p.type === "human" ? "cpu" : "human";
      if (p.type === "cpu" && !p.cpu) p.cpu = { intelligence: 3, skill: 3, aggression: 3 };
    }
    saved = setup.settings;
  } else if (engine) {
    if (engine.phase === "matchEnd" && key === "Enter") {
      mode = "menu";
      engine = null;
      return;
    }
    if (engine.phase === "shop") {
      shopUi.process(engine, key, rng);
      return;
    }
    if (key === "Escape") {
      mode = "menu";
      engine = null;
      return;
    }
    if (key === "h" || key === "H") helpOpen = !helpOpen;
    if (key === "p" || key === "P") paused = !paused;
    if (paused || helpOpen) return;
    if (engine.phase !== "aim") return;
    const t = engine.currentTank();
    if (t.type === "cpu") return;
    const step = shift ? 1 : 3;
    if (key === "ArrowLeft") engine.adjustAngle(-step);
    if (key === "ArrowRight") engine.adjustAngle(step);
    if (key === "ArrowUp") engine.adjustPower(step);
    if (key === "ArrowDown") engine.adjustPower(-step);
    if (key === " ") {
      engine.fire(false);
      audio.fire();
    }
    if (key === "q" || key === "Q" || key === "Tab") engine.cycleWeapon(-1);
    if (key === "e" || key === "E") engine.cycleWeapon(1);
    if (key === "a" || key === "A") engine.moveTank(-1);
    if (key === "d" || key === "D") engine.moveTank(1);
    if (key === "s" || key === "S") engine.raiseShield();
    if (key === "t" || key === "T") engine.fire(true);
  }
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = now - lastTime;
  lastTime = now;
  if (dt > 500) return;

  if (mode === "menu") {
    setup.draw(renderer.ctx);
    return;
  }
  if (!engine) return;

  if (engine.phase === "firing") {
    engine.tickProjectiles();
    if (engine.events.length) audio.explode();
  }

  if (engine.phase === "aim" && !paused && !helpOpen) {
    const t = engine.currentTank();
    if (t.type === "cpu") {
      runCpuTurn(engine);
      audio.fire();
    } else if (saved.turnTimer > 0) {
      turnTimerLeft -= dt / 1000;
      if (turnTimerLeft <= 0) {
        engine.fire(false);
        turnTimerLeft = saved.turnTimer;
      }
    }
  }

  renderer.draw(engine, helpOpen, paused);
  if (engine.phase === "shop") {
    const ctx = renderer.ctx;
    const id = engine.shopQueue[engine.shopIndex];
    const tank = engine.tanks[id];
    let y = 140;
    const items = Object.keys(SHOP_PRICES) as ShopItem[];
    for (let i = 0; i < items.length; i++) {
      drawText(
        ctx,
        `${i === shopUi.cursor ? ">" : " "} ${items[i]} $${SHOP_PRICES[items[i]]}`,
        80,
        y,
        PAL.lightGreen,
      );
      y += 12;
    }
    drawText(ctx, shopUi.message, 80, 380, PAL.yellow);
    drawText(ctx, "Enter buy  Tab done", 80, 400, PAL.lightGray);
    if (tank.type === "cpu") {
      /* auto */
    }
  }
}

requestAnimationFrame(frame);

// Expose for automated tests
(globalThis as unknown as { __TWE_ENGINE?: () => GameEngine | null }).__TWE_ENGINE = () =>
  engine;