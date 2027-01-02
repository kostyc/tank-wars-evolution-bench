// Headless CPU-vs-CPU simulation.
import { Match, cpuTurn, defaultSetup } from './match.js';
import { PRESETS } from './data.js';

export function runSim({ seed = '1990', rounds = 50, players = 8, walls = 'random', terrain = 'random', log = () => {} } = {}) {
  const setup = defaultSetup();
  Object.assign(setup, { seed: String(seed), count: players, walls, terrain });
  setup.players.forEach((p, i) => {
    const pr = PRESETS[i % PRESETS.length];
    Object.assign(p, { type: 'cpu', int: pr.int, skill: pr.skill, agg: pr.agg });
  });
  const m = new Match(setup, { rounds });
  const usage = {};
  let turns = 0, ms = 0, maxMs = 0, maxTurns = 0;
  const t0 = performance.now();
  let b = m.startRound();
  while (b) {
    b.silent = true;
    while (!b.over) {
      if (b.phase !== 'aim') { b.resolve(); continue; }
      const s = performance.now();
      const plan = cpuTurn(m);
      const e = performance.now() - s;
      if (plan) usage[plan.weapon] = (usage[plan.weapon] || 0) + 1;
      turns++; ms += e; maxMs = Math.max(maxMs, e);
      if (b.turn > 2000 || turns > 100000) throw new Error(`soft-lock in round ${m.round}`);
    }
    maxTurns = Math.max(maxTurns, b.turn);
    m.endRound();
    const h = m.history[m.history.length - 1];
    log(`Round ${String(h.round).padStart(2)} [${h.terrain}/${h.walls}] winner: ${h.winners.join(', ') || 'draw'} (${h.turns} turns)`);
    for (const p of m.shopQueue) m.cpuBuy(p);
    b = m.next();
  }
  const table = m.standings().map((p) => ({ name: p.name, cpu: `${p.int}/${p.skill}/${p.agg}`, wins: p.wins, kills: p.kills, earned: p.earned }));
  return { seed, rounds, players, turns, avgTurnMs: ms / turns, maxTurnMs: maxMs, maxTurns, totalMs: performance.now() - t0, winner: table[0].name, table, usage, history: m.history };
}

export function formatSim(r) {
  const lines = [`Tank Wars Evolution sim: seed=${r.seed} rounds=${r.rounds} players=${r.players}`, ''];
  lines.push('Rank Name    CPU    Wins Kills  Earned');
  r.table.forEach((p, i) => lines.push(`${String(i + 1).padStart(4)} ${p.name.padEnd(7)} ${p.cpu}  ${String(p.wins).padStart(4)} ${String(p.kills).padStart(5)} ${String(p.earned).padStart(7)}`));
  lines.push('', `Match winner: ${r.winner}`);
  lines.push(`Turns played: ${r.turns} (longest round ${r.maxTurns})`);
  lines.push(`Average turn time: ${r.avgTurnMs.toFixed(2)} ms (max ${r.maxTurnMs.toFixed(1)} ms, total ${(r.totalMs / 1000).toFixed(1)} s)`);
  lines.push(`Weapons fired: ${Object.entries(r.usage).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  return lines.join('\n');
}
