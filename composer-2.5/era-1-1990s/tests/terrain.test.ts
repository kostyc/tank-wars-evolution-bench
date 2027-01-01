import { describe, expect, it } from "vitest";
import { Terrain } from "../src/core/terrain.js";
import { SeededRng } from "../src/core/rng.js";

describe("terrain destruction", () => {
  it("crater lowers surface", () => {
    const t = Terrain.generate("rolling", new SeededRng("t1"));
    const x = 200;
    const before = t.height[x];
    t.crater(x, before - 5, 20, 10);
    expect(t.height[x]).not.toBe(before);
  });

  it("dirt bomb raises terrain", () => {
    const t = Terrain.generate("rolling", new SeededRng("t2"));
    const before = t.height[300];
    t.addMound(300, 20);
    expect(t.height[300]).toBeLessThan(before);
  });
});