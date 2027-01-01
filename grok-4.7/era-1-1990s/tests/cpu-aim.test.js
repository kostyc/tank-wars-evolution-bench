import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch, fireCurrent, startRound } from "../src/sim/match.js";
import { solveAim } from "../src/sim/cpu.js";
import { createRng } from "../src/sim/rng.js";

function stillDuel(seed) {
  const state = createMatch({
    seed: String(seed),
    rounds: 1,
    walls: "open",
    terrain: "rolling",
    timer: 0,
    players: [
      { name: "ACE", type: "cpu", intel: 5, skill: 5, aggression: 1 },
      { name: "DUMMY", type: "human", intel: 1, skill: 1, aggression: 1 },
    ],
  });
  startRound(state);
  state.wind = 0;
  const shooter = state.tanks[0];
  const target = state.tanks[1];
  target.type = "human";
  state.current = 0;
  const rng = createRng(1000 + seed);
  const aim = solveAim(state, shooter, target, "shell", rng, 5);
  shooter.angle = aim.angle;
  shooter.power = aim.power;
  shooter.weaponId = "shell";
  const hpBefore = target.hp;
  fireCurrent(state, false);
  const hit = target.hp < hpBefore || !target.alive;
  return hit;
}

describe("CPU aiming", () => {
  it("Intelligence 5 hits a still target at least 70% of the time in calm wind", () => {
    let hits = 0;
    const trials = 40;
    for (let i = 0; i < trials; i++) {
      if (stillDuel(200 + i)) hits += 1;
    }
    const rate = hits / trials;
    assert.ok(rate >= 0.7, `hit rate ${rate} (${hits}/${trials}) is below 70%`);
  });
});
