import { describe, expect, it } from "vitest";
import { fireVelocity, predictImpactX, stepProjectile } from "../src/core/physics.js";

describe("projectile physics", () => {
  it("fires with gravity arc", () => {
    const { vx, vy } = fireVelocity(45, 50);
    expect(vx).toBeGreaterThan(0);
    expect(vy).toBeLessThan(0);
    const p = { x: 100, y: 100, vx, vy };
    let maxVy = vy;
    for (let i = 0; i < 40; i++) {
      stepProjectile(p, 0);
      maxVy = Math.max(maxVy, p.vy);
    }
    expect(maxVy).toBeGreaterThan(vy);
  });

  it("wind shifts horizontal motion", () => {
    const calm = { x: 0, y: 0, vx: 5, vy: 0 };
    const windy = { x: 0, y: 0, vx: 5, vy: 0 };
    for (let i = 0; i < 100; i++) {
      stepProjectile(calm, 0);
      stepProjectile(windy, 10);
    }
    expect(windy.x).toBeGreaterThan(calm.x);
  });

  it("predictImpactX lands on flat ground", () => {
    const flat = () => 200;
    const ix = predictImpactX(100, 100, 60, 70, flat);
    expect(ix).not.toBeNull();
    expect(ix!).toBeGreaterThan(100);
  });
});