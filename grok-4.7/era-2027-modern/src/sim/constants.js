export const WORLD_W = 640;
export const WORLD_H = 400;
export const VIEW_W = 640;
export const VIEW_H = 480;

export const GRAVITY = 140;
export const WIND_ACCEL = 18;
export const POWER_TO_SPEED = 3.15;
export const TICK = 1 / 120;
export const MAX_FLIGHT_SEC = 12;

export const TANK_W = 14;
export const TANK_H = 8;
export const TANK_HP = 100;
export const START_FUEL = 40;
export const FUEL_PER_CAN = 50;
export const MOVE_STEP = 2;
export const FALL_SAFE_PX = 8;
export const FALL_DMG_PER_PX = 1.35;

export const MAX_TURNS_PER_ROUND = 240;
export const NAPALM_TICKS = 90;
export const SETTLE_GUARD = 80;

export const WALL_MODES = ["open", "wrap", "bounce", "concrete", "random"];
export const TERRAIN_TYPES = ["rolling", "mountains", "canyons", "islands", "random"];
export const TIMER_OPTIONS = [0, 15, 30, 60];

export const CPU_PRESETS = [
  { id: "green", name: "GREEN CREW", intel: 1, skill: 1, aggression: 1 },
  { id: "spotter", name: "SPOTTER", intel: 2, skill: 2, aggression: 3 },
  { id: "regular", name: "REGULAR", intel: 3, skill: 3, aggression: 3 },
  { id: "veteran", name: "VETERAN", intel: 4, skill: 4, aggression: 4 },
  { id: "ace", name: "ACE GUNNER", intel: 5, skill: 5, aggression: 5 },
];

export const PLAYER_COLORS = [
  "#e84848",
  "#48a0e8",
  "#48c848",
  "#e8d048",
  "#e88848",
  "#c848e8",
  "#48e8d0",
  "#e8e8e8",
];

export const WEAPONS = [
  { id: "shell", name: "SHELL", slot: 1, price: 0, pack: Infinity, radius: 14, damage: 38, unlimited: true },
  { id: "heavy", name: "HEAVY SHELL", slot: 2, price: 800, pack: 3, radius: 22, damage: 54 },
  { id: "mininuke", name: "MINI NUKE", slot: 3, price: 2200, pack: 1, radius: 36, damage: 74 },
  { id: "nuke", name: "NUKE", slot: 4, price: 5500, pack: 1, radius: 56, damage: 98, flash: true },
  { id: "splitter", name: "SPLITTER", slot: 5, price: 2800, pack: 1, radius: 14, damage: 36 },
  { id: "cluster", name: "CLUSTER BOMB", slot: 6, price: 2400, pack: 1, radius: 12, damage: 30 },
  { id: "roller", name: "ROLLER", slot: 7, price: 1600, pack: 2, radius: 16, damage: 44 },
  { id: "bouncer", name: "BOUNCER", slot: 8, price: 1800, pack: 2, radius: 14, damage: 32 },
  { id: "digger", name: "DIGGER", slot: 9, price: 1500, pack: 2, radius: 18, damage: 42 },
  { id: "dirt", name: "DIRT BOMB", slot: 10, price: 600, pack: 3, radius: 22, damage: 0 },
  { id: "napalm", name: "NAPALM", slot: 11, price: 2000, pack: 1, radius: 10, damage: 12 },
  { id: "railgun", name: "RAILGUN", slot: 12, price: 3200, pack: 1, radius: 5, damage: 62, range: 190 },
  { id: "homing", name: "HOMING MISSILE", slot: 13, price: 3000, pack: 1, radius: 18, damage: 50 },
  { id: "quake", name: "EARTHQUAKE", slot: 14, price: 2600, pack: 1, radius: 44, damage: 18 },
];

export const ITEMS = [
  { id: "shield_light", name: "LIGHT SHIELD", price: 700, pack: 1, kind: "shield", soak: 25 },
  { id: "shield_medium", name: "MEDIUM SHIELD", price: 1400, pack: 1, kind: "shield", soak: 50 },
  { id: "shield_heavy", name: "HEAVY SHIELD", price: 2600, pack: 1, kind: "shield", soak: 100 },
  { id: "deflector", name: "DEFLECTOR", price: 3000, pack: 1, kind: "shield", soak: 0 },
  { id: "parachute", name: "PARACHUTE", price: 500, pack: 2, kind: "util" },
  { id: "fuel", name: "FUEL CAN", price: 400, pack: 1, kind: "util" },
  { id: "repair", name: "REPAIR KIT", price: 900, pack: 1, kind: "util" },
  { id: "tracer", name: "TRACER", price: 200, pack: 3, kind: "util" },
  { id: "autodefense", name: "AUTO-DEFENSE", price: 1800, pack: 1, kind: "util" },
];

export const MONEY = {
  perDamage: 12,
  killBonus: 600,
  roundWin: 2500,
  interestRate: 0.05,
  selfDamagePerHp: 18,
  allyDamagePerHp: 18,
};

export const START_LOADOUT = {
  heavy: 2,
  fuelCans: 0,
};

export function weaponById(id) {
  return WEAPONS.find((w) => w.id === id);
}

export function itemById(id) {
  return ITEMS.find((i) => i.id === id);
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.hypot(dx, dy);
}
