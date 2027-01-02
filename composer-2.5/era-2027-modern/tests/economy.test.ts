import { describe, expect, it } from "vitest";
import { applyInterest, damageReward, ECONOMY } from "../src/core/economy.js";

describe("money tables", () => {
  it("rewards damage to enemies", () => {
    expect(damageReward(10, false, false)).toBe(Math.round(10 * ECONOMY.damagePerHp));
  });

  it("penalizes self damage", () => {
    const self = damageReward(10, true, false);
    expect(self).toBeLessThan(0);
  });

  it("applies interest between rounds", () => {
    expect(applyInterest(100)).toBeGreaterThan(100);
  });
});