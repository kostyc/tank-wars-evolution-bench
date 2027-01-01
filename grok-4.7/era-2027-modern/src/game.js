import { isMuted, setListener, setMuted, sfx } from "./audio/sfx.js";
import { pollGamepad } from "./input/gamepad.js";
import { createScene } from "./render/scene.js";
import { simToWorld, worldToSim } from "./render/coords.js";
import {
  CPU_PRESETS,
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
import { generateTerrain } from "./sim/terrain.js";
import { createRng, hashSeed } from "./sim/rng.js";
import * as THREE from "three";

const COLORBLIND = ["#E69F00", "#56B4E9", "#009E73", "#F0E442", "#0072B2", "#D55E00", "#CC79A7", "#F0F0F0"];

const canvas = document.getElementById("view");
const hud = document.getElementById("hud");
const overlay = document.getElementById("overlay");

const keys = new Set();
const ui = {
  screen: "title",
  setup: defaultSetup(),
  settings: {
    quality: "medium",
    uiScale: 1,
    colorblind: false,
    reducedMotion: false,
    muted: false,
  },
  cursor: 0,
  shopCursor: 0,
  legend: true,
  paused: false,
  helpFrom: "title",
  flash: 0,
  seedEdit: false,
  nameEdit: -1,
  match: null,
  autoplay: false,
  sim: false,
  cpuWait: 0,
  padPrev: null,
  replay: null,
  lastKillPath: null,
  flightPath: [],
  firstRoundLogged: false,
};

let gfx = null;
const preview = {
  terrain: generateTerrain(createRng(hashSeed("2027-preview")), "rolling"),
  tanks: [],
  projectiles: [],
  fires: [],
};

function palette() {
  return ui.settings.colorblind ? COLORBLIND : PLAYER_COLORS;
}

function params() {
  return new URLSearchParams(location.search);
}

async function loadSave() {
  try {
    if (window.tanksave) return await window.tanksave.load();
    const raw = localStorage.getItem("twe-2027");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function storeSave() {
  const data = { setup: ui.setup, settings: ui.settings };
  try {
    if (window.tanksave) await window.tanksave.store(data);
    else localStorage.setItem("twe-2027", JSON.stringify(data));
  } catch {
    /* local only */
  }
}

function applySettings() {
  document.documentElement.style.setProperty("--ui-scale", String(ui.settings.uiScale));
  document.body.classList.toggle("reduced-motion", ui.settings.reducedMotion);
  setMuted(ui.settings.muted);
  if (gfx) gfx.applyQuality(ui.settings.quality);
}

function ensurePlayers(n) {
  while (ui.setup.players.length < n) {
    const i = ui.setup.players.length;
    ui.setup.players.push({
      name: i === 0 ? "PLAYER 1" : `CPU ${i + 1}`,
      type: i === 0 ? "human" : "cpu",
      color: palette()[i],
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
  ui.replay = null;
  ui.lastKillPath = null;
  ui.flightPath = [];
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
  if (!m || m.phase !== "aim" || ui.paused || ui.screen !== "play" || ui.replay) return false;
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
    sfx("fire", gfx.worldOf(tank.x, tank.y, 0));
  } else if (key === "t") {
    beginFire(m, true);
    sfx("fire", gfx.worldOf(tank.x, tank.y, 0));
  } else if (key === "tab" || key === "e") {
    cycleWeapon(tank, 1);
  } else if (key === "q") {
    cycleWeapon(tank, -1);
  } else if (key === "a") {
    if (tryMove(m, tank, -1)) sfx("move", gfx.worldOf(tank.x, tank.y, 0));
  } else if (key === "d") {
    if (tryMove(m, tank, 1)) sfx("move", gfx.worldOf(tank.x, tank.y, 0));
  } else if (key === "s") {
    cycleShield(tank);
    sfx("shield", gfx.worldOf(tank.x, tank.y, 0));
  }
}

function spawnFx(events) {
  if (!gfx) return;
  for (const e of events || []) {
    if (e.type === "explode") {
      gfx.burst(e.x, e.y, e.radius || 14, e.flash ? "nuke" : "blast");
      sfx(e.flash ? "nuke" : "explode", gfx.worldOf(e.x, e.y, 0));
      if (e.flash && !ui.settings.reducedMotion) ui.flash = 1;
      gfx.setCamMode("impact", new THREE.Vector3().copy(gfx.worldOf(e.x, e.y, 0)));
    }
    if (e.type === "dirt") gfx.burst(e.x, e.y, e.radius || 16, "dirt");
    if (e.type === "napalm" || e.type === "fire") gfx.burst(e.x, e.y, 8, "fire");
    if (e.type === "kill") {
      ui.lastKillPath = ui.flightPath.slice();
    }
  }
}

function afterShot() {
  const m = ui.match;
  if (!m) return;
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
  if (!ui.autoplay && ui.lastKillPath && ui.lastKillPath.length && !ui.settings.reducedMotion) {
    ui.replay = { path: ui.lastKillPath.slice(), t: 0 };
    ui.lastKillPath = null;
  }
  gfx.setCamMode("overview");
  ui.cpuWait = ui.autoplay ? 0.02 : 0.35;
  if (!ui.firstRoundLogged && m.round >= 1 && (m.turn > 0 || m.phase === "shop" || m.phase === "score")) {
    ui.firstRoundLogged = true;
    window.__tweFirstRound = new Date().toISOString();
  }
}

function tick(dt) {
  if (ui.flash > 0) ui.flash -= dt;
  if (ui.replay) {
    ui.replay.t += dt;
    const path = ui.replay.path;
    const i = Math.min(path.length - 1, Math.floor(ui.replay.t * 40));
    const pt = path[i];
    if (pt) gfx.setCamMode("follow");
    if (ui.replay.t > path.length / 40 + 0.4) {
      ui.replay = null;
      gfx.setCamMode("overview");
    }
    return;
  }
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
          ui.flightPath = [];
          gfx.setCamMode("follow");
        }
        sfx("fire", gfx.worldOf(tank.x, tank.y, 0));
      }
    }
  }

  if (m.phase === "flight") {
    const steps = ui.autoplay ? 28 : 4;
    for (let i = 0; i < steps; i++) {
      if (m.projectiles[0]) ui.flightPath.push({ x: m.projectiles[0].x, y: m.projectiles[0].y });
      const done = stepVisibleFlight(m);
      if (m.lastEvents && m.lastEvents.length) spawnFx(m.lastEvents.splice(0, m.lastEvents.length));
      if (done) {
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

function el(html) {
  overlay.innerHTML = html;
}

function hudHtml() {
  const m = ui.match;
  if (!m || (ui.screen !== "play" && ui.screen !== "menu")) {
    hud.innerHTML = "";
    return;
  }
  const tank = currentTank(m);
  if (!tank) {
    hud.innerHTML = "";
    return;
  }
  const ammo = tank.weaponId === "shell" ? "INF" : String(tank.inventory[tank.weaponId] || 0);
  const wname = (WEAPONS.find((w) => w.id === tank.weaponId) || WEAPONS[0]).name;
  const windDir = m.wind >= 0 ? "EAST" : "WEST";
  hud.innerHTML = `
    <div class="hud-top">
      <div class="stat"><span>TURN</span><b style="color:${palette()[tank.id]}">${tank.name}</b></div>
      <div class="stat"><span>MONEY</span><b>$${tank.money}</b></div>
      <div class="stat"><span>HP</span><b>${tank.hp}</b></div>
      <div class="stat"><span>WEAPON</span><b>${wname} × ${ammo}</b></div>
      <div class="stat"><span>ANGLE</span><b>${tank.angle.toFixed(0)}°</b></div>
      <div class="stat"><span>POWER</span><b>${tank.power.toFixed(0)}</b></div>
      <div class="stat"><span>WIND</span><b>${windDir} ${Math.abs(m.wind).toFixed(1)}</b></div>
      <div class="stat"><span>ROUND</span><b>${m.round}/${m.setup.rounds}</b></div>
    </div>
    <div class="legend ${ui.legend ? "" : "collapsed"}">
      ←/→ angle · ↑/↓ power · Space fire · Tab/Q/E weapon<br/>
      A/D move · S shield · T tracer · P pause · H help · \` legend<br/>
      Gamepad: stick move/aim · A fire · X tracer · B shield
    </div>
    <div class="hud-bot">
      <div class="stat"><span>FUEL</span><b>${tank.fuel}</b></div>
      <div class="stat"><span>WALLS</span><b>${m.walls.toUpperCase()}</b></div>
      <div class="stat"><span>TERRAIN</span><b>${m.terrain.type.toUpperCase()}</b></div>
      <div class="stat"><span>SHIELD</span><b>${tank.activeShield || "NONE"}</b></div>
      ${m.setup.timer ? `<div class="stat"><span>TIME</span><b>${Math.max(0, m.turnClock).toFixed(0)}</b></div>` : ""}
    </div>
    ${ui.paused ? `<div class="replay-banner">PAUSED</div>` : ""}
    ${ui.replay ? `<div class="replay-banner">KILL SHOT REPLAY</div>` : ""}
    <div class="flash ${ui.flash > 0 ? "on" : ""}"></div>
  `;
}

function drawTitle() {
  el(`<div class="screen"><div class="panel">
    <h1>TANK WARS EVOLUTION</h1>
    <div class="sub">2027 · Modern battlefield · 2–8 players · offline</div>
    <div class="row">
      <button data-act="setup">New match</button>
      <button data-act="help">Help</button>
      <button data-act="settings">Settings</button>
    </div>
  </div></div>`);
}

function drawSetup() {
  const s = ui.setup;
  const pal = palette();
  el(`<div class="screen"><div class="panel">
    <h2>Match setup</h2>
    <div class="grid">
      <label>Rounds</label><input data-k="rounds" type="number" min="1" max="20" value="${s.rounds}"/>
      <label>Walls</label><select data-k="walls">${WALL_MODES.map((w) => `<option ${s.walls === w ? "selected" : ""}>${w}</option>`).join("")}</select>
      <label>Terrain</label><select data-k="terrain">${TERRAIN_TYPES.map((w) => `<option ${s.terrain === w ? "selected" : ""}>${w}</option>`).join("")}</select>
      <label>Timer</label><select data-k="timer">${TIMER_OPTIONS.map((w) => `<option value="${w}" ${s.timer === w ? "selected" : ""}>${w ? w + " sec" : "off"}</option>`).join("")}</select>
      <label>Seed</label><input data-k="seed" value="${s.seed}"/>
      <label>Players</label><input data-k="count" type="number" min="2" max="8" value="${s.players.length}"/>
    </div>
    <div class="players">
      ${s.players
        .map(
          (p, i) => `<div class="player">
            <span class="swatch" style="background:${pal[i]}"></span>
            <input data-pi="${i}" data-pk="name" value="${p.name}"/>
            <select data-pi="${i}" data-pk="type"><option ${p.type === "human" ? "selected" : ""}>human</option><option ${p.type === "cpu" ? "selected" : ""}>cpu</option></select>
            <select data-pi="${i}" data-pk="preset">${CPU_PRESETS.map((pr) => `<option value="${pr.id}" ${p.preset === pr.id ? "selected" : ""}>${pr.name} ${pr.intel}/${pr.skill}/${pr.aggression}</option>`).join("")}<option value="">CUSTOM ${p.intel}/${p.skill}/${p.aggression}</option></select>
            <span>I${p.intel} S${p.skill} A${p.aggression}</span>
          </div>`,
        )
        .join("")}
    </div>
    <p class="sub">Each CPU has Intelligence, Skill, and Aggression from 1 to 5. Same seed rebuilds terrain, wind, and CPU decisions.</p>
    <div class="row">
      <button data-act="start">Start match</button>
      <button data-act="title">Back</button>
    </div>
  </div></div>`);
}

function drawShop() {
  const m = ui.match;
  const id = m.shopQueue[m.shopIndex];
  const p = m.tanks.find((t) => t.id === id);
  const rows = catalog();
  if (!p) {
    el(`<div class="screen"><div class="panel"><h2>Closing shop</h2></div></div>`);
    return;
  }
  el(`<div class="screen"><div class="panel">
    <h2>Field supply</h2>
    <div class="sub">${p.name} · $${p.money} · winner shops first · Enter buy · Esc done</div>
    <div class="shop-list">
      ${rows
        .map((row, i) => {
          const have = row.category === "weapon" ? p.inventory[row.id] || 0 : row.id === "fuel" ? p.fuel : p.gear[row.id] || 0;
          return `<div class="card ${i === ui.shopCursor ? "active" : ""}" data-shop="${i}"><b>${row.name}</b><div>$${row.price}</div><div class="sub">Have ${have}</div></div>`;
        })
        .join("")}
    </div>
    <div class="row"><button data-act="shopdone">Leave shop</button></div>
  </div></div>`);
}

function drawScore() {
  const ranked = rankPlayers(ui.match.tanks);
  el(`<div class="screen"><div class="panel">
    <h2>Match scoreboard</h2>
    ${ranked.map((p, i) => `<div class="row">${i + 1}. ${p.name} · wins ${p.wins} · earned $${p.earnings} · kills ${p.kills}</div>`).join("")}
    <h2>Winner: ${ranked[0].name}</h2>
    <button data-act="title">Title</button>
  </div></div>`);
}

function drawHelp() {
  el(`<div class="screen"><div class="panel">
    <h2>Help</h2>
    <div class="help-cols">
      <div>Left / Right — barrel angle (Shift fine)</div>
      <div>Up / Down — power (Shift fine)</div>
      <div>Space — fire</div>
      <div>Tab or Q / E — switch weapon</div>
      <div>A / D — move (burns fuel)</div>
      <div>S — raise / cycle shield</div>
      <div>T — tracer preview shot</div>
      <div>P — pause</div>
      <div>Esc — menu</div>
      <div>Enter — confirm</div>
      <div>F or Cmd+Ctrl+F — full screen</div>
      <div>Cmd+Q — quit</div>
      <div>H — this help</div>
      <div>Mouse — optional click and drag aim</div>
      <div>Gamepad — left stick move, right stick aim, A fire, X tracer, B shield, Y/RB weapon, Start pause</div>
      <div>Shield rule: raising a shield is free and does not end the turn.</div>
      <div>Repair kits apply at the start of your turn.</div>
    </div>
    <button data-act="helpback">Back</button>
  </div></div>`);
}

function drawMenu() {
  el(`<div class="screen"><div class="panel">
    <h2>Menu</h2>
    <div class="row">
      <button data-act="resume">Resume</button>
      <button data-act="mute">Sound ${ui.settings.muted ? "off" : "on"}</button>
      <button data-act="settings">Settings</button>
      <button data-act="title">Title</button>
    </div>
  </div></div>`);
}

function drawSettings() {
  const s = ui.settings;
  el(`<div class="screen"><div class="panel">
    <h2>Settings</h2>
    <div class="grid">
      <label>Graphics</label>
      <select data-sk="quality">
        <option ${s.quality === "low" ? "selected" : ""}>low</option>
        <option ${s.quality === "medium" ? "selected" : ""}>medium</option>
        <option ${s.quality === "high" ? "selected" : ""}>high</option>
      </select>
      <label>UI scale</label>
      <input data-sk="uiScale" type="range" min="0.8" max="1.6" step="0.1" value="${s.uiScale}"/>
      <label>Colorblind-safe colors</label>
      <input data-sk="colorblind" type="checkbox" ${s.colorblind ? "checked" : ""}/>
      <label>Reduced motion</label>
      <input data-sk="reducedMotion" type="checkbox" ${s.reducedMotion ? "checked" : ""}/>
    </div>
    <p class="sub">Default quality is Medium, tuned to hold 60 fps with 8 players on a MacBook Air M4.</p>
    <button data-act="settingsback">Back</button>
  </div></div>`);
}

function drawUi() {
  hudHtml();
  if (ui.screen === "play") {
    overlay.innerHTML = ui.replay || ui.paused ? overlay.innerHTML : "";
    if (!ui.paused && !ui.replay) overlay.innerHTML = "";
    return;
  }
  if (ui.screen === "title") drawTitle();
  else if (ui.screen === "setup") drawSetup();
  else if (ui.screen === "shop") drawShop();
  else if (ui.screen === "score") drawScore();
  else if (ui.screen === "help") drawHelp();
  else if (ui.screen === "menu") drawMenu();
  else if (ui.screen === "settings") drawSettings();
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
  }
  sfx("ui");
}

function bindOverlay() {
  overlay.onclick = (e) => {
    const btn = e.target.closest("[data-act]");
    if (btn) {
      const act = btn.getAttribute("data-act");
      if (act === "setup") ui.screen = "setup";
      if (act === "help") {
        ui.helpFrom = ui.screen;
        ui.screen = "help";
      }
      if (act === "settings") {
        ui.helpFrom = ui.screen;
        ui.screen = "settings";
      }
      if (act === "title") ui.screen = "title";
      if (act === "start") startMatch();
      if (act === "resume") ui.screen = "play";
      if (act === "mute") {
        ui.settings.muted = !ui.settings.muted;
        applySettings();
      }
      if (act === "shopdone") {
        humanShopDone(ui.match);
        if (ui.match.phase === "score") ui.screen = "score";
        else if (ui.match.phase === "aim") ui.screen = "play";
      }
      if (act === "helpback" || act === "settingsback") ui.screen = ui.helpFrom || "title";
      storeSave();
    }
    const card = e.target.closest("[data-shop]");
    if (card && ui.screen === "shop") {
      ui.shopCursor = Number(card.getAttribute("data-shop"));
      const rows = catalog();
      const id = ui.match.shopQueue[ui.match.shopIndex];
      const p = ui.match.tanks.find((t) => t.id === id);
      if (p && buy(p, rows[ui.shopCursor].id)) sfx("buy");
      else sfx("error");
    }
  };
  overlay.onchange = (e) => {
    const t = e.target;
    if (t.dataset.k) {
      const k = t.dataset.k;
      if (k === "rounds") ui.setup.rounds = clamp(Number(t.value), 1, 20);
      if (k === "walls") ui.setup.walls = t.value;
      if (k === "terrain") ui.setup.terrain = t.value;
      if (k === "timer") ui.setup.timer = Number(t.value);
      if (k === "seed") ui.setup.seed = t.value;
      if (k === "count") ensurePlayers(clamp(Number(t.value), 2, 8));
    }
    if (t.dataset.pi != null) {
      const p = ui.setup.players[Number(t.dataset.pi)];
      if (t.dataset.pk === "name") p.name = t.value.slice(0, 16);
      if (t.dataset.pk === "type") p.type = t.value;
      if (t.dataset.pk === "preset" && t.value) {
        const preset = CPU_PRESETS.find((x) => x.id === t.value);
        if (preset) {
          p.preset = preset.id;
          p.intel = preset.intel;
          p.skill = preset.skill;
          p.aggression = preset.aggression;
        }
      }
    }
    if (t.dataset.sk) {
      const k = t.dataset.sk;
      if (k === "quality") ui.settings.quality = t.value;
      if (k === "uiScale") ui.settings.uiScale = Number(t.value);
      if (k === "colorblind") ui.settings.colorblind = t.checked;
      if (k === "reducedMotion") ui.settings.reducedMotion = t.checked;
      applySettings();
      storeSave();
    }
  };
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
    if (key === "enter") ui.screen = "setup";
    else if (key === "h") {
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
  if (ui.screen === "settings") {
    if (key === "escape" || key === "enter") ui.screen = ui.helpFrom || "title";
    return;
  }
  if (ui.screen === "setup") {
    if (key === "enter") startMatch();
    else if (key === "escape") ui.screen = "title";
    else if (key === "arrowup") ui.cursor = Math.max(0, ui.cursor - 1);
    else if (key === "arrowdown") ui.cursor = Math.min(5 + ui.setup.players.length, ui.cursor + 1);
    else if (key === "arrowleft") setupAdjust(-1);
    else if (key === "arrowright") setupAdjust(1);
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
    if (key === "s") {
      ui.settings.muted = !ui.settings.muted;
      applySettings();
    }
  }
});

window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

function aimFromPointer(e) {
  if (!humanCanAct()) return;
  const rectC = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rectC.left) / rectC.width) * 2 - 1, -((e.clientY - rectC.top) / rectC.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, gfx.camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(plane, hit)) return;
  const sim = worldToSim(hit.x, hit.y);
  const tank = currentTank(ui.match);
  const dx = sim.x - tank.x;
  const dy = tank.y - 6 - sim.y;
  tank.angle = clamp((Math.atan2(dy, dx) * 180) / Math.PI, 0, 180);
  if (e.buttons) tank.power = clamp(Math.hypot(dx, dy) / 2.2, 0, 100);
}

canvas.addEventListener("mousedown", (e) => {
  if (ui.screen === "title") {
    ui.screen = "setup";
    return;
  }
  aimFromPointer(e);
});
canvas.addEventListener("mousemove", (e) => {
  if (e.buttons) aimFromPointer(e);
});

function applyGamepad(dt) {
  const { now, edges } = pollGamepad(ui.padPrev);
  ui.padPrev = now;
  if (!now.connected) return;
  if (ui.screen === "title" && edges.confirm) ui.screen = "setup";
  if (ui.screen === "setup" && edges.confirm) startMatch();
  if (ui.screen === "help" && (edges.back || edges.confirm)) ui.screen = ui.helpFrom;
  if (ui.screen === "shop") {
    if (edges.menuY) ui.shopCursor = clamp(ui.shopCursor + edges.menuY, 0, catalog().length - 1);
    if (edges.confirm) {
      const rows = catalog();
      const id = ui.match.shopQueue[ui.match.shopIndex];
      const p = ui.match.tanks.find((t) => t.id === id);
      if (p && buy(p, rows[ui.shopCursor].id)) sfx("buy");
    }
    if (edges.back) {
      humanShopDone(ui.match);
      ui.screen = ui.match.phase === "score" ? "score" : "play";
    }
  }
  if (ui.screen === "play") {
    if (edges.help) {
      ui.helpFrom = "play";
      ui.screen = "help";
    }
    if (edges.pause) ui.paused = !ui.paused;
    if (edges.back && !humanCanAct()) ui.screen = "menu";
    if (humanCanAct()) {
      const tank = currentTank(ui.match);
      if (now.angle) tank.angle = clamp(tank.angle + now.angle * 40 * dt, 0, 180);
      if (now.power) tank.power = clamp(tank.power + now.power * 40 * dt, 0, 100);
      if (now.move < 0) tryMove(ui.match, tank, -1);
      if (now.move > 0) tryMove(ui.match, tank, 1);
      if (edges.fire) {
        beginFire(ui.match, false);
        sfx("fire");
      }
      if (edges.tracer) beginFire(ui.match, true);
      if (edges.shield) cycleShield(tank);
      if (edges.weaponNext) cycleWeapon(tank, 1);
      if (edges.weaponPrev) cycleWeapon(tank, -1);
    }
  }
}

let last = performance.now();
let uiStamp = "";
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
  applyGamepad(dt);
  tick(dt);
  if (gfx) {
    const cam = gfx.camera;
    setListener(cam.position.x, cam.position.y, cam.position.z, 0, 0, -1);
    let replayState = ui.match || preview;
    if (ui.replay) {
      const i = Math.min(ui.replay.path.length - 1, Math.floor(ui.replay.t * 40));
      const pt = ui.replay.path[i];
      replayState = {
        ...ui.match,
        projectiles: pt ? [{ x: pt.x, y: pt.y, weaponId: "shell", tracer: false }] : [],
      };
      gfx.setCamMode("follow");
    }
    gfx.render(dt, { state: replayState, palette: palette(), reduced: ui.settings.reducedMotion });
  }
  const tank = ui.match ? currentTank(ui.match) : null;
  const stamp = `${ui.screen}|${ui.paused}|${ui.legend}|${ui.shopCursor}|${ui.cursor}|${ui.match ? ui.match.phase + ui.match.round + (tank?.angle || 0) + (tank?.power || 0) + (tank?.hp || 0) + (tank?.weaponId || "") + (tank?.money || 0) : 0}|${ui.replay ? 1 : 0}|${ui.settings.quality}|${ui.settings.uiScale}|${ui.settings.colorblind}|${ui.setup.players.length}|${ui.setup.seed}`;
  if (stamp !== uiStamp) {
    uiStamp = stamp;
    drawUi();
  } else if (ui.screen === "play") hudHtml();
  window.__twe = {
    screen: ui.screen,
    round: ui.match ? ui.match.round : 0,
    phase: ui.match ? ui.match.phase : null,
    matchOver: ui.match ? ui.match.matchOver : false,
    turn: ui.match ? ui.match.turn : 0,
  };
  requestAnimationFrame(frame);
}

async function boot() {
  const saved = await loadSave();
  if (saved && saved.setup) {
    ui.setup = { ...defaultSetup(), ...saved.setup };
    ensurePlayers(ui.setup.players.length);
  }
  if (saved && saved.settings) ui.settings = { ...ui.settings, ...saved.settings };
  applySettings();
  gfx = createScene(canvas, ui.settings);
  window.addEventListener("resize", () => gfx.resize());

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
    document.body.innerHTML = `<pre style="color:#9f9;background:#000;font:16px monospace;padding:16px">${lines.join("\n")}</pre>`;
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
  bindOverlay();
  requestAnimationFrame(frame);
}

boot();
void isMuted;
void simToWorld;
