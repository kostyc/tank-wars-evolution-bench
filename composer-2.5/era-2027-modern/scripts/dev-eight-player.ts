/** Runs 10-round 8-player mixed match headlessly (dev QA). */
import { GameEngine } from "../src/core/game-engine.js";
import { CPU_PRESETS } from "../src/core/constants.js";
import { cpuShop, runCpuTurn } from "../src/ai/cpu.js";
import { SeededRng } from "../src/core/rng.js";
import type { MatchSettings } from "../src/core/types.js";

const settings: MatchSettings = {
  seed: "dev-eight-bench",
  rounds: 10,
  players: [
    { name: "Human", color: "#55ff55", type: "human" },
    ...Array.from({ length: 7 }, (_, i) => ({
      name: `CPU ${i + 2}`,
      color: `hsl(${i * 50},70%,50%)`,
      type: "cpu" as const,
      cpu: CPU_PRESETS[i % 5],
    })),
  ],
  wall: "random",
  terrain: "random",
  turnTimer: 0,
  shieldUsesTurn: true,
};

const rng = new SeededRng(settings.seed);
const engine = new GameEngine(settings);
let safety = 0;

while (engine.phase !== "matchEnd" && safety < 80000) {
  safety++;
  if (engine.phase === "shop") {
    if (!engine.shopQueue.length) engine.startShop();
    while (engine.phase === "shop") {
      const id = engine.shopQueue[engine.shopIndex];
      const t = engine.tanks[id];
      if (t.type === "human") engine.advanceShop();
      else {
        cpuShop(engine, t, rng);
        engine.advanceShop();
      }
    }
    continue;
  }
  if (engine.phase === "firing") {
    engine.resolveFiring(4000);
    continue;
  }
  if (engine.phase === "aim") {
    const t = engine.currentTank();
    if (t.type === "cpu") runCpuTurn(engine);
    else {
      t.angle = 45 + (t.id % 3) * 10;
      engine.setPower(55);
      engine.fire(false);
    }
    engine.resolveFiring(4000);
    if (engine.tanks.filter((x) => x.alive).length <= 1) engine.checkRoundEnd();
  }
}

const w = engine.matchWinner();
console.log(
  `DEV 8-player complete: winner=${w?.name} rounds=${engine.round} safety=${safety}`,
);
if (safety >= 200000) process.exit(1);