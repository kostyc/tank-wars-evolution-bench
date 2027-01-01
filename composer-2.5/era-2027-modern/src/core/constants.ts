export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 480;
export const GROUND_BASE = 420;
export const GRAVITY = 0.12;
export const WIND_MAX = 8;
export const TANK_HP = 100;
export const TANK_WIDTH = 16;
export const TANK_HEIGHT = 10;
export const BARREL_LEN = 12;
export const MAX_POWER = 100;
export const MIN_ANGLE = 0;
export const MAX_ANGLE = 180;
export const FUEL_PER_MOVE = 1;
export const MOVE_PIXELS = 3;
export const PARACHUTE_FALL_LIMIT = 999;
export const RAILGUN_RANGE = 220;

export type WallMode = "open" | "wrap" | "bounce" | "concrete" | "random";
export type TerrainType =
  | "rolling"
  | "mountains"
  | "canyons"
  | "islands"
  | "random";

export type TurnTimer = 0 | 15 | 30 | 60;

export const WEAPON_NAMES = [
  "Shell",
  "Heavy Shell",
  "Mini Nuke",
  "Nuke",
  "Splitter",
  "Cluster Bomb",
  "Roller",
  "Bouncer",
  "Digger",
  "Dirt Bomb",
  "Napalm",
  "Railgun",
  "Homing Missile",
  "Earthquake",
] as const;

export type WeaponId = (typeof WEAPON_NAMES)[number];

export const WEAPON_INDEX: Record<WeaponId, number> = {
  Shell: 0,
  "Heavy Shell": 1,
  "Mini Nuke": 2,
  Nuke: 3,
  Splitter: 4,
  "Cluster Bomb": 5,
  Roller: 6,
  Bouncer: 7,
  Digger: 8,
  "Dirt Bomb": 9,
  Napalm: 10,
  Railgun: 11,
  "Homing Missile": 12,
  Earthquake: 13,
};

export interface BlastSpec {
  radius: number;
  damage: number;
  dig: number;
}

export const BLAST: Record<string, BlastSpec> = {
  shell: { radius: 14, damage: 26, dig: 8 },
  heavy: { radius: 20, damage: 38, dig: 12 },
  mini: { radius: 30, damage: 52, dig: 18 },
  nuke: { radius: 58, damage: 95, dig: 35 },
  cluster: { radius: 12, damage: 20, dig: 6 },
  roller: { radius: 18, damage: 42, dig: 10 },
  bouncer: { radius: 16, damage: 30, dig: 8 },
  digger: { radius: 14, damage: 28, dig: 25 },
  bomblet: { radius: 10, damage: 16, dig: 5 },
  mirv: { radius: 12, damage: 22, dig: 7 },
  earthquake: { radius: 80, damage: 12, dig: 4 },
  tankDeath: { radius: 22, damage: 22, dig: 6 },
};

export const SHOP_PRICES = {
  "Heavy Shell": 120,
  "Mini Nuke": 280,
  Nuke: 650,
  Splitter: 220,
  "Cluster Bomb": 180,
  Roller: 150,
  Bouncer: 140,
  Digger: 160,
  "Dirt Bomb": 90,
  Napalm: 200,
  Railgun: 250,
  "Homing Missile": 300,
  Earthquake: 350,
  "Light Shield": 80,
  "Medium Shield": 150,
  "Heavy Shield": 280,
  "Deflector Shield": 320,
  Parachute: 100,
  Fuel: 40,
  "Repair Kit": 90,
  Tracer: 25,
  "Auto-Defense": 200,
};

export type ShopItem = keyof typeof SHOP_PRICES;

export const CPU_PRESETS = [
  { name: "Rookie", intelligence: 1, skill: 1, aggression: 1 },
  { name: "Grunt", intelligence: 2, skill: 2, aggression: 3 },
  { name: "Regular", intelligence: 3, skill: 3, aggression: 3 },
  { name: "Veteran", intelligence: 4, skill: 4, aggression: 4 },
  { name: "Ace", intelligence: 5, skill: 5, aggression: 5 },
] as const;