import { Match } from './game.js';
import { playCpuTurn, cpuShop, runUntilSettled } from './ai.js';
import { PRESETS, CPU_NAMES } from './config.js';

export const MAX_TURNS_PER_ROUND = 600;

export function simSetup({ seed = '2027', rounds = 50, players = 8, walls = 'random', terrain = 'random' } = {}) {
  return {
    seed: String(seed), rounds, walls, terrain, timer: 0,
    players: Array.from({ length: players }, (_, i) => {
      const pr = PRESETS[i % PRESETS.length];
      return { name: `${CPU_NAMES[i]}`, color: i, type: 'cpu', int: pr.int, skill: pr.skill, agg: pr.agg };
    }),
  };
}

export function runSim(opts = {}) {
  const setup = simSetup(opts);
  const m = new Match(setup, { record: false });
  const rounds = [];
  const weapons = {};
  let turns = 0, cpuMs = 0, simMs = 0, purchases = 0, simSeconds = 0;
  const t0 = performance.now();
  while (m.phase !== 'matchEnd') {
    if (m.phase === 'aim') {
      if (m.roundTurns > MAX_TURNS_PER_ROUND) throw new Error(`Soft-lock: round ${m.round} exceeded ${MAX_TURNS_PER_ROUND} turns`);
      const a = performance.now();
      const plan = playCpuTurn(m);
      const b = performance.now();
      weapons[plan.weapon] = (weapons[plan.weapon] || 0) + 1;
      const steps = runUntilSettled(m);
      if (m.phase === 'flight') throw new Error('Soft-lock: shot never resolved');
      cpuMs += b - a; simMs += performance.now() - b; simSeconds += steps / 60; turns++;
    } else if (m.phase === 'roundEnd') {
      const r = m.roundResult;
      rounds.push({ round: r.round, winner: r.winner >= 0 ? m.players[r.winner].name : 'Draw', terrain: m.terrain.type, walls: m.walls, turns: r.turns });
      m.openShop();
    } else if (m.phase === 'shop') {
      purchases += cpuShop(m, m.shopper).length;
      m.finishShopping();
    }
  }
  const standings = m.standings().map((p) => ({
    name: p.name, cpu: `${p.int}/${p.skill}/${p.agg}`, wins: p.wins, kills: p.kills, earnings: p.earnings,
    accuracy: p.shots ? p.hits / p.shots : 0,
  }));
  return {
    seed: setup.seed, rounds, standings, turns, purchases, weapons,
    avgThinkMs: cpuMs / turns, avgResolveMs: simMs / turns, avgTurnMs: (cpuMs + simMs) / turns,
    avgShotSeconds: simSeconds / turns, totalMs: performance.now() - t0,
  };
}

export function formatSim(r) {
  const L = [];
  L.push(`Tank Wars Evolution 2027 - headless sim  seed=${r.seed}  rounds=${r.rounds.length}  cpus=${r.standings.length}`);
  L.push('');
  L.push('Round winners:');
  for (const x of r.rounds) L.push(`  R${String(x.round).padStart(2)}  ${x.winner.padEnd(10)} ${x.terrain.padEnd(10)} ${x.walls.padEnd(9)} ${x.turns} turns`);
  L.push('');
  L.push('Standings (I/S/A):');
  r.standings.forEach((s, i) => L.push(`  ${i + 1}. ${s.name.padEnd(10)} ${s.cpu}  wins ${String(s.wins).padStart(2)}  kills ${String(s.kills).padStart(3)}  acc ${(s.accuracy * 100).toFixed(0).padStart(3)}%  earned $${s.earnings}`));
  L.push('');
  L.push(`Match winner: ${r.standings[0].name}`);
  L.push(`Turns: ${r.turns}   Purchases: ${r.purchases}`);
  L.push(`Weapons used: ${Object.entries(r.weapons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  L.push(`Average turn time: ${r.avgTurnMs.toFixed(2)} ms compute (think ${r.avgThinkMs.toFixed(2)} ms + resolve ${r.avgResolveMs.toFixed(2)} ms), ${r.avgShotSeconds.toFixed(2)} s of game time`);
  L.push(`Total: ${(r.totalMs / 1000).toFixed(2)} s - OK, no crash or soft-lock`);
  return L.join('\n');
}
