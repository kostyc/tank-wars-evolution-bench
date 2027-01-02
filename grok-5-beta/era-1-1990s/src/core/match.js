// Match flow: setup -> battle -> round result -> shop -> ... -> final scoreboard.
import { ECON, BY_ID, WALLS, TERRAINS, PRESETS, NAMES, COLORS } from './data.js';
import { stream, clamp } from './rng.js';
import { generateTerrain, spawnPoints } from './terrain.js';
import { newWind } from './physics.js';
import { Battle } from './battle.js';
import { interest, pay } from './economy.js';
import { cpuShop, planTurn, applyPlan, remember } from './ai.js';

export function defaultSetup() {
  return {
    rounds: 10, walls: 'open', terrain: 'random', timer: 0, seed: '1990',
    players: NAMES.map((name, i) => {
      const pr = PRESETS[[2, 2, 1, 3, 0, 4, 2, 1][i]];
      return { name, color: i, type: i === 0 ? 'human' : 'cpu', int: pr.int, skill: pr.skill, agg: pr.agg, team: '-' };
    }),
    count: 4,
  };
}

export function normalizeSetup(raw) {
  const d = defaultSetup();
  const s = { ...d, ...(raw || {}) };
  const lvl = (v) => clamp(Math.round(Number(v) || 3), 1, 5);
  s.rounds = clamp(Math.round(Number(s.rounds) || 10), 1, 20);
  s.count = clamp(Math.round(Number(s.count) || 4), 2, 8);
  if (!WALLS.includes(s.walls)) s.walls = d.walls;
  if (!TERRAINS.includes(s.terrain)) s.terrain = d.terrain;
  if (![0, 15, 30, 60].includes(s.timer)) s.timer = 0;
  s.seed = String(s.seed ?? '').slice(0, 12) || d.seed;
  s.players = d.players.map((dp, i) => {
    const p = { ...dp, ...((raw && raw.players && raw.players[i]) || {}) };
    return {
      name: String(p.name || dp.name).slice(0, 10), color: clamp(Number(p.color) || 0, 0, COLORS.length - 1),
      type: p.type === 'human' ? 'human' : 'cpu', int: lvl(p.int), skill: lvl(p.skill), agg: lvl(p.agg),
      team: ['-', 'A', 'B', 'C', 'D'].includes(p.team) ? p.team : '-',
    };
  });
  return s;
}

export function rank(players) {
  return players.slice().sort((a, b) => b.wins - a.wins || b.earned - a.earned || a.id - b.id);
}

export class Match {
  constructor(setup, opts = {}) {
    this.setup = normalizeSetup(setup);
    this.rounds = opts.rounds || this.setup.rounds;
    this.seed = this.setup.seed;
    const list = this.setup.players.slice(0, this.setup.count);
    // If everyone picked the same team, play free-for-all.
    const sides = new Set(list.map((p, i) => (p.team === '-' ? i : p.team)));
    this.players = list.map((p, i) => ({
      ...p, team: sides.size < 2 ? '-' : p.team, id: i, money: ECON.start, earned: 0, roundEarned: 0,
      wins: 0, kills: 0, damage: 0, inv: {}, shield: null,
    }));
    this.round = 0;
    this.aiRng = stream(this.seed, 'ai');
    this.history = [];
    this.state = 'ready';
  }

  startRound() {
    this.round++;
    const r = this.round;
    const trng = stream(this.seed, `terrain${r}`);
    const kind = this.setup.terrain === 'random' ? trng.pick(TERRAINS.slice(0, 4)) : this.setup.terrain;
    const terrain = generateTerrain(kind, trng, this.players.length);
    const xs = spawnPoints(terrain, this.players.length, trng);
    this.players.forEach((p, i) => { p.spawnX = xs[i]; p.roundEarned = 0; p.interest = 0; terrain.flatten(xs[i], 8); });
    const windRng = stream(this.seed, `wind${r}`);
    const walls = this.setup.walls === 'random' ? stream(this.seed, `walls${r}`).pick(WALLS.slice(0, 4)) : this.setup.walls;
    this.battle = new Battle({
      players: this.players, terrain, wind: newWind(windRng), walls, windRng,
      fxRng: stream(this.seed, `fx${r}`), first: (r - 1) % this.players.length,
    });
    this.state = 'battle';
    return this.battle;
  }

  endRound() {
    const b = this.battle;
    const winners = b.winners.map((t) => t.p);
    for (const p of winners) { p.wins++; pay(p, ECON.win); }
    for (const p of this.players) {
      p.interest = interest(p.money);
      pay(p, p.interest);
    }
    this.history.push({ round: this.round, winners: winners.map((p) => p.name), turns: b.turn, terrain: b.terrain.kind, walls: b.walls });
    // Winner first, then the rest in turn order after the winner.
    const n = this.players.length;
    const start = winners.length ? winners[0].id : (this.round - 1) % n;
    const order = Array.from({ length: n }, (_, i) => this.players[(start + i) % n]);
    this.shopQueue = [...order.filter((p) => winners.includes(p)), ...order.filter((p) => !winners.includes(p))];
    this.lastWinners = winners;
    this.state = 'shop';
    return winners;
  }

  buy(p, id) {
    const it = BY_ID[id];
    if (!it || !it.price || p.money < it.price) return false;
    if ((p.inv[id] || 0) + it.qty > 99) return false;
    p.money -= it.price;
    p.inv[id] = (p.inv[id] || 0) + it.qty;
    return true;
  }

  sell(p, id) {
    const it = BY_ID[id];
    if (!it || !it.price || (p.inv[id] || 0) < it.qty) return false;
    p.inv[id] -= it.qty;
    p.money += Math.floor(it.price / 2);
    return true;
  }

  cpuBuy(p) {
    const bought = [];
    cpuShop(p, (id) => { const ok = this.buy(p, id); if (ok) bought.push(id); return ok; }, this.aiRng, this.rounds - this.round);
    return bought;
  }

  get isLastRound() { return this.round >= this.rounds; }

  // Advance after the shop closes.
  next() {
    if (this.isLastRound) { this.state = 'done'; return null; }
    return this.startRound();
  }

  standings() { return rank(this.players); }
}

export function cpuTurn(match) {
  const b = match.battle;
  const me = b.tank;
  const plan = planTurn(b, match.aiRng);
  if (!plan) return null;
  applyPlan(b, plan);
  b.resolve();
  remember(b, me, plan);
  return plan;
}
