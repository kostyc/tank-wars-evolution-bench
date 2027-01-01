import { sfx, setMuted } from "./audio/sfx.js";
import {
  CPU_PRESETS,
  ITEMS,
  PLAYER_COLORS,
  TERRAIN_TYPES,
  TIMER_OPTIONS,
  WALL_MODES,
  WEAPONS,
  clamp,
} from "./sim/constants.js";
import {
  autoShopCpus,
  beginFire,
  createMatch,
  currentTank,
  cycleShield,
  defaultSetup,
  finishShop,
  fireCurrent,
  humanShopDone,
  playMatchHeadless,
  startRound,
  stepVisibleFlight,
  tryMove,
} from "./sim/match.js";
import { cpuShop, cpuTakeTurn } from "./sim/cpu.js";
import { buy, catalog } from "./sim/shop.js";
import { rankPlayers } from "./sim/money.js";
import { stepFlight } from "./sim/resolve.js";
import {
  blit,
  clear,
  createBuffer,
  drawFires,
  drawHudBar,
  drawLegend,
  drawPanel,
  drawProjectile,
  drawSky,
  drawTank,
  drawTerrain,
  rect,
  text,
  textCenter,
} from "./render/draw.js";

const canvas = document.getElementById("view");
const view = canvas.getContext("2d", { alpha: false });
const buf = createBuffer();

const keys = new Set();
const ui = {
  screen: "title",
  setup: defaultSetup(),
  cursor: 0,
  shopCursor: 0,
  legend: true,
  paused: false,
  helpFrom: "title",
  flash: 0,
  message: "",
  seedEdit: false,
  nameEdit: -1,
  match: null,
  autoplay: false,
  sim: false,
  lastSave: 0,
  tracerPath: [],
  flightEvents: [],
  cpuWait: 0,
};

function params() {
  return new URLSearchParams(location.search);
}

async function loadSave() {
  try {
    if (window.tanksave) return await window.tanksave.load();
    const raw = localStorage.getItem("twe-1990s");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function storeSave() {
  const data = { setup: ui.setup, muted: false };
  try {
    if (window.tanksave) await window.tanksave.store(data);
    else localStorage.setItem("twe-1990s", JSON.stringify(data));
  } catch {
    /* offline local save only */
  }
}

function ensurePlayers(n) {
  while (ui.setup.players.length < n) {
    const i = ui.setup.players.length;
    ui.setup.players.push({
      name: i === 0 ? "PLAYER 1" : `CPU ${i + 1}`,
      type: i === 0 ? "human" : "cpu",
      color: PLAYER_COLORS[i],
      intel: 3,
      skill: 3,
      aggression: 3,
      preset: "regular",
    });
  }
  ui.setup.players = ui.setup.players.slice(0, n);
}

function startMatch() {
  storeSave();
  ui.match = createMatch(ui.setup);
  startRound(ui.match);
  ui.screen = "play";
  ui.paused = false;
  ui.cpuWait = ui.autoplay ? 0.02 : 0.4;
  sfx("ui");
}

function cycleWeapon(tank, dir) {
  const owned = WEAPONS.filter((w) => w.unlimited || (tank.inventory[w.id] || 0) > 0);
  if (!owned.length) return;
  const i = Math.max(0, owned.findIndex((w) => w.id === tank.weaponId));
  tank.weaponId = owned[(i + dir + owned.length) % owned.length].id;
  sfx("ui");
}

function humanCanAct() {
  const m = ui.match;
  if (!m || m.phase !== "aim" || ui.paused || ui.screen !== "play") return false;
  const t = currentTank(m);
  return t && t.alive && t.type === "human" && !ui.autoplay;
}

function handlePlayKey(key, shift) {
  const m = ui.match;
  const tank = currentTank(m);
  if (key === "h") {
    ui.helpFrom = "play";
    ui.screen = "help";
    return;
  }
  if (key === "p") {
    ui.paused = !ui.paused;
    return;
  }
  if (key === "escape") {
    ui.screen = "menu";
    return;
  }
  if (key === "`") {
    ui.legend = !ui.legend;
    return;
  }
  if (!humanCanAct()) return;
  const fineA = shift ? 1 : 3;
  const fineP = shift ? 1 : 3;
  if (key === "arrowleft") {
    tank.angle = clamp(tank.angle + fineA, 0, 180);
    sfx("aim");
  } else if (key === "arrowright") {
    tank.angle = clamp(tank.angle - fineA, 0, 180);
    sfx("aim");
  } else if (key === "arrowup") {
    tank.power = clamp(tank.power + fineP, 0, 100);
    sfx("aim");
  } else if (key === "arrowdown") {
    tank.power = clamp(tank.power - fineP, 0, 100);
    sfx("aim");
  } else if (key === " " || key === "space") {
    beginFire(m, false);
    sfx("fire");
  } else if (key === "t") {
    beginFire(m, true);
    sfx("fire");
  } else if (key === "tab" || key === "e") {
    cycleWeapon(tank, 1);
  } else if (key === "q") {
    cycleWeapon(tank, -1);
  } else if (key === "a") {
    if (tryMove(m, tank, -1)) sfx("move");
  } else if (key === "d") {
    if (tryMove(m, tank, 1)) sfx("move");
  } else if (key === "s") {
    cycleShield(tank);
    sfx("shield");
  }
}

function afterShot() {
  const m = ui.match;
  if (!m) return;
  for (const e of m.lastEvents || []) {
    if (e.type === "explode") sfx(e.flash ? "nuke" : "explode");
    if (e.flash) ui.flash = 8;
  }
  if (m.phase === "shop") {
    ui.screen = "shop";
    ui.shopCursor = 0;
    autoShopCpus(m);
    if (ui.autoplay) {
      while (m.phase === "shop") {
        const id = m.shopQueue[m.shopIndex];
        const p = m.tanks.find((t) => t.id === id);
        if (p) cpuShop(p, m.rng);
        humanShopDone(m);
      }
    }
    if (m.phase === "score") ui.screen = "score";
    else if (m.phase === "aim") ui.screen = "play";
    sfx("shop");
  }
  ui.cpuWait = ui.autoplay ? 0.02 : 0.35;
}

function tick(dt) {
  if (ui.flash > 0) ui.flash -= 1;
  const m = ui.match;
  if (!m || ui.paused) return;
  if (ui.screen !== "play" && ui.screen !== "shop") return;

  if (m.phase === "aim") {
    const tank = currentTank(m);
    if (m.setup.timer && tank && tank.type === "human" && !ui.autoplay) {
      m.turnClock -= dt;
      if (m.turnClock <= 0) {
        beginFire(m, false);
        sfx("fire");
        return;
      }
    }
    if (tank && tank.alive && (tank.type === "cpu" || ui.autoplay)) {
      ui.cpuWait -= dt;
      if (ui.cpuWait <= 0) {
        const plan = cpuTakeTurn(m, tank, m.rng);
        tank.lastShotTarget = plan.targetId;
        if (ui.autoplay) {
          fireCurrent(m, false);
          afterShot();
        } else {
          beginFire(m, false);
        }
        sfx("fire");
      }
    }
  }

  if (m.phase === "flight") {
    const steps = ui.autoplay ? 24 : 4;
    for (let i = 0; i < steps; i++) {
      if (stepVisibleFlight(m)) {
        afterShot();
        break;
      }
    }
  }

  if (m.phase === "shop") {
    ui.screen = "shop";
    autoShopCpus(m);
    if (ui.autoplay && m.phase === "shop") {
      const id = m.shopQueue[m.shopIndex];
      const p = m.tanks.find((t) => t.id === id);
      if (p) cpuShop(p, m.rng);
      humanShopDone(m);
    }
    if (m.phase === "score") ui.screen = "score";
    if (m.phase === "aim") {
      ui.screen = "play";
      ui.cpuWait = ui.autoplay ? 0.02 : 0.3;
    }
  }
}

function drawTitle() {
  clear(buf, 1);
  textCenter(buf, 80, "TANK WARS EVOLUTION", 14);
  textCenter(buf, 100, "1990s  --  DOS EDITION", 11);
  textCenter(buf, 180, "ENTER  NEW MATCH", 15);
  textCenter(buf, 200, "H      HELP", 15);
  textCenter(buf, 220, "ESC    QUIT", 15);
  textCenter(buf, 300, "ORIGINAL ARTILLERY  2-8 PLAYERS", 7);
  textCenter(buf, 320, "HOT-SEAT OR CPU  OFFLINE", 7);
}

function drawSetup() {
  clear(buf, 0);
  drawPanel(buf, 16, 12, 608, 456, "MATCH SETUP");
  const s = ui.setup;
  const lines = [
    `ROUNDS     ${s.rounds}`,
    `WALLS      ${s.walls.toUpperCase()}`,
    `TERRAIN    ${s.terrain.toUpperCase()}`,
    `TIMER      ${s.timer ? s.timer + " SEC" : "OFF"}`,
    `SEED       ${s.seed}`,
    `PLAYERS    ${s.players.length}`,
  ];
  lines.forEach((ln, i) => {
    text(buf, 40, 40 + i * 14, (ui.cursor === i ? ">" : " ") + ln, ui.cursor === i ? 14 : 15);
  });
  text(buf, 40, 140, "LEFT/RIGHT CHANGE   UP/DOWN SELECT   ENTER START", 7);
  s.players.forEach((p, i) => {
    const y = 160 + i * 28;
    const sel = ui.cursor === 6 + i;
    text(buf, 40, y, `${sel ? ">" : " "}P${i + 1} ${p.name}`, sel ? 14 : 144 + i);
    text(buf, 220, y, p.type.toUpperCase(), 15);
    text(buf, 280, y, `I${p.intel} S${p.skill} A${p.aggression}`, 11);
    text(buf, 400, y, p.preset ? p.preset.toUpperCase() : "CUSTOM", 7);
  });
  text(buf, 40, 430, "ON A PLAYER: T TYPE  C COLOR  1-5 PRESET  N NAME", 7);
}

function drawPlay() {
  const m = ui.match;
  drawSky(buf, ui.flash);
  drawTerrain(buf, m.terrain);
  for (const t of m.tanks) drawTank(buf, t, t.id === m.current);
  for (const p of m.projectiles) drawProjectile(buf, p);
  drawFires(buf, m.fires);
  drawHudBar(buf);
  const tank = currentTank(m);
  if (tank) {
    const ammo = tank.weaponId === "shell" ? "INF" : String(tank.inventory[tank.weaponId] || 0);
    const wname = (WEAPONS.find((w) => w.id === tank.weaponId) || WEAPONS[0]).name;
    text(buf, 8, 406, `${tank.name}  $${tank.money}  HP${tank.hp}`, 144 + tank.id);
    text(buf, 8, 418, `ANG ${tank.angle.toFixed(0)}  PWR ${tank.power.toFixed(0)}  ${wname} x${ammo}`, 15);
    text(buf, 8, 430, `FUEL ${tank.fuel}  WIND ${m.wind >= 0 ? ">" : "<"} ${Math.abs(m.wind).toFixed(1)}  R${m.round}/${m.setup.rounds}`, 11);
    text(buf, 8, 442, `WALLS ${m.walls.toUpperCase()}  ${m.terrain.type.toUpperCase()}  ${tank.type.toUpperCase()}`, 7);
    if (m.setup.timer) text(buf, 500, 406, `TIME ${Math.max(0, m.turnClock).toFixed(0)}`, 12);
  }
  drawLegend(buf, !ui.legend);
  if (ui.paused) {
    drawPanel(buf, 200, 160, 240, 80, "PAUSED");
    textCenter(buf, 200, "P TO RESUME", 15);
  }
}

function drawShop() {
  const m = ui.match;
  clear(buf, 0);
  const id = m.shopQueue[m.shopIndex];
  const p = m.tanks.find((t) => t.id === id);
  drawPanel(buf, 16, 12, 608, 456, "FIELD SUPPLY  --  TEXT MARKET");
  if (!p) {
    textCenter(buf, 200, "CLOSING SHOP", 15);
    return;
  }
  text(buf, 32, 36, `${p.name}  MONEY $${p.money}  WINNER FIRST`, 144 + p.id);
  const rows = catalog();
  rows.forEach((row, i) => {
    const y = 56 + i * 14;
    if (y > 420) return;
    const mark = i === ui.shopCursor ? ">" : " ";
    const have = row.category === "weapon" ? p.inventory[row.id] || 0 : row.id === "fuel" ? p.fuel : p.gear[row.id] || 0;
    text(buf, 32, y, `${mark}${row.name.padEnd(16, " ")} $${String(row.price).padStart(4, " ")}  HAVE ${have}`, i === ui.shopCursor ? 14 : 15);
  });
  text(buf, 32, 440, "UP/DOWN SELECT  ENTER BUY  ESC/TAB DONE", 7);
}

function drawScore() {
  const m = ui.match;
  clear(buf, 1);
  textCenter(buf, 30, "MATCH SCOREBOARD", 14);
  const ranked = rankPlayers(m.tanks);
  ranked.forEach((p, i) => {
    text(buf, 80, 70 + i * 20, `${i + 1}. ${p.name}  WINS ${p.wins}  $EARN ${p.earnings}  KILLS ${p.kills}`, 144 + p.id);
  });
  textCenter(buf, 280, `WINNER: ${ranked[0].name}`, 254);
  textCenter(buf, 320, "ENTER TITLE    H HELP", 15);
}

function drawHelp() {
  clear(buf, 0);
  drawPanel(buf, 16, 12, 608, 456, "HELP");
  const lines = [
    "LEFT/RIGHT  BARREL ANGLE (SHIFT FINE)",
    "UP/DOWN     POWER (SHIFT FINE)",
    "SPACE       FIRE",
    "TAB OR Q/E  SWITCH WEAPON",
    "A / D       MOVE (BURNS FUEL)",
    "S           RAISE / CYCLE SHIELD",
    "T           TRACER PREVIEW SHOT",
    "P           PAUSE",
    "ESC         MENU",
    "ENTER       CONFIRM",
    "F OR CMD+CTRL+F  FULL SCREEN",
    "CMD+Q       QUIT",
    "H           THIS HELP",
    "MOUSE       OPTIONAL: CLICK, DRAG AIM",
    "SHIELD RULE: RAISING A SHIELD IS FREE",
    "AND DOES NOT END YOUR TURN.",
    "REPAIR KITS APPLY AT TURN START.",
  ];
  lines.forEach((ln, i) => text(buf, 40, 40 + i * 18, ln, 15));
  text(buf, 40, 440, "ESC OR H TO GO BACK", 7);
}

function drawMenu() {
  drawPlay();
  drawPanel(buf, 180, 140, 280, 140, "MENU");
  text(buf, 210, 180, "ENTER  RESUME", 15);
  text(buf, 210, 200, "S      SOUND TOGGLE", 15);
  text(buf, 210, 220, "T      TITLE", 15);
  text(buf, 210, 240, "ESC    RESUME", 15);
}

function draw() {
  if (ui.screen === "title") drawTitle();
  else if (ui.screen === "setup") drawSetup();
  else if (ui.screen === "play") drawPlay();
  else if (ui.screen === "shop") drawShop();
  else if (ui.screen === "score") drawScore();
  else if (ui.screen === "help") drawHelp();
  else if (ui.screen === "menu") drawMenu();
  blit(buf);
  view.imageSmoothingEnabled = false;
  view.drawImage(buf.canvas, 0, 0, canvas.width, canvas.height);
}

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

function setupAdjust(dir) {
  const s = ui.setup;
  const c = ui.cursor;
  if (c === 0) s.rounds = clamp(s.rounds + dir, 1, 20);
  else if (c === 1) {
    const i = WALL_MODES.indexOf(s.walls);
    s.walls = WALL_MODES[(i + dir + WALL_MODES.length) % WALL_MODES.length];
  } else if (c === 2) {
    const i = TERRAIN_TYPES.indexOf(s.terrain);
    s.terrain = TERRAIN_TYPES[(i + dir + TERRAIN_TYPES.length) % TERRAIN_TYPES.length];
  } else if (c === 3) {
    const i = TIMER_OPTIONS.indexOf(s.timer);
    s.timer = TIMER_OPTIONS[(i + dir + TIMER_OPTIONS.length) % TIMER_OPTIONS.length];
  } else if (c === 5) {
    ensurePlayers(clamp(s.players.length + dir, 2, 8));
  } else if (c >= 6) {
    const p = s.players[c - 6];
    if (!p) return;
    const presets = CPU_PRESETS;
    const i = Math.max(0, presets.findIndex((x) => x.id === p.preset));
    const next = presets[(i + dir + presets.length) % presets.length];
    p.preset = next.id;
    p.intel = next.intel;
    p.skill = next.skill;
    p.aggression = next.aggression;
  }
  sfx("ui");
}

window.addEventListener("keydown", (e) => {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();
  keys.add(key);
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "tab"].includes(key) || e.key === " ") e.preventDefault();

  if (key === "f" && !e.meta) {
    if (window.tanksave) window.tanksave.fullscreen();
    else if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }
  if (e.meta && e.key.toLowerCase() === "q") {
    if (window.tanksave) window.tanksave.quit();
  }

  if (ui.screen === "title") {
    if (key === "enter") {
      ui.screen = "setup";
      ui.cursor = 0;
      sfx("ui");
    } else if (key === "h") {
      ui.helpFrom = "title";
      ui.screen = "help";
    } else if (key === "escape") {
      if (window.tanksave) window.tanksave.quit();
    }
    return;
  }
  if (ui.screen === "help") {
    if (key === "escape" || key === "h" || key === "enter") ui.screen = ui.helpFrom;
    return;
  }
  if (ui.screen === "setup") {
    if (ui.seedEdit) {
      if (key === "enter" || key === "escape") ui.seedEdit = false;
      else if (key === "backspace") ui.setup.seed = ui.setup.seed.slice(0, -1);
      else if (e.key.length === 1 && ui.setup.seed.length < 16) ui.setup.seed += e.key;
      return;
    }
    if (ui.nameEdit >= 0) {
      const p = ui.setup.players[ui.nameEdit];
      if (key === "enter" || key === "escape") ui.nameEdit = -1;
      else if (key === "backspace") p.name = p.name.slice(0, -1);
      else if (e.key.length === 1 && p.name.length < 12) p.name += e.key.toUpperCase();
      return;
    }
    if (key === "arrowup") ui.cursor = Math.max(0, ui.cursor - 1);
    else if (key === "arrowdown") ui.cursor = Math.min(5 + ui.setup.players.length, ui.cursor + 1);
    else if (key === "arrowleft") setupAdjust(-1);
    else if (key === "arrowright") setupAdjust(1);
    else if (key === "enter") {
      if (ui.cursor === 4) ui.seedEdit = true;
      else startMatch();
    } else if (key === "escape") ui.screen = "title";
    else if (ui.cursor >= 6) {
      const p = ui.setup.players[ui.cursor - 6];
      if (key === "t") p.type = p.type === "human" ? "cpu" : "human";
      if (key === "c") {
        const i = PLAYER_COLORS.indexOf(p.color);
        p.color = PLAYER_COLORS[(i + 1) % PLAYER_COLORS.length];
      }
      if (key === "n") ui.nameEdit = ui.cursor - 6;
      if (key >= "1" && key <= "5") {
        const preset = CPU_PRESETS[Number(key) - 1];
        p.preset = preset.id;
        p.intel = preset.intel;
        p.skill = preset.skill;
        p.aggression = preset.aggression;
      }
    }
    return;
  }
  if (ui.screen === "play") {
    handlePlayKey(key === " " ? " " : key, e.shiftKey);
    return;
  }
  if (ui.screen === "shop") {
    const m = ui.match;
    const rows = catalog();
    if (key === "arrowup") ui.shopCursor = Math.max(0, ui.shopCursor - 1);
    else if (key === "arrowdown") ui.shopCursor = Math.min(rows.length - 1, ui.shopCursor + 1);
    else if (key === "enter") {
      const id = m.shopQueue[m.shopIndex];
      const p = m.tanks.find((t) => t.id === id);
      if (p && buy(p, rows[ui.shopCursor].id)) sfx("buy");
      else sfx("error");
    } else if (key === "escape" || key === "tab") {
      humanShopDone(m);
      ui.shopCursor = 0;
      if (m.phase === "score") {
        ui.screen = "score";
        sfx("win");
      } else if (m.phase === "aim") ui.screen = "play";
      else if (m.phase === "shop") ui.screen = "shop";
    }
    return;
  }
  if (ui.screen === "score") {
    if (key === "enter" || key === "escape") ui.screen = "title";
    if (key === "h") {
      ui.helpFrom = "score";
      ui.screen = "help";
    }
    return;
  }
  if (ui.screen === "menu") {
    if (key === "enter" || key === "escape") ui.screen = "play";
    if (key === "t") ui.screen = "title";
    if (key === "s") setMuted(!window.__muted);
    return;
  }
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.key.toLowerCase());
});

canvas.addEventListener("mousedown", (e) => {
  if (ui.screen === "title") {
    ui.screen = "setup";
    return;
  }
  if (!humanCanAct()) return;
  const rectC = canvas.getBoundingClientRect();
  const x = ((e.clientX - rectC.left) / rectC.width) * 640;
  const y = ((e.clientY - rectC.top) / rectC.height) * 480;
  const tank = currentTank(ui.match);
  const dx = x - tank.x;
  const dy = tank.y - 6 - y;
  tank.angle = clamp((Math.atan2(dy, dx) * 180) / Math.PI, 0, 180);
});

canvas.addEventListener("mousemove", (e) => {
  if (!e.buttons || !humanCanAct()) return;
  const rectC = canvas.getBoundingClientRect();
  const x = ((e.clientX - rectC.left) / rectC.width) * 640;
  const y = ((e.clientY - rectC.top) / rectC.height) * 480;
  const tank = currentTank(ui.match);
  const dx = x - tank.x;
  const dy = tank.y - 6 - y;
  tank.angle = clamp((Math.atan2(dy, dx) * 180) / Math.PI, 0, 180);
  const d = Math.hypot(dx, dy);
  tank.power = clamp(d / 2.2, 0, 100);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (keys.has("arrowleft") || keys.has("arrowright") || keys.has("arrowup") || keys.has("arrowdown") || keys.has("a") || keys.has("d")) {
    if (humanCanAct() && ui.screen === "play") {
      const tank = currentTank(ui.match);
      const shift = keys.has("shift");
      if (keys.has("arrowleft")) tank.angle = clamp(tank.angle + (shift ? 0.4 : 1.2), 0, 180);
      if (keys.has("arrowright")) tank.angle = clamp(tank.angle - (shift ? 0.4 : 1.2), 0, 180);
      if (keys.has("arrowup")) tank.power = clamp(tank.power + (shift ? 0.4 : 1.2), 0, 100);
      if (keys.has("arrowdown")) tank.power = clamp(tank.power - (shift ? 0.4 : 1.2), 0, 100);
      if (keys.has("a")) tryMove(ui.match, tank, -1);
      if (keys.has("d")) tryMove(ui.match, tank, 1);
    }
  }
  tick(dt);
  draw();
  window.__twe = {
    screen: ui.screen,
    round: ui.match ? ui.match.round : 0,
    phase: ui.match ? ui.match.phase : null,
    matchOver: ui.match ? ui.match.matchOver : false,
  };
  requestAnimationFrame(frame);
}

async function boot() {
  const saved = await loadSave();
  if (saved && saved.setup) {
    ui.setup = { ...defaultSetup(), ...saved.setup };
    ensurePlayers(ui.setup.players.length);
  }
  const q = params();
  if (q.get("sim") === "1") {
    ui.sim = true;
    const rounds = Number(q.get("rounds") || 50);
    const seed = q.get("seed") || "1990";
    const result = playMatchHeadless({
      seed,
      rounds,
      walls: "random",
      terrain: "random",
      players: Array.from({ length: 8 }, (_, i) => ({
        name: `CPU${i + 1}`,
        type: "cpu",
        intel: 1 + (i % 5),
        skill: 1 + (i % 5),
        aggression: 1 + ((i + 2) % 5),
      })),
    });
    const lines = [
      `SIM seed=${seed} rounds=${rounds}`,
      `winner=${result.winner.name} wins=${result.winner.wins}`,
      `avgTurnMs=${result.avgTurnMs.toFixed(2)} turns=${result.turns}`,
      ...result.ranking.map((p) => `${p.name} wins=${p.wins} earn=${p.earnings}`),
    ];
    document.body.innerHTML = `<pre style="color:#0f0;background:#000;font:16px monospace;padding:16px">${lines.join("\n")}</pre>`;
    console.log(lines.join("\n"));
    return;
  }
  if (q.get("autoplay") === "1") {
    ui.autoplay = true;
    ui.setup.rounds = Number(q.get("rounds") || 10);
    ui.setup.seed = q.get("seed") || "1990";
    ensurePlayers(Number(q.get("players") || 8));
    ui.setup.players.forEach((p, i) => {
      p.type = i < 2 ? "human" : "cpu";
      p.name = i < 2 ? `HUMAN ${i + 1}` : `CPU ${i + 1}`;
    });
    startMatch();
  }
  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(frame);
}

boot();

void ITEMS;
void finishShop;
void stepFlight;
