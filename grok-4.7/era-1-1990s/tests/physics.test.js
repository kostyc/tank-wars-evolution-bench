import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GRAVITY, TICK, WIND_ACCEL } from "../src/sim/constants.js";
import { angleToVel, applyWalls, powerToSpeed, predictArc, stepProjectile } from "../src/sim/physics.js";

describe("projectile physics", () => {
  it("maps power to speed linearly", () => {
    assert.equal(powerToSpeed(0), 0);
    assert.ok(powerToSpeed(100) > powerToSpeed(50));
    assert.equal(powerToSpeed(50) * 2, powerToSpeed(100));
  });

  it("launches upward at 90 degrees", () => {
    const v = angleToVel(90, 50);
    assert.ok(Math.abs(v.vx) < 1e-9);
    assert.ok(v.vy < 0);
  });

  it("launches left at 180 degrees", () => {
    const v = angleToVel(180, 40);
    assert.ok(v.vx < 0);
    assert.ok(Math.abs(v.vy) < 1e-6);
  });

  it("falls under gravity with no wind", () => {
    const p = { x: 100, y: 50, vx: 40, vy: -80, age: 0 };
    const y0 = p.y;
    for (let i = 0; i < 30; i++) stepProjectile(p, 0, TICK);
    assert.ok(p.x > 100);
    assert.ok(p.vy > -80);
    assert.ok(p.age > 0);
    const expectedVy = -80 + GRAVITY * TICK * 30;
    assert.ok(Math.abs(p.vy - expectedVy) < 1e-6);
    assert.ok(p.y !== y0);
  });

  it("draws a ballistic arc that rises then falls", () => {
    const pts = predictArc(80, 200, 50, 70, 0, 200);
    const minY = Math.min(...pts.map((p) => p.y));
    assert.ok(minY < 200);
    assert.ok(pts[pts.length - 1].y > minY);
    assert.ok(pts[pts.length - 1].x > 80);
  });

  it("open walls let shells leave the map", () => {
    const p = { x: -20, y: 10, vx: -10, vy: 0 };
    assert.equal(applyWalls(p, "open"), "gone");
  });

  it("wrap walls move the shell to the other side", () => {
    const p = { x: -2, y: 40, vx: -10, vy: 0 };
    assert.equal(applyWalls(p, "wrap"), "fly");
    assert.ok(p.x > 600);
  });

  it("bounce walls reverse horizontal velocity", () => {
    const p = { x: -1, y: 40, vx: -30, vy: 0 };
    assert.equal(applyWalls(p, "bounce"), "fly");
    assert.ok(p.vx > 0);
  });

  it("concrete walls detonate the shell", () => {
    const p = { x: -1, y: 40, vx: -10, vy: 0 };
    assert.equal(applyWalls(p, "concrete"), "detonate");
  });
});

describe("wind", () => {
  it("accelerates the shell in the wind direction", () => {
    const calm = { x: 100, y: 80, vx: 20, vy: -40, age: 0 };
    const windy = { x: 100, y: 80, vx: 20, vy: -40, age: 0 };
    for (let i = 0; i < 60; i++) {
      stepProjectile(calm, 0, TICK);
      stepProjectile(windy, 3, TICK);
    }
    assert.ok(windy.x > calm.x);
    assert.ok(windy.vx > calm.vx);
    const expected = 20 + 3 * WIND_ACCEL * TICK * 60;
    assert.ok(Math.abs(windy.vx - expected) < 1e-6);
  });

  it("negative wind pushes the shell left", () => {
    const p = { x: 200, y: 80, vx: 0, vy: -10, age: 0 };
    for (let i = 0; i < 40; i++) stepProjectile(p, -4, TICK);
    assert.ok(p.x < 200);
    assert.ok(p.vx < 0);
  });
});
