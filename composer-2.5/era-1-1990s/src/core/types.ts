import type {
  ShopItem,
  TerrainType,
  TurnTimer,
  WallMode,
  WeaponId,
} from "./constants.js";

export type PlayerType = "human" | "cpu";

export interface CpuStats {
  intelligence: number;
  skill: number;
  aggression: number;
}

export interface PlayerConfig {
  name: string;
  color: string;
  type: PlayerType;
  cpu?: CpuStats;
}

export interface Inventory {
  ammo: Partial<Record<WeaponId, number>>;
  lightShield: number;
  mediumShield: number;
  heavyShield: number;
  deflector: number;
  parachute: number;
  fuel: number;
  repairKit: number;
  tracer: number;
  autoDefense: number;
}

export interface ActiveShield {
  kind: "light" | "medium" | "heavy" | "deflector";
  hp: number;
}

export interface Tank {
  id: number;
  name: string;
  color: string;
  type: PlayerType;
  cpu?: CpuStats;
  x: number;
  y: number;
  angle: number;
  hp: number;
  money: number;
  fuel: number;
  inventory: Inventory;
  activeShield: ActiveShield | null;
  parachuteEquipped: boolean;
  autoDefense: boolean;
  alive: boolean;
  roundWins: number;
  totalEarnings: number;
  grudgeId: number | null;
  lastDamagerId: number | null;
}

export interface MatchSettings {
  seed: string;
  rounds: number;
  players: PlayerConfig[];
  wall: WallMode;
  terrain: TerrainType;
  turnTimer: TurnTimer;
  shieldUsesTurn: boolean;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId: number;
  weapon: WeaponId;
  tracer: boolean;
  bouncesLeft?: number;
  splitDone?: boolean;
  homing?: boolean;
  roller?: boolean;
  digger?: boolean;
  clusterBurst?: boolean;
  age: number;
}

export interface NapalmPool {
  x: number;
  y: number;
  life: number;
}

export interface RollerEntity {
  x: number;
  y: number;
  vx: number;
  ownerId: number;
  age: number;
}

export interface ShopOffer {
  item: ShopItem;
  qty: number;
}

export interface GameSnapshot {
  tanks: Tank[];
  wind: number;
  round: number;
  turnIndex: number;
  phase: "aim" | "firing" | "shop" | "roundEnd" | "matchEnd" | "menu";
}