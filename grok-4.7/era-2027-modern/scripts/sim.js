import { playMatchHeadless } from "../src/sim/match.js";

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const seed = arg("seed", "1990");
const rounds = Number(arg("rounds", "50"));
const players = Array.from({ length: 8 }, (_, i) => ({
  name: `CPU${i + 1}`,
  type: "cpu",
  intel: 1 + (i % 5),
  skill: 1 + (i % 5),
  aggression: 1 + ((i + 2) % 5),
}));

const result = playMatchHeadless({
  seed,
  rounds,
  walls: "random",
  terrain: "random",
  timer: 0,
  players,
});

console.log(`SIM seed=${seed} rounds=${rounds} players=8`);
console.log(`winner=${result.winner.name} wins=${result.winner.wins} earnings=${result.winner.earnings}`);
console.log(`turns=${result.turns} elapsedMs=${result.elapsedMs.toFixed(1)} avgTurnMs=${result.avgTurnMs.toFixed(2)}`);
for (const p of result.ranking) {
  console.log(`  ${p.name} wins=${p.wins} earnings=${p.earnings} kills=${p.kills} money=${p.money}`);
}
if (!result.state.matchOver) {
  console.error("SIM FAIL: match did not finish");
  process.exit(1);
}
console.log("SIM OK");
