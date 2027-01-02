import { runSim, formatSim } from '../src/core/sim.js';

const opts = {};
for (const arg of process.argv.slice(2)) {
  const [k, v] = arg.replace(/^--/, '').split('=');
  if (v !== undefined) opts[k] = ['rounds', 'players'].includes(k) ? Number(v) : v;
}
try {
  const r = runSim(opts);
  console.log(opts.json ? JSON.stringify(r, null, 2) : formatSim(r));
} catch (e) {
  console.error('SIM FAILED:', e.stack || e);
  process.exit(1);
}
