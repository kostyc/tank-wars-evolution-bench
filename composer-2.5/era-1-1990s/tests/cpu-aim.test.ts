import { describe, expect, it } from "vitest";
import { aimAtTarget, predictImpactX } from "../src/core/physics.js";

describe("CPU aiming intelligence 5", () => {
  it("hits still target at least 70% in calm wind", () => {
    const flat = () => 300;
    let hits = 0;
    const trials = 100;
    for (let i = 0; i < trials; i++) {
      const x0 = 80;
      const tx = 400;
      const aim = aimAtTarget(x0, 280, tx, flat, 2);
      if (!aim) continue;
      const ix = predictImpactX(x0, 280, aim.angle, aim.power, flat);
      if (ix !== null && Math.abs(ix - tx) < 25) hits++;
    }
    expect(hits / trials).toBeGreaterThanOrEqual(0.7);
  });
});