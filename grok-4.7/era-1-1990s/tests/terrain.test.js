import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "../src/sim/rng.js";
import {
  carveCircle,
  countSolid,
  generateTerrain,
  isSolid,
  settleDirt,
  surfaceY,
} from "../src/sim/terrain.js";

describe("terrain destruction", () => {
  it("generates solid ground for rolling hills", () => {
    const t = generateTerrain(createRng(42), "rolling");
    assert.ok(countSolid(t) > 1000);
    const mid = surfaceY(t, 320);
    assert.ok(mid > 20 && mid < 390);
    assert.equal(isSolid(t, 320, mid), true);
    assert.equal(isSolid(t, 320, mid - 2), false);
  });

  it("same seed builds the same heightmap", () => {
    const a = generateTerrain(createRng(7), "mountains");
    const b = generateTerrain(createRng(7), "mountains");
    assert.equal(surfaceY(a, 100), surfaceY(b, 100));
    assert.equal(surfaceY(a, 400), surfaceY(b, 400));
    assert.equal(countSolid(a), countSolid(b));
  });

  it("carves a crater and removes dirt", () => {
    const t = generateTerrain(createRng(3), "rolling");
    const before = countSolid(t);
    const y = surfaceY(t, 200);
    const removed = carveCircle(t, 200, y, 16);
    assert.ok(removed > 20);
    assert.ok(countSolid(t) < before);
    assert.equal(isSolid(t, 200, y), false);
  });

  it("drops unsupported dirt after a tunnel", () => {
    const t = generateTerrain(createRng(9), "rolling");
    const x = 250;
    const top = surfaceY(t, x);
    for (let y = top + 12; y < top + 20; y++) {
      t.solid[y * t.w + x] = 0;
    }
    const floating = top + 4;
    assert.equal(isSolid(t, x, floating), true);
    settleDirt(t);
    assert.equal(isSolid(t, x, t.h - 1), true);
    const newTop = surfaceY(t, x);
    assert.ok(newTop >= top);
  });

  it("islands have a waterline", () => {
    const t = generateTerrain(createRng(11), "islands");
    assert.ok(t.waterline != null);
    assert.equal(t.type, "islands");
  });
});
