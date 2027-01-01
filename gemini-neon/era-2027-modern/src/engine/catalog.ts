import type { CpuProfile, ItemDef, ItemId, WeaponDef, WeaponId } from './types';

export const PLAYFIELD_WIDTH = 640;
export const PLAYFIELD_HEIGHT = 388;
export const HUD_TOP_HEIGHT = 44;
export const HUD_BOTTOM_HEIGHT = 48;
export const CANVAS_WIDTH = 640;
export const CANVAS_HEIGHT = 480;

export const GRAVITY = 240; // px / s^2
export const WIND_ACCEL_SCALE = 1.45; // px / s^2 per wind unit
export const MAX_WIND = 50; // wind in [-50, +50]
export const MAX_LAUNCH_SPEED = 460; // px / s at power 100
export const TANK_WIDTH = 16;
export const TANK_HEIGHT = 10;
export const TANK_BARREL_LENGTH = 11;
export const TANK_HIT_RADIUS = 10;
export const SHIELD_RADIUS = 15;
export const MAX_HP = 100;
export const INITIAL_FUEL = 40;
export const FUEL_PER_CAN = 40;

export const ECONOMY = {
  startingMoney: 1500,
  damageRewardPerHp: 15,
  killBonus: 600,
  roundWinBonus: 1000,
  selfDamagePenaltyPerHp: 10,
  interestRate: 0.1,
} as const;

export const PLAYER_COLORS = [
  '#FF4D5A', // Crimson Red
  '#38E8FF', // Electric Cyan
  '#4ADE80', // Emerald Green
  '#FACC15', // Solar Yellow
  '#E879F9', // Neon Magenta
  '#FB923C', // Sunset Orange
  '#818CF8', // Indigo Violet
  '#F8FAFC', // Titanium White
] as const;

/** Okabe-Ito / Wong high-contrast colorblind-safe 8-color palette */
export const COLORBLIND_PLAYER_COLORS = [
  '#0072B2', // Blue
  '#E69F00', // Orange
  '#56B4E9', // Sky Blue
  '#009E73', // Bluish Green
  '#F0E442', // Yellow
  '#D55E00', // Vermilion
  '#CC79A7', // Reddish Purple
  '#F8FAFC', // Crisp White
] as const;

export function getPlayerDisplayColor(
  playerIndex: number,
  baseColor: string,
  colorblindMode: boolean,
): string {
  if (!colorblindMode) return baseColor;
  return COLORBLIND_PLAYER_COLORS[playerIndex % COLORBLIND_PLAYER_COLORS.length];
}

export const CPU_PRESETS: readonly CpuProfile[] = [
  { presetName: 'Cadet', intelligence: 1, skill: 1, aggression: 1 },
  { presetName: 'Scout', intelligence: 2, skill: 2, aggression: 3 },
  { presetName: 'Gunner', intelligence: 3, skill: 3, aggression: 3 },
  { presetName: 'Veteran', intelligence: 4, skill: 4, aggression: 4 },
  { presetName: 'Tactician', intelligence: 5, skill: 5, aggression: 5 },
] as const;

export const WEAPON_ORDER: readonly WeaponId[] = [
  'shell',
  'heavy_shell',
  'mini_nuke',
  'nuke',
  'splitter',
  'cluster_bomb',
  'roller',
  'bouncer',
  'digger',
  'dirt_bomb',
  'napalm',
  'railgun',
  'homing_missile',
  'earthquake',
] as const;

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  shell: {
    id: 'shell',
    name: 'Shell',
    shortName: 'SHELL',
    description: 'Standard artillery round. Small blast. Unlimited and free.',
    cost: 0,
    packSize: 999,
    blastRadius: 18,
    maxDamage: 26,
    speedMultiplier: 1.0,
    color: '#FFFFFF',
  },
  heavy_shell: {
    id: 'heavy_shell',
    name: 'Heavy Shell',
    shortName: 'HVY SHL',
    description: 'Reinforced warhead with a solid medium blast.',
    cost: 350,
    packSize: 3,
    blastRadius: 30,
    maxDamage: 42,
    speedMultiplier: 1.0,
    color: '#FFFF55',
  },
  mini_nuke: {
    id: 'mini_nuke',
    name: 'Mini Nuke',
    shortName: 'M-NUKE',
    description: 'Tactical fission warhead with a large blast radius.',
    cost: 900,
    packSize: 1,
    blastRadius: 48,
    maxDamage: 65,
    speedMultiplier: 0.96,
    color: '#FFAA00',
  },
  nuke: {
    id: 'nuke',
    name: 'Nuke',
    shortName: 'NUKE',
    description: 'Devastating thermonuclear blast with screen flash.',
    cost: 1800,
    packSize: 1,
    blastRadius: 72,
    maxDamage: 92,
    speedMultiplier: 0.92,
    color: '#FF5555',
  },
  splitter: {
    id: 'splitter',
    name: 'Splitter (MIRV)',
    shortName: 'MIRV',
    description: 'Splits into 5 warheads at the top of its arc.',
    cost: 750,
    packSize: 2,
    blastRadius: 18,
    maxDamage: 24,
    speedMultiplier: 1.0,
    color: '#55FFFF',
  },
  cluster_bomb: {
    id: 'cluster_bomb',
    name: 'Cluster Bomb',
    shortName: 'CLUSTER',
    description: 'Bursts into 8 bomblets that scatter on impact.',
    cost: 700,
    packSize: 2,
    blastRadius: 15,
    maxDamage: 20,
    speedMultiplier: 1.0,
    color: '#FF55FF',
  },
  roller: {
    id: 'roller',
    name: 'Roller',
    shortName: 'ROLLER',
    description: 'Rolls downhill after landing; blows up on tank hit or stop.',
    cost: 450,
    packSize: 3,
    blastRadius: 26,
    maxDamage: 38,
    speedMultiplier: 0.95,
    color: '#55FF55',
  },
  bouncer: {
    id: 'bouncer',
    name: 'Bouncer',
    shortName: 'BOUNCER',
    description: 'Bounces 3 times across terrain, exploding on each bounce.',
    cost: 550,
    packSize: 2,
    blastRadius: 20,
    maxDamage: 26,
    speedMultiplier: 1.0,
    color: '#AAAAFF',
  },
  digger: {
    id: 'digger',
    name: 'Digger',
    shortName: 'DIGGER',
    description: 'Tunnels through ground for a short distance, then detonates.',
    cost: 500,
    packSize: 2,
    blastRadius: 28,
    maxDamage: 40,
    speedMultiplier: 1.0,
    color: '#AA8855',
  },
  dirt_bomb: {
    id: 'dirt_bomb',
    name: 'Dirt Bomb',
    shortName: 'DIRT BMB',
    description: 'Adds a mound of dirt to bury foes or build cover. No damage.',
    cost: 300,
    packSize: 3,
    blastRadius: 34,
    maxDamage: 0,
    speedMultiplier: 1.0,
    color: '#CC9955',
  },
  napalm: {
    id: 'napalm',
    name: 'Napalm',
    shortName: 'NAPALM',
    description: 'Burning liquid that flows downhill and deals damage over time.',
    cost: 650,
    packSize: 2,
    blastRadius: 16,
    maxDamage: 14,
    speedMultiplier: 1.0,
    color: '#FF7700',
  },
  railgun: {
    id: 'railgun',
    name: 'Railgun',
    shortName: 'RAILGUN',
    description: 'Straight-line beam ignoring gravity & wind; pierces 1 tank. Short range.',
    cost: 800,
    packSize: 2,
    blastRadius: 12,
    maxDamage: 48,
    speedMultiplier: 1.0,
    color: '#00FFFF',
  },
  homing_missile: {
    id: 'homing_missile',
    name: 'Homing Missile',
    shortName: 'HOMING',
    description: 'Steers gently toward the nearest enemy near the end of flight.',
    cost: 850,
    packSize: 2,
    blastRadius: 24,
    maxDamage: 36,
    speedMultiplier: 1.0,
    color: '#FF55AA',
  },
  earthquake: {
    id: 'earthquake',
    name: 'Earthquake',
    shortName: 'QUAKE',
    description: 'Shakes ground near impact so terrain shifts and tanks slide & fall.',
    cost: 600,
    packSize: 2,
    blastRadius: 56,
    maxDamage: 16,
    speedMultiplier: 1.0,
    color: '#DDDD77',
  },
};

export const ITEM_ORDER: readonly ItemId[] = [
  'shield_light',
  'shield_medium',
  'shield_heavy',
  'shield_deflector',
  'parachute',
  'fuel',
  'repair_kit',
  'tracer',
  'auto_defense',
] as const;

export const ITEMS: Record<ItemId, ItemDef> = {
  shield_light: {
    id: 'shield_light',
    name: 'Light Shield',
    shortName: 'L-SHLD',
    description: 'Soaks up 25 damage before breaking. Free action (S).',
    cost: 300,
    packSize: 1,
    shieldHp: 25,
  },
  shield_medium: {
    id: 'shield_medium',
    name: 'Medium Shield',
    shortName: 'M-SHLD',
    description: 'Soaks up 50 damage before breaking. Free action (S).',
    cost: 550,
    packSize: 1,
    shieldHp: 50,
  },
  shield_heavy: {
    id: 'shield_heavy',
    name: 'Heavy Shield',
    shortName: 'H-SHLD',
    description: 'Soaks up 100 damage before breaking. Free action (S).',
    cost: 950,
    packSize: 1,
    shieldHp: 100,
  },
  shield_deflector: {
    id: 'shield_deflector',
    name: 'Deflector Shield',
    shortName: 'DEFLECT',
    description: 'Reflects the first incoming shell off its surface. 1 use.',
    cost: 800,
    packSize: 1,
    shieldHp: 1,
  },
  parachute: {
    id: 'parachute',
    name: 'Parachute',
    shortName: 'CHUTE',
    description: 'Automatically deploys on falls to prevent all fall damage.',
    cost: 250,
    packSize: 1,
  },
  fuel: {
    id: 'fuel',
    name: 'Fuel Can',
    shortName: 'FUEL',
    description: 'Adds 40 fuel units so your tank can reposition (A/D).',
    cost: 150,
    packSize: 1,
  },
  repair_kit: {
    id: 'repair_kit',
    name: 'Repair Kit',
    shortName: 'REPAIR',
    description: 'Automatically restores 30 HP at the start of your turn when hurt.',
    cost: 400,
    packSize: 1,
  },
  tracer: {
    id: 'tracer',
    name: 'Tracer',
    shortName: 'TRACER',
    description: 'Free preview shot (T) that draws the ballistic arc with no damage.',
    cost: 100,
    packSize: 3,
  },
  auto_defense: {
    id: 'auto_defense',
    name: 'Auto-Defense',
    shortName: 'AUTO-DEF',
    description: 'Automatically raises your best shield when a shell is about to hit.',
    cost: 650,
    packSize: 1,
  },
};

export function createInitialWeapons(): Record<WeaponId, number> {
  return {
    shell: Infinity,
    heavy_shell: 0,
    mini_nuke: 0,
    nuke: 0,
    splitter: 0,
    cluster_bomb: 0,
    roller: 0,
    bouncer: 0,
    digger: 0,
    dirt_bomb: 0,
    napalm: 0,
    railgun: 0,
    homing_missile: 0,
    earthquake: 0,
  };
}

export function createInitialItems(): Record<ItemId, number> {
  return {
    shield_light: 0,
    shield_medium: 0,
    shield_heavy: 0,
    shield_deflector: 0,
    parachute: 0,
    fuel: 0,
    repair_kit: 0,
    tracer: 0,
    auto_defense: 0,
  };
}
