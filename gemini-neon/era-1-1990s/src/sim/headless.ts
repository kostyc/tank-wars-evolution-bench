import { CPU_PRESETS, PLAYER_COLORS } from '../engine/catalog';
import { GameEngine } from '../engine/game';
import { FIXED_DT } from '../engine/physics';
import type { MatchConfig, PlayerConfig } from '../engine/types';

export interface SimResult {
  seed: string;
  rounds: number;
  totalTurns: number;
  avgTurnTimeMs: number;
  totalElapsedMs: number;
  standings: Array<{
    name: string;
    preset: string;
    wins: number;
    earnings: number;
    kills: number;
    damage: number;
  }>;
  roundWinners: Array<{ round: number; winner: string }>;
}

export function runHeadlessSimulation(seed = '1990', rounds = 50): SimResult {
  const names = [
    'Tactician-A',
    'Veteran-B',
    'Gunner-C',
    'Scout-D',
    'Cadet-E',
    'Tactician-F',
    'Veteran-G',
    'Gunner-H',
  ];
  const presetIndices = [4, 3, 2, 1, 0, 4, 3, 2];

  const players: PlayerConfig[] = names.map((name, i) => ({
    id: i,
    name,
    color: PLAYER_COLORS[i % PLAYER_COLORS.length],
    type: 'cpu',
    cpu: { ...CPU_PRESETS[presetIndices[i]] },
  }));

  const config: MatchConfig = {
    players,
    rounds,
    terrain: 'random',
    walls: 'random',
    turnTimer: 0,
    seed,
  };

  const engine = new GameEngine(config);
  const roundWinners: Array<{ round: number; winner: string }> = [];
  let totalTurns = 0;
  let totalTurnComputeMs = 0;

  const overallStart = performance.now();

  for (let r = 1; r <= rounds; r++) {
    engine.startNextRound();

    let steps = 0;
    const maxStepsPerRound = 60 * 600; // 600 simulated seconds safety cap
    while (engine.phase !== 'round_over' && steps < maxStepsPerRound) {
      const wasAiming = engine.phase === 'aiming';
      const t0 = wasAiming ? performance.now() : 0;
      engine.update(FIXED_DT, true);
      if (wasAiming && engine.phase === 'firing') {
        totalTurnComputeMs += performance.now() - t0;
      }
      steps++;
    }

    if (engine.phase !== 'round_over') {
      throw new Error(`Soft-lock detected in round ${r} (seed=${seed})`);
    }

    totalTurns += engine.turnsTakenInRound;
    const winnerName =
      engine.roundWinnerId !== null ? engine.players[engine.roundWinnerId].name : 'Draw';
    roundWinners.push({ round: r, winner: winnerName });

    // Run between-round CPU shopping
    if (r < rounds) {
      engine.beginShop();
    }
  }

  const totalElapsedMs = performance.now() - overallStart;
  const standings = engine.getMatchStandings().map((p) => ({
    name: p.name,
    preset: `${p.cpu.presetName} (${p.cpu.intelligence}/${p.cpu.skill}/${p.cpu.aggression})`,
    wins: p.roundWins,
    earnings: p.totalEarnings,
    kills: p.totalKills,
    damage: p.totalDamage,
  }));

  return {
    seed,
    rounds,
    totalTurns,
    avgTurnTimeMs: totalTurns > 0 ? totalTurnComputeMs / totalTurns : 0,
    totalElapsedMs,
    standings,
    roundWinners,
  };
}

// CLI entrypoint when run via `npm run sim`
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('headless.ts') || process.argv[1].endsWith('headless.js'));

if (isDirectRun) {
  let seed = '1990';
  let rounds = 50;
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--seed=')) seed = arg.slice('--seed='.length);
    if (arg.startsWith('--rounds=')) rounds = Math.max(1, parseInt(arg.slice('--rounds='.length), 10) || 50);
  }

  const result = runHeadlessSimulation(seed, rounds);
  console.log(`=== Tank Wars Evolution (1990s) Headless Simulation ===`);
  console.log(`Seed: ${result.seed} | Rounds: ${result.rounds} | Players: 8 CPUs`);
  console.log(
    `Total Turns: ${result.totalTurns} | Avg CPU Turn Time: ${result.avgTurnTimeMs.toFixed(3)} ms | Total Wall Time: ${result.totalElapsedMs.toFixed(1)} ms`,
  );
  console.log(`\nStandings (sorted by Round Wins, tiebreaker Total Earnings):`);
  result.standings.forEach((s, idx) => {
    console.log(
      `  ${idx + 1}. ${s.name.padEnd(13)} ${s.preset.padEnd(20)} Wins: ${String(s.wins).padStart(2)} | Earnings: $${String(s.earnings).padStart(6)} | Kills: ${String(s.kills).padStart(3)} | Dmg: ${s.damage}`,
    );
  });
  console.log(`\nMatch Champion: ${result.standings[0].name} (${result.standings[0].wins} wins, $${result.standings[0].earnings})`);
}
