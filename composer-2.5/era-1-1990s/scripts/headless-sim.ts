import { GameEngine } from "../src/core/game-engine.js";
import { CPU_PRESETS } from "../src/core/constants.js";
import { cpuShop, runCpuTurn } from "../src/ai/cpu.js";
import { SeededRng } from "../src/core/rng.js";
import type { MatchSettings } from "../src/core/types.js";

const args = process.argv.slice(2);
let seed = "bench-seed";
let rounds = 50;

for (const a of args) {
  if (a.startsWith("--seed=")) seed = a.slice(7);
  if (a.startsWith("--rounds=")) rounds = parseInt(a.slice(9), 10);
}

const urlParams = typeof process !== "undefined" ? "" : "";
void urlParams;

const settings: MatchSettings = {
  seed,
  rounds,
  players: Array.from({ length: 8 }, (_, i) => ({
    name: `CPU ${i + 1}`,
    color: `hsl(${i * 45},70%,50%)`,
    type: "cpu",
    cpu: CPU_PRESETS[2],
  })),
  wall: "bounce",
  terrain: "rolling",
  turnTimer: 0,
  shieldUsesTurn: true,
};

const rng = new SeededRng(seed);
let turnTimes: number[] = [];
const t0 = performance.now();

function stepShop(engine: GameEngine): void {
  while (engine.phase === "shop") {
    const id = engine.shopQueue[engine.shopIndex];
    cpuShop(engine, engine.tanks[id], rng);
    engine.advanceShop();
  }
}

function runSim(): void {
  const engine = new GameEngine(settings);
  let safety = 0;
  const maxSteps = 500_000;

  while (engine.phase !== "matchEnd" && safety < maxSteps) {
    safety++;
    if (engine.phase === "shop") {
      if (engine.shopQueue.length === 0) engine.startShop();
      stepShop(engine);
      continue;
    }
    if (engine.phase === "roundEnd") continue;
    if (engine.phase === "firing") {
      if (!engine.resolveFiring(4000)) {
        console.error("Soft-lock recovered in firing phase");
      }
      continue;
    }
    if (engine.phase === "aim") {
      const alive = engine.tanks.filter((t) => t.alive);
      if (alive.length <= 1) {
        engine.checkRoundEnd();
        continue;
      }
      const turnStart = performance.now();
      runCpuTurn(engine);
      if (!engine.resolveFiring(2000)) {
        console.error("Soft-lock in firing phase");
        process.exit(1);
      }
      turnTimes.push(performance.now() - turnStart);
    }
  }

  if (safety >= maxSteps) {
    console.error("Max steps exceeded");
    process.exit(1);
  }

  const winner = engine.matchWinner();
  const elapsed = performance.now() - t0;
  const avgTurn =
    turnTimes.length > 0
      ? turnTimes.reduce((a, b) => a + b, 0) / turnTimes.length
      : 0;

  console.log("=== Headless sim complete ===");
  console.log(`Seed: ${seed}`);
  console.log(`Rounds: ${rounds}`);
  console.log(
    `Match winner: ${winner?.name ?? "none"} (wins=${winner?.roundWins}, earnings=${winner?.totalEarnings})`,
  );
  console.log(`Round wins: ${engine.tanks.map((t) => `${t.name}:${t.roundWins}`).join(", ")}`);
  console.log(`Total turns: ${turnTimes.length}`);
  console.log(`Average turn time: ${avgTurn.toFixed(3)} ms`);
  console.log(`Wall time: ${elapsed.toFixed(1)} ms`);
}

runSim();