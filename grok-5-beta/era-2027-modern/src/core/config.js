// Fixed rules and balance numbers. DESIGN.md mirrors these tables.

export const WORLD = {
  width: 1200,
  height: 640,
  cell: 2,
  ceiling: 2400,
  dt: 1 / 60,
  gravity: 260,
  maxSpeed: 760,
  windMax: 10,
  windAccel: 5, // units/s^2 per wind point
  windDrift: 1.2,
  tankRadius: 13,
  tankHeight: 14,
  barrel: 20,
  maxClimb: 8,
  moveSpeed: 55,
  waterLevel: 92,
  maxTurnSeconds: 30,
};

export const ECONOMY = {
  startMoney: 3000,
  perDamage: 30,
  shieldFactor: 0.5,
  killBonus: 2000,
  winBonus: 4000,
  interestRate: 0.05,
  interestCap: 1000,
  selfDamagePenalty: 30,
  selfKillPenalty: 1000,
};

export const RULES = {
  maxHp: 100,
  startFuel: 60,
  fuelPerCan: 120,
  maxFuel: 600,
  repair: 30,
  fallSafe: 24,
  fallDamagePerUnit: 0.45,
  fallMax: 80,
  deathBlast: { radius: 38, damage: 30 },
  // Raising a shield is a free action: it does not end the turn.
  shieldEndsTurn: false,
  maxShieldsPerTurn: 1,
};

// radius in world units, damage at the blast centre.
export const WEAPONS = [
  { id: 'shell', name: 'Shell', price: 0, bundle: Infinity, radius: 30, damage: 35, kind: 'blast', desc: 'Small blast. Unlimited and free.' },
  { id: 'heavy', name: 'Heavy Shell', price: 1000, bundle: 5, radius: 46, damage: 55, kind: 'blast', desc: 'Medium blast with a wider crater.' },
  { id: 'mininuke', name: 'Mini Nuke', price: 2800, bundle: 2, radius: 75, damage: 80, kind: 'blast', desc: 'Large blast. Keep your distance.' },
  { id: 'nuke', name: 'Nuke', price: 5000, bundle: 1, radius: 125, damage: 120, kind: 'blast', desc: 'Huge blast that whites out the sky.' },
  { id: 'splitter', name: 'Splitter', price: 2400, bundle: 3, radius: 32, damage: 35, kind: 'split', count: 5, desc: 'Splits into 5 warheads at the top of its arc.' },
  { id: 'cluster', name: 'Cluster Bomb', price: 1800, bundle: 3, radius: 22, damage: 20, kind: 'cluster', count: 8, desc: 'Bursts into 8 bomblets on impact.' },
  { id: 'roller', name: 'Roller', price: 1000, bundle: 4, radius: 36, damage: 55, kind: 'roll', desc: 'Rolls downhill and blows up on a tank or when it stops.' },
  { id: 'bouncer', name: 'Bouncer', price: 1600, bundle: 3, radius: 30, damage: 35, kind: 'bounce', count: 3, desc: 'Bounces 3 times, exploding on each bounce.' },
  { id: 'digger', name: 'Digger', price: 900, bundle: 4, radius: 40, damage: 50, kind: 'dig', tunnel: 90, desc: 'Tunnels through the ground, then detonates.' },
  { id: 'dirt', name: 'Dirt Bomb', price: 600, bundle: 4, radius: 55, damage: 0, kind: 'dirt', desc: 'Adds a mound of dirt. No damage.' },
  { id: 'napalm', name: 'Napalm', price: 1800, bundle: 3, radius: 14, damage: 10, kind: 'napalm', count: 36, burn: 3.5, desc: 'Burning liquid that flows downhill. Damage is per second.' },
  { id: 'railgun', name: 'Railgun', price: 2000, bundle: 3, radius: 8, damage: 60, kind: 'rail', range: 450, desc: 'Straight beam, ignores wind and gravity, pierces 1 tank. Short range.' },
  { id: 'homing', name: 'Homing Missile', price: 2200, bundle: 3, radius: 34, damage: 50, kind: 'homing', desc: 'Steers toward the nearest enemy late in flight.' },
  { id: 'quake', name: 'Earthquake', price: 1600, bundle: 3, radius: 170, damage: 12, kind: 'quake', duration: 2.2, desc: 'Shakes nearby ground so tanks slide and fall.' },
];

export const ITEMS = [
  { id: 'shieldL', name: 'Light Shield', price: 900, bundle: 2, shield: 25, desc: 'Soaks up 25 damage.' },
  { id: 'shieldM', name: 'Medium Shield', price: 1400, bundle: 1, shield: 50, desc: 'Soaks up 50 damage.' },
  { id: 'shieldH', name: 'Heavy Shield', price: 3000, bundle: 1, shield: 100, desc: 'Soaks up 100 damage.' },
  { id: 'deflector', name: 'Deflector Shield', price: 1500, bundle: 1, shield: 0, desc: 'Sends the first incoming shell back. Breaks after one use.' },
  { id: 'parachute', name: 'Parachute', price: 500, bundle: 2, desc: 'Stops fall damage. One is used per hard fall.' },
  { id: 'fuel', name: 'Fuel Can', price: 300, bundle: 1, desc: '+120 fuel for driving.' },
  { id: 'repair', name: 'Repair Kit', price: 1200, bundle: 1, desc: 'Restores 30 HP at the start of your turn.' },
  { id: 'tracer', name: 'Tracer', price: 150, bundle: 1, desc: 'One free preview shot that draws the arc.' },
  { id: 'autodef', name: 'Auto-Defense', price: 2000, bundle: 1, desc: 'Raises your best shield when a shell is about to hit. Lasts one round.' },
];

export const WEAPON = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const CATALOG = [...WEAPONS.slice(1), ...ITEMS];
export const CATALOG_BY_ID = Object.fromEntries(CATALOG.map((i) => [i.id, i]));
export const SHIELD_ORDER = ['shieldH', 'shieldM', 'shieldL', 'deflector'];

export const WALLS = ['open', 'wrap', 'bounce', 'concrete', 'random'];
export const TERRAINS = ['hills', 'mountains', 'canyons', 'islands', 'random'];
export const TIMERS = [0, 15, 30, 60];
export const WALL_NAMES = { open: 'Open', wrap: 'Wrap', bounce: 'Bounce', concrete: 'Concrete', random: 'Random' };
export const TERRAIN_NAMES = { hills: 'Rolling Hills', mountains: 'Mountains', canyons: 'Canyons', islands: 'Islands', random: 'Random' };

export const PRESETS = [
  { id: 'cadet', name: 'Cadet', int: 1, skill: 1, agg: 1 },
  { id: 'scrapper', name: 'Scrapper', int: 2, skill: 2, agg: 3 },
  { id: 'veteran', name: 'Veteran', int: 3, skill: 3, agg: 3 },
  { id: 'warden', name: 'Warden', int: 4, skill: 4, agg: 4 },
  { id: 'overlord', name: 'Overlord', int: 5, skill: 5, agg: 5 },
];

export function presetFor(p) {
  return PRESETS.find((q) => q.int === p.int && q.skill === p.skill && q.agg === p.agg) || null;
}

export const PALETTES = {
  standard: ['#ff4d4d', '#3d9bff', '#4fd66b', '#ffc93c', '#c46bff', '#ff8a3d', '#2fe0d0', '#ff6fc1'],
  deuteranopia: ['#e69f00', '#56b4e9', '#f0e442', '#0072b2', '#ffffff', '#d55e00', '#cc79a7', '#8a8a8a'],
  protanopia: ['#f5c400', '#4aa3ff', '#ffffff', '#1f5fd6', '#ff9ec4', '#b8e0ff', '#a6761d', '#7f7f7f'],
  tritanopia: ['#e8453c', '#00c2c7', '#ffffff', '#ff9ad5', '#9c1c3a', '#5e7f99', '#ffb3a7', '#7f7f7f'],
};
export const MARKERS = ['▲', '●', '■', '◆', '★', '✚', '▼', '⬟'];

export const CPU_NAMES = ['Vanguard', 'Kestrel', 'Basalt', 'Halcyon', 'Mistral', 'Obsidian', 'Juniper', 'Talon'];

export function defaultPlayer(i) {
  const preset = PRESETS[[2, 2, 1, 3, 0, 4, 2, 1][i % 8]];
  return {
    name: i === 0 ? 'Commander' : CPU_NAMES[i % 8],
    color: i % 8,
    type: i === 0 ? 'human' : 'cpu',
    int: preset.int,
    skill: preset.skill,
    agg: preset.agg,
  };
}

export function defaultSetup() {
  return {
    seed: '2027',
    rounds: 10,
    walls: 'random',
    terrain: 'random',
    timer: 0,
    players: [defaultPlayer(0), defaultPlayer(1), defaultPlayer(2), defaultPlayer(3)],
  };
}

/** Blast damage at distance d from the centre: full inside 30% of the radius, linear falloff to 20% at the edge. */
export function blastDamage(radius, damage, d) {
  if (d >= radius || damage <= 0) return 0;
  const core = radius * 0.3;
  if (d <= core) return damage;
  const t = (d - core) / (radius - core);
  return damage * (1 - 0.8 * t);
}

export function fallDamage(dist) {
  if (dist <= RULES.fallSafe) return 0;
  return Math.min(RULES.fallMax, (dist - RULES.fallSafe) * RULES.fallDamagePerUnit);
}

export function interestOn(money) {
  return Math.min(ECONOMY.interestCap, Math.floor(Math.max(0, money) * ECONOMY.interestRate));
}
