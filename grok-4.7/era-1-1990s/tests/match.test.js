import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch, playMatchHeadless, startRound } from "../src/sim/match.js";
import { WEAPONS, ITEMS } from "../src/sim/constants.js";

describe("match rules", () => {
  it("starts a round with living tanks on terrain", () => {
    const state = createMatch({
      seed: "alpha",
      rounds: 2,
      players: [
        { name: "A", type: "cpu", intel: 3, skill: 3, aggression: 3 },
        { name: "B", type: "cpu", intel: 3, skill: 3, aggression: 3 },
      ],
    });
    startRound(state);
    assert.equal(state.round, 1);
    assert.equal(state.tanks.length, 2);
    assert.ok(state.tanks.every((t) => t.alive && t.hp === 100));
    assert.ok(state.terrain);
  });

  it("includes all 14 weapons and required shop items", () => {
    assert.equal(WEAPONS.length, 14);
    const ids = ITEMS.map((i) => i.id);
    for (const need of ["shield_light", "shield_medium", "shield_heavy", "deflector", "parachute", "fuel", "repair", "tracer", "autodefense"]) {
      assert.ok(ids.includes(need), need);
    }
  });

  it("plays a short CPU match without soft-lock", () => {
    const result = playMatchHeadless({
      seed: "short",
      rounds: 2,
      walls: "bounce",
      terrain: "canyons",
      players: Array.from({ length: 4 }, (_, i) => ({
        name: `CPU${i}`,
        type: "cpu",
        intel: 3,
        skill: 3,
        aggression: 3,
      })),
    });
    assert.equal(result.state.matchOver, true);
    assert.ok(result.turns > 0);
    assert.ok(result.winner);
  });
});
