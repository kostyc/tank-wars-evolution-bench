export type PlayerType = 'human' | 'cpu';

export type CpuRating = 1 | 2 | 3 | 4 | 5;

export interface CpuProfile {
  presetName: string; // 'Cadet' | 'Scout' | 'Gunner' | 'Veteran' | 'Tactician' | 'Custom'
  intelligence: CpuRating;
  skill: CpuRating;
  aggression: CpuRating;
}

export interface PlayerConfig {
  id: number;
  name: string;
  color: string;
  type: PlayerType;
  cpu: CpuProfile;
}

export type WallModeSetting = 'open' | 'wrap' | 'bounce' | 'concrete' | 'random';
export type ActiveWallMode = 'open' | 'wrap' | 'bounce' | 'concrete';

export type TerrainSetting = 'rolling_hills' | 'mountains' | 'canyons' | 'islands' | 'random';
export type ActiveTerrainType = 'rolling_hills' | 'mountains' | 'canyons' | 'islands';

export type TurnTimerSetting = 0 | 15 | 30 | 60;

export interface MatchConfig {
  players: PlayerConfig[];
  rounds: number; // 1..20, default 10
  terrain: TerrainSetting;
  walls: WallModeSetting;
  turnTimer: TurnTimerSetting;
  seed: string;
}

export type WeaponId =
  | 'shell'
  | 'heavy_shell'
  | 'mini_nuke'
  | 'nuke'
  | 'splitter'
  | 'cluster_bomb'
  | 'roller'
  | 'bouncer'
  | 'digger'
  | 'dirt_bomb'
  | 'napalm'
  | 'railgun'
  | 'homing_missile'
  | 'earthquake';

export type ItemId =
  | 'shield_light'
  | 'shield_medium'
  | 'shield_heavy'
  | 'shield_deflector'
  | 'parachute'
  | 'fuel'
  | 'repair_kit'
  | 'tracer'
  | 'auto_defense';

export type ShieldType = 'shield_light' | 'shield_medium' | 'shield_heavy' | 'shield_deflector';

export interface ActiveShield {
  type: ShieldType;
  hp: number;
  maxHp: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  description: string;
  cost: number;
  packSize: number;
  blastRadius: number;
  maxDamage: number;
  speedMultiplier: number;
  color: string;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  shortName: string;
  description: string;
  cost: number;
  packSize: number;
  shieldHp?: number;
}

export interface PlayerState {
  id: number;
  name: string;
  color: string;
  type: PlayerType;
  cpu: CpuProfile;
  money: number;
  totalEarnings: number;
  roundWins: number;
  totalKills: number;
  totalDamage: number;
  weapons: Record<WeaponId, number>;
  items: Record<ItemId, number>;
  selectedWeapon: WeaponId;
}

export interface CpuMemory {
  lastTargetId: number | null;
  lastAngle: number;
  lastPower: number;
  lastImpactX: number | null;
  lastAttackerId: number | null;
}

export interface TankState {
  playerId: number;
  x: number;
  y: number; // Bottom-center of tank treads
  hp: number;
  maxHp: number;
  angle: number; // 0 (right) .. 180 (left), 90 is straight up
  power: number; // 0 .. 100
  fuel: number;
  alive: boolean;
  falling: boolean;
  fallStartY: number;
  parachuteDeployed: boolean;
  shield: ActiveShield | null;
  roundDamage: number;
  roundKills: number;
  roundSelfDamage: number;
  roundCashEarned: number;
  cpuMemory: CpuMemory;
}

export interface Projectile {
  id: number;
  ownerId: number;
  weaponId: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  isTracer: boolean;
  isSubmunition: boolean;
  hasSplit: boolean;
  bouncesLeft: number;
  rolling: boolean;
  rollTimer: number;
  digging: boolean;
  digDistance: number;
  trail: Array<{ x: number; y: number }>;
  alive: boolean;
}

export interface NapalmParticle {
  id: number;
  ownerId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  damageTick: number;
}

export interface ExplosionEffect {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  duration: number;
  color: string;
  isDirt: boolean;
}

export interface RailgunBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  age: number;
  duration: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface TracerArc {
  points: Array<{ x: number; y: number }>;
  age: number;
  duration: number;
}

export type RoundPhase = 'aiming' | 'firing' | 'settling' | 'round_over';

export type GameScreen =
  | 'title'
  | 'setup'
  | 'playing'
  | 'round_summary'
  | 'shop'
  | 'match_over';

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type UiScale = 0.85 | 1 | 1.15 | 1.3;

export interface KillEvent {
  killerId: number;
  victimId: number;
  x: number;
  y: number;
}

export interface SoundEvent {
  type:
    | 'fire'
    | 'explosion_small'
    | 'explosion_medium'
    | 'explosion_large'
    | 'explosion_nuke'
    | 'railgun'
    | 'bounce'
    | 'deflect'
    | 'shield_up'
    | 'tracer'
    | 'dirt'
    | 'napalm'
    | 'earthquake'
    | 'tank_destroy'
    | 'repair'
    | 'move'
    | 'ui_click'
    | 'round_win';
  x?: number;
  y?: number;
}

export interface RoundSummaryEntry {
  playerId: number;
  name: string;
  color: string;
  survived: boolean;
  kills: number;
  damage: number;
  selfDamage: number;
  earned: number;
  interest: number;
  newBalance: number;
}

export interface ShopLogEntry {
  playerId: number;
  playerName: string;
  text: string;
}
