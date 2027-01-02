import { GameEngine } from "./core/game-engine.js";
import { cpuShop, runCpuTurn } from "./ai/cpu.js";
import { SpatialAudioEngine } from "./audio/spatial-audio.js";
import type { MatchSettings } from "./core/types.js";
import { pollGamepad } from "./input/gamepad.js";
import { applyColorblindColors } from "./render/accessibility.js";
import { ModernRenderer } from "./render/modern-renderer.js";
import {
  defaultSettings,
  loadSettings,
  saveSettings,
  type SavedSettings,
} from "./storage/save.js";
import { HudOverlay } from "./ui/hud-overlay.js";
import { SetupDom } from "./ui/setup-dom.js";
import { ShopUi } from "./ui/shop.js";
import { SeededRng } from "./core/rng.js";
import { SHOP_PRICES, type ShopItem } from "./core/constants.js";

type AppMode = "menu" | "game";

const params = new URLSearchParams(location.search);
const simMode = params.get("sim") === "1";
const simSeed = params.get("seed") ?? "bench-seed";
const simRounds = parseInt(params.get("rounds") ?? "50", 10);

const app = document.getElementById("app")!;
const wrap = document.createElement("div");
wrap.className = "game-wrap";
app.appendChild(wrap);

const canvas = document.createElement("canvas");
canvas.className = "game-canvas";
wrap.appendChild(canvas);

let saved: SavedSettings = loadSettings() ?? defaultSettings();
const setup = new SetupDom(saved, saved.presentation);
app.appendChild(setup.el);
const hud = new HudOverlay(wrap);
const renderer = new ModernRenderer(canvas, saved.presentation);
const audio = new SpatialAudioEngine();
const shopUi = new ShopUi();

let mode: AppMode = "menu";
let engine: GameEngine | null = null;
let helpOpen = false;
let paused = false;
let rng = new SeededRng(saved.seed);
let lastTime = 0;
let turnTimerLeft = 0;
let firstPlayableLogged = false;

function resize(): void {
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  renderer.resize();
}
window.addEventListener("resize", resize);
resize();

function startMatch(): void {
  saved.presentation = setup.presentation;
  saved = setup.settings;
  saveSettings(saved);
  const players = saved.players.slice(0, saved.playerCount).map((p, i) => ({
    ...p,
    color: applyColorblindColors(
      saved.players.map((x) => x.color),
      saved.presentation.colorblindMode,
    )[i],
  }));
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
  setup.show(false);
  renderer.setPresentation(saved.presentation);
  hud.setUiScale(saved.presentation.uiScale);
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

async function runSimInBrowser(): Promise<void> {
  engine = new GameEngine(toMatchSettingsForSim());
  rng = new SeededRng(simSeed);
  mode = "game";
  setup.show(false);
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
  const simLog = `SIM DONE winner=${w?.name} avgTurn=${avg.toFixed(2)}ms turns=${turnTimes.length}`;
  console.log(simLog);
  document.body.insertAdjacentHTML("beforeend", `<pre id="sim-out">${simLog}</pre>`);
}

if (simMode) {
  void runSimInBrowser();
}

window.addEventListener("keydown", (e) => {
  if (e.key === "f" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    if (!document.fullscreenElement) void wrap.requestFullscreen();
    else void document.exitFullscreen();
  }
  if (e.key === "F" && !e.metaKey && !e.ctrlKey) {
    if (!document.fullscreenElement) void wrap.requestFullscreen();
    else void document.exitFullscreen();
  }
  handleKey(e.key, e.shiftKey);
});

function applyGamepad(): void {
  if (mode !== "game" || !engine || paused || helpOpen) return;
  if (engine.phase !== "aim") return;
  const t = engine.currentTank();
  if (t.type === "cpu") return;
  for (const a of pollGamepad()) {
    if (a.type === "angle") engine.adjustAngle(a.delta);
    if (a.type === "power") engine.adjustPower(a.delta);
    if (a.type === "move") engine.moveTank(a.dir);
    if (a.type === "weapon") engine.cycleWeapon(a.dir);
    if (a.type === "shield") engine.raiseShield();
    if (a.type === "tracer") engine.fire(true);
    if (a.type === "fire") {
      engine.fire(false);
      audio.fire(t.x);
    }
  }
}

function handleKey(key: string, shift: boolean): void {
  if (mode === "menu") {
    const act = setup.handleKey(key);
    if (act?.type === "start") startMatch();
    if (key === "Tab") {
      setup.ensurePlayers();
      const idx = Math.min(7, Math.max(1, setup.settings.playerCount - 1));
      const p = setup.settings.players[idx];
      p.type = p.type === "human" ? "cpu" : "human";
      if (p.type === "cpu" && !p.cpu) p.cpu = { intelligence: 3, skill: 3, aggression: 3 };
      setup.render();
    }
    saved = setup.settings;
  } else if (engine) {
    if (engine.phase === "matchEnd" && key === "Enter") {
      mode = "menu";
      engine = null;
      setup.show(true);
      return;
    }
    if (engine.phase === "shop") {
      if (engine.shopQueue.length === 0) engine.startShop();
      const items = Object.keys(SHOP_PRICES) as ShopItem[];
      shopUi.process(engine, key, rng);
      const id = engine.shopQueue[engine.shopIndex];
      const tank = engine.tanks[id];
      if (tank?.type === "cpu") {
        /* shop UI auto in frame */
      }
      void items;
      return;
    }
    if (key === "Escape") {
      mode = "menu";
      engine = null;
      setup.show(true);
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
      audio.fire(t.x);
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
  const rawDt = now - lastTime;
  lastTime = now;
  if (rawDt > 500) return;
  const dt = Math.min(0.05, rawDt / 1000);

  applyGamepad();

  if (mode === "menu") {
    hud.update(null, false, false);
    return;
  }
  if (!engine) return;

  const prevAlive = engine.tanks.map((t) => t.alive);

  if (engine.phase === "firing") {
    engine.tickProjectiles();
    for (const ex of engine.events) {
      audio.explode(ex.x, ex.nukeFlash === true);
    }
  }

  if (engine.phase === "aim" && !paused && !helpOpen) {
    const t = engine.currentTank();
    if (t.type === "cpu") {
      runCpuTurn(engine);
      audio.fire(t.x);
    } else if (saved.turnTimer > 0) {
      turnTimerLeft -= dt;
      if (turnTimerLeft <= 0) {
        engine.fire(false);
        audio.fire(t.x);
        turnTimerLeft = saved.turnTimer;
      }
    }
  }

  if (engine.phase === "shop") {
    if (engine.shopQueue.length === 0) engine.startShop();
    const id = engine.shopQueue[engine.shopIndex];
    const tank = engine.tanks[id];
    if (tank?.type === "cpu") {
      cpuShop(engine, tank, rng);
      engine.advanceShop();
    }
  }

  engine.tanks.forEach((t, i) => {
    if (prevAlive[i] && !t.alive) renderer.recordKillShot(engine!);
  });

  renderer.update(dt, engine);
  renderer.draw(engine, helpOpen, paused);
  hud.update(engine, paused, helpOpen);

  if (!firstPlayableLogged && engine.round >= 1 && engine.phase !== "matchEnd") {
    firstPlayableLogged = true;
    const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    console.log(`FIRST_PLAYABLE ${stamp}`);
    (window as unknown as { __FIRST_PLAYABLE?: string }).__FIRST_PLAYABLE = stamp;
  }
}

requestAnimationFrame(frame);

(globalThis as unknown as { __TWE_ENGINE?: () => GameEngine | null }).__TWE_ENGINE = () =>
  engine;