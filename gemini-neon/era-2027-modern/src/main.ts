import './ui/modern.css';
import { runHeadlessSimulation } from './sim/headless';
import { TankWarsModernApp } from './ui/app';

const appEl = document.getElementById('app');
if (!appEl) {
  throw new Error('Root #app element not found');
}

const params = new URLSearchParams(window.location.search);
if (params.get('sim') === '1') {
  const seed = params.get('seed') ?? '2027';
  const rounds = Math.max(1, parseInt(params.get('rounds') ?? '50', 10) || 50);
  const result = runHeadlessSimulation(seed, rounds);
  appEl.innerHTML = `
    <div style="padding:24px;font-family:var(--font-mono);color:#e2e8f0;background:#090d16;height:100%;overflow:auto">
      <h2>Tank Wars Evolution (2027) — Browser Headless Simulation</h2>
      <p>Seed: ${result.seed} | Rounds: ${result.rounds} | Total Turns: ${result.totalTurns} | Avg CPU Turn: ${result.avgTurnTimeMs.toFixed(3)} ms | Wall Time: ${result.totalElapsedMs.toFixed(1)} ms</p>
      <pre>${result.standings
        .map(
          (s, i) =>
            `${i + 1}. ${s.name.padEnd(13)} ${s.preset.padEnd(22)} Wins: ${String(s.wins).padStart(2)} | Earnings: $${String(s.earnings).padStart(6)} | Kills: ${String(s.kills).padStart(3)} | Dmg: ${s.damage}`,
        )
        .join('\n')}</pre>
    </div>
  `;
} else {
  new TankWarsModernApp(appEl);
}
