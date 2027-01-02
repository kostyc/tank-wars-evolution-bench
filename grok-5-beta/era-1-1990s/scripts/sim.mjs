#!/usr/bin/env node
// Usage: npm run sim -- --seed=1990 --rounds=50
import { runSim, formatSim } from '../src/core/sim.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const r = runSim({
  seed: args.seed || '1990',
  rounds: Number(args.rounds || 50),
  players: Number(args.players || 8),
  walls: args.walls || 'random',
  terrain: args.terrain || 'random',
  log: args.quiet ? undefined : (l) => console.log(l),
});
console.log('\n' + formatSim(r));
