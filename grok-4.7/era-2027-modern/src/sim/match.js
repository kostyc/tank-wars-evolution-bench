import {
  CPU_PRESETS,
  MAX_TURNS_PER_ROUND,
  PLAYER_COLORS,
  TANK_HP,
  WORLD_W,
  clamp,
} from "./constants.js";
import { cpuShop, cpuTakeTurn, recordMiss, tryMove } from "./cpu.js";
import { cycleShield, raiseShield } from "./damage.js";
import { applyInterest, applyRoundWin, rankPlayers } from "./money.js";
import { muzzlePosition } from "./physics.js";
import { createRng, hashSeed } from "./rng.js";
import { fireWeapon, resolveShotInstant, dropAllTanks, living, stepFlight } from "./resolve.js";
import { emptyGear, emptyInventory, shopOrder, startingFuel } from "./shop.js";
import { generateTerrain, isWater, surfaceY } from "./terrain.js";

export function defaultSetup() {
  return {
    seed: "1990",
    rounds: 10,
    walls: "open",
    terrain: "rolling",
    timer: 0,
    players: [
      { name: "PLAYER 1", type: "human", color: PLAYER_COLORS[0], intel: 3, skill: 3, aggression: 3 },
      { name: "CPU ACE", type: "cpu", color: PLAYER_COLORS[1], intel: 5, skill: 5, aggression: 5, preset: "ace" },
    ],
  };
}

export function makePlayer(spec, id) {
  return {
    id,
    name: spec.name || `P${id + 1}`,
    type: spec.type === "cpu" ? "cpu" : "human",
    color: spec.color || PLAYER_COLORS[id % PLAYER_COLORS.length],
    intel: clamp(spec.intel ?? 3, 1, 5),
    skill: clamp(spec.skill ?? 3, 1, 5),
    aggression: clamp(spec.aggression ?? 3, 1, 5),
    preset: spec.preset || null,
    x: 0,
    y: 0,
    angle: id % 2 === 0 ? 45 : 135,
    power: 55,
    hp: TANK_HP,
    alive: true,
    money: 0,
    earnings: 0,
    wins: 0,
    kills: 0,
    fuel: startingFuel(),
    inventory: emptyInventory(),
    gear: emptyGear(),
    weaponId: "shell",
    activeShield: null,
    shieldHp: 0,
    lastHitBy: null,
    lastShot: null,
    deathBlastDone: false,
    team: spec.team ?? null,
  };
}

function resolveWalls(setup, rng) {
  if (setup.walls === "random") return rng.pick(["open", "wrap", "bounce", "concrete"]);
  return setup.walls || "open";
}

function placeTanks(state) {
  const n = state.tanks.length;
  const margin = 28;
  const span = WORLD_W - margin * 2;
  for (let i = 0; i < n; i++) {
    const tank = state.tanks[i];
    let x = margin + (span * (i + 0.5)) / n;
    let tries = 0;
    while (tries++ < 40) {
      const y = surfaceY(state.terrain, x);
      const wet = state.terrain.waterline != null && (y >= state.terrain.waterline - 2 || isWater(state.terrain, x, y));
      if (!wet) break;
      x = clamp(x + (tries % 2 === 0 ? 8 : -8), margin, WORLD_W - margin);
    }
    tank.x = x;
    tank.y = surfaceY(state.terrain, x);
    tank.hp = TANK_HP;
    tank.alive = true;
    tank.deathBlastDone = false;
    tank.activeShield = null;
    tank.shieldHp = 0;
    tank.angle = tank.x < WORLD_W / 2 ? 50 : 130;
    tank.power = 55;
    tank.fuel = Math.max(tank.fuel, startingFuel());
  }
}

export function createMatch(setup) {
  const seed = setup.seed ?? "1990";
  const master = createRng(hashSeed(String(seed)));
  const players = (setup.players || defaultSetup().players).slice(0, 8).map((p, i) => makePlayer(p, i));
  if (players.length < 2) {
    players.push(makePlayer({ name: "CPU", type: "cpu", intel: 3, skill: 3, aggression: 3 }, 1));
  }
  const state = {
    setup: {
      seed: String(seed),
      rounds: clamp(setup.rounds ?? 10, 1, 20),
      walls: setup.walls || "open",
      terrain: setup.terrain || "rolling",
      timer: setup.timer ?? 0,
    },
    master,
    rng: master,
    tanks: players,
    terrain: null,
    wind: 0,
    walls: "open",
    round: 0,
    turn: 0,
    current: 0,
    phase: "setup",
    projectiles: [],
    fires: [],
    winnerId: null,
    matchOver: false,
    log: [],
    shopQueue: [],
    shopIndex: 0,
    lastEvents: [],
    turnClock: 0,
  };
  return state;
}

export function startRound(state) {
  state.round += 1;
  const roundRng = createRng(hashSeed(`${state.setup.seed}:round:${state.round}`));
  state.rng = roundRng;
  state.terrain = generateTerrain(roundRng, state.setup.terrain);
  state.walls = resolveWalls(state.setup, roundRng);
  state.wind = roundRng.float(-4.5, 4.5);
  state.projectiles = [];
  state.fires = [];
  state.turn = 0;
  state.winnerId = null;
  placeTanks(state);
  const events = [];
  dropAllTanks(state, events);
  const first = state.tanks.findIndex((t) => t.alive);
  state.current = first < 0 ? 0 : first;
  beginTurn(state);
  state.phase = "aim";
  state.log.push(`ROUND ${state.round} WIND ${state.wind.toFixed(1)} WALLS ${state.walls.toUpperCase()}`);
  return state;
}

export function beginTurn(state) {
  const tank = state.tanks[state.current];
  if (!tank || !tank.alive) {
    advanceTurn(state);
    return;
  }
  if (tank.gear.repair > 0 && tank.hp < 100) {
    tank.hp = Math.min(100, tank.hp + 30);
    tank.gear.repair -= 1;
    state.lastEvents = [{ type: "repair", tankId: tank.id }];
  }
  state.turnClock = state.setup.timer || 0;
  state.phase = "aim";
}

export function currentTank(state) {
  return state.tanks[state.current];
}

export function driftWind(state) {
  const drift = state.rng.float(-0.45, 0.45);
  state.wind = clamp(state.wind + drift, -6, 6);
}

export function advanceTurn(state) {
  if (living(state).length <= 1) {
    endRound(state);
    return;
  }
  if (state.turn >= MAX_TURNS_PER_ROUND) {
    endRound(state);
    return;
  }
  let i = state.current;
  for (let n = 0; n < state.tanks.length; n++) {
    i = (i + 1) % state.tanks.length;
    if (state.tanks[i].alive) {
      state.current = i;
      state.turn += 1;
      driftWind(state);
      beginTurn(state);
      return;
    }
  }
  endRound(state);
}

export function endRound(state) {
  const alive = living(state);
  let winner = null;
  if (alive.length === 1) winner = alive[0];
  else winner = [...state.tanks].sort((a, b) => b.hp - a.hp || b.wins - a.wins)[0];
  if (winner) {
    applyRoundWin(winner);
    state.winnerId = winner.id;
    state.log.push(`ROUND ${state.round} WINNER ${winner.name}`);
  }
  for (const p of state.tanks) applyInterest(p);
  state.phase = "shop";
  state.shopQueue = shopOrder(state.tanks, state.winnerId).map((p) => p.id);
  state.shopIndex = 0;
  autoShopCpus(state);
}

export function autoShopCpus(state) {
  while (state.phase === "shop" && state.shopIndex < state.shopQueue.length) {
    const id = state.shopQueue[state.shopIndex];
    const p = state.tanks.find((t) => t.id === id);
    if (p && p.type === "cpu") {
      cpuShop(p, state.rng);
      state.shopIndex += 1;
    } else {
      break;
    }
  }
  if (state.shopIndex >= state.shopQueue.length) finishShop(state);
}

export function finishShop(state) {
  if (state.round >= state.setup.rounds) {
    state.matchOver = true;
    state.phase = "score";
    state.log.push("MATCH OVER");
    return;
  }
  startRound(state);
}

export function humanShopDone(state) {
  state.shopIndex += 1;
  autoShopCpus(state);
}

export function fireCurrent(state, tracer = false) {
  const tank = currentTank(state);
  if (!tank || !tank.alive || state.phase !== "aim") return { ok: false, events: [] };
  const result = resolveShotInstant(state, tank, { tracer, weaponId: tracer ? "shell" : tank.weaponId });
  const impact = result.events.find((e) => e.type === "explode" || e.type === "dirt" || e.type === "tracerhit" || e.type === "napalm");
  if (impact && tank.lastShotTarget != null) recordMiss(tank, tank.lastShotTarget, impact.x);
  state.lastEvents = result.events;
  if (!tracer) {
    if (living(state).length <= 1) endRound(state);
    else advanceTurn(state);
  } else {
    state.phase = "aim";
  }
  return result;
}

export function beginFire(state, tracer = false) {
  const tank = currentTank(state);
  if (!tank || !tank.alive || state.phase !== "aim") return false;
  state.pendingTracer = tracer;
  state.lastEvents = [];
  return fireWeapon(state, tank, { tracer, weaponId: tracer ? "shell" : tank.weaponId });
}

export function stepVisibleFlight(state) {
  const events = [];
  const done = stepFlight(state, events);
  state.lastEvents = (state.lastEvents || []).concat(events);
  if (!done) return false;
  const tank = currentTank(state);
  const impact = state.lastEvents.find((e) => e.type === "explode" || e.type === "dirt" || e.type === "tracerhit" || e.type === "napalm");
  if (impact && tank && tank.lastShotTarget != null) recordMiss(tank, tank.lastShotTarget, impact.x);
  if (state.pendingTracer) {
    state.phase = "aim";
    state.pendingTracer = false;
    return true;
  }
  if (living(state).length <= 1) endRound(state);
  else advanceTurn(state);
  return true;
}

export function runCpuTurn(state) {
  const tank = currentTank(state);
  if (!tank || tank.type !== "cpu" || state.phase !== "aim") return null;
  const plan = cpuTakeTurn(state, tank, state.rng);
  tank.lastShotTarget = plan.targetId;
  return fireCurrent(state, false);
}

export function runAutoHumanTurn(state) {
  const tank = currentTank(state);
  if (!tank || state.phase !== "aim") return null;
  const fake = { ...tank, type: "cpu", intel: Math.max(3, tank.intel), skill: Math.max(3, tank.skill) };
  const plan = cpuTakeTurn(state, fake, state.rng);
  tank.angle = fake.angle;
  tank.power = fake.power;
  tank.weaponId = fake.weaponId;
  tank.x = fake.x;
  tank.y = fake.y;
  tank.fuel = fake.fuel;
  tank.activeShield = fake.activeShield;
  tank.shieldHp = fake.shieldHp;
  tank.lastShotTarget = plan.targetId;
  return fireCurrent(state, false);
}

export function playMatchHeadless(setup, opts = {}) {
  const state = createMatch(setup);
  const autoHuman = opts.autoHuman !== false;
  startRound(state);
  let turns = 0;
  const t0 = nowMs();
  const maxTurns = (setup.rounds || 10) * MAX_TURNS_PER_ROUND + 50;
  while (!state.matchOver && turns < maxTurns) {
    if (state.phase === "shop") {
      autoShopCpus(state);
      if (state.phase === "shop") {
        const id = state.shopQueue[state.shopIndex];
        const p = state.tanks.find((t) => t.id === id);
        if (p) cpuShop(p, state.rng);
        humanShopDone(state);
      }
      continue;
    }
    if (state.phase === "score") break;
    if (state.phase !== "aim") {
      advanceTurn(state);
      continue;
    }
    const tank = currentTank(state);
    if (!tank || !tank.alive) {
      advanceTurn(state);
      continue;
    }
    if (tank.type === "cpu") runCpuTurn(state);
    else if (autoHuman) runAutoHumanTurn(state);
    else break;
    turns += 1;
  }
  const elapsed = nowMs() - t0;
  return {
    state,
    turns,
    elapsedMs: elapsed,
    avgTurnMs: turns ? elapsed / turns : 0,
    ranking: rankPlayers(state.tanks),
    winner: rankPlayers(state.tanks)[0],
  };
}

function nowMs() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function applyPreset(player, presetId) {
  const preset = CPU_PRESETS.find((p) => p.id === presetId);
  if (!preset) return;
  player.intel = preset.intel;
  player.skill = preset.skill;
  player.aggression = preset.aggression;
  player.preset = preset.id;
}

export { tryMove, cycleShield, raiseShield, muzzlePosition, rankPlayers };
