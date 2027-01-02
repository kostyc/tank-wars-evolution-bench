// Fixed gameplay tables: physics constants, weapons, items, economy, presets.

export const WORLD = { W: 640, H: 400 };

export const PHYS = {
  gravity: 160, // px/s^2
  maxSpeed: 360, // px/s at power 100
  windAccel: 4, // px/s^2 per wind unit
  maxWind: 10,
  windDrift: 2, // max change per turn
  dt: 1 / 60,
  tankHalfW: 7,
  tankH: 8,
  barrel: 10,
  maxHp: 100,
  fallSafe: 10, // px of free fall
  fallDamage: 0.6, // HP per px beyond fallSafe
  baseFuel: 60,
  fuelPerCan: 120,
  climbMax: 4,
  deathRadius: 18,
  deathDamage: 30,
  suddenDeathTurns: 15, // turns per player before the storm starts
  stormBase: 5,
  stormStep: 3,
};

// radius in px, damage at the centre of the blast, qty per purchase.
export const WEAPONS = [
  { id: 'shell', name: 'Shell', kind: 'blast', radius: 16, damage: 35, price: 0, qty: Infinity, desc: 'Small blast. Unlimited.' },
  { id: 'heavy', name: 'Heavy Shell', kind: 'blast', radius: 24, damage: 50, price: 600, qty: 5, desc: 'Medium blast.' },
  { id: 'mininuke', name: 'Mini Nuke', kind: 'blast', radius: 42, damage: 80, price: 1800, qty: 2, desc: 'Large blast.' },
  { id: 'nuke', name: 'Nuke', kind: 'blast', radius: 72, damage: 130, price: 4000, qty: 1, flash: true, desc: 'Huge blast with a flash.' },
  { id: 'splitter', name: 'Splitter', kind: 'split', radius: 16, damage: 30, count: 5, price: 1600, qty: 3, desc: 'Splits into 5 warheads at apex.' },
  { id: 'cluster', name: 'Cluster Bomb', kind: 'cluster', radius: 15, damage: 24, count: 8, price: 1000, qty: 3, desc: 'Bursts into 8 bomblets on impact.' },
  { id: 'roller', name: 'Roller', kind: 'roller', radius: 20, damage: 50, price: 800, qty: 4, desc: 'Rolls downhill until it hits or stops.' },
  { id: 'bouncer', name: 'Bouncer', kind: 'bouncer', radius: 18, damage: 36, count: 3, price: 1000, qty: 3, desc: 'Bounces 3 times, blasting each time.' },
  { id: 'digger', name: 'Digger', kind: 'digger', radius: 26, damage: 65, tunnel: 45, price: 900, qty: 4, desc: 'Tunnels underground, then detonates.' },
  { id: 'dirt', name: 'Dirt Bomb', kind: 'dirt', radius: 34, damage: 0, price: 400, qty: 4, desc: 'Adds a mound of dirt. No damage.' },
  { id: 'napalm', name: 'Napalm', kind: 'napalm', radius: 10, damage: 6, count: 40, burn: 3, price: 1400, qty: 3, desc: 'Burning liquid flows downhill.' },
  { id: 'railgun', name: 'Railgun', kind: 'rail', radius: 6, damage: 60, range: 220, pierce: 1, price: 1500, qty: 3, desc: 'Straight short beam. Pierces 1 tank.' },
  { id: 'homing', name: 'Homing Missile', kind: 'homing', radius: 20, damage: 55, seek: 160, turn: 120, price: 1800, qty: 3, desc: 'Steers toward the nearest enemy.' },
  { id: 'quake', name: 'Earthquake', kind: 'quake', radius: 90, damage: 15, price: 1200, qty: 2, desc: 'Shakes ground; tanks slide and fall.' },
];

export const ITEMS = [
  { id: 'shield1', name: 'Light Shield', shield: 25, price: 600, qty: 2, desc: 'Absorbs 25 damage.' },
  { id: 'shield2', name: 'Medium Shield', shield: 50, price: 1000, qty: 1, desc: 'Absorbs 50 damage.' },
  { id: 'shield3', name: 'Heavy Shield', shield: 100, price: 2000, qty: 1, desc: 'Absorbs 100 damage.' },
  { id: 'deflector', name: 'Deflector Shield', shield: 0, deflect: true, price: 1200, qty: 2, desc: 'Bounces off the first shell.' },
  { id: 'chute', name: 'Parachute', price: 400, qty: 3, desc: 'Prevents fall damage once.' },
  { id: 'fuel', name: 'Fuel Can', price: 200, qty: 1, desc: '+120 fuel for driving.' },
  { id: 'repair', name: 'Repair Kit', heal: 30, price: 800, qty: 2, desc: '+30 HP at the start of your turn.' },
  { id: 'tracer', name: 'Tracer', price: 100, qty: 1, desc: 'One free preview shot. No damage.' },
  { id: 'autodef', name: 'Auto-Defense', price: 1000, qty: 2, desc: 'Auto-raises best shield before a hit.' },
];

export const SHOP = [...WEAPONS.slice(1), ...ITEMS];
export const BY_ID = Object.fromEntries([...WEAPONS, ...ITEMS].map((i) => [i.id, i]));
// Best first.
export const SHIELD_ORDER = ['shield3', 'shield2', 'shield1', 'deflector'];

export const ECON = {
  start: 1500,
  perDamage: 10,
  kill: 750,
  win: 2000,
  interest: 0.05,
  interestCap: 500,
  selfPerDamage: 10,
  allyPerDamage: 10,
  allyKill: 750,
};

export const PRESETS = [
  { name: 'Tin Rookie', int: 1, skill: 1, agg: 1 },
  { name: 'Dust Brawler', int: 2, skill: 2, agg: 3 },
  { name: 'Field Gunner', int: 3, skill: 3, agg: 3 },
  { name: 'Iron Captain', int: 4, skill: 4, agg: 4 },
  { name: 'Warlord Prime', int: 5, skill: 5, agg: 5 },
];

export const WALLS = ['open', 'wrap', 'bounce', 'concrete', 'random'];
export const TERRAINS = ['hills', 'mountains', 'canyons', 'islands', 'random'];
export const TIMERS = [0, 15, 30, 60];
export const COLORS = ['Red', 'Blue', 'Green', 'Yellow', 'Cyan', 'Magenta', 'Orange', 'White'];
export const NAMES = ['Ace', 'Bolt', 'Cinder', 'Dune', 'Ember', 'Flint', 'Grit', 'Havoc'];
export const TEAMS = ['-', 'A', 'B', 'C', 'D'];

export function presetName(p) {
  const m = PRESETS.find((q) => q.int === p.int && q.skill === p.skill && q.agg === p.agg);
  return m ? m.name : 'Custom';
}
