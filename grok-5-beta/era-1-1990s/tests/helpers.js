import { Battle } from '../src/core/battle.js';
import { Terrain } from '../src/core/terrain.js';
import { Rng } from '../src/core/rng.js';

export function player(x, extra = {}) {
  return { name: `P${x}`, spawnX: x, type: 'cpu', int: 3, skill: 3, agg: 3, team: '-', inv: {}, money: 5000, earned: 0, wins: 0, kills: 0, ...extra };
}

export function battle(xs = [100, 400], { terrain = Terrain.flat(300), wind = 0, walls = 'open', extra = [] } = {}) {
  const players = xs.map((x, i) => player(x, extra[i] || {}));
  return new Battle({ players, terrain, wind, walls, windRng: new Rng(1), fxRng: new Rng(2) });
}

// Drop a weapon straight down onto x from above.
export function drop(b, id, x, owner = b.tanks[0]) {
  owner.p.inv[id] = 5;
  b.current = owner.id;
  b.setWeapon(id);
  b.fire();
  const s = b.shells[0];
  if (s) Object.assign(s, { x, y: b.terrain.surface(x) - 60, vx: 0, vy: 100, t: 1 });
  return s;
}

export const events = (b, type) => b.events.filter((e) => e.type === type);
