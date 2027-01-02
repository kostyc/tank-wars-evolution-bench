import test from 'node:test';
import assert from 'node:assert/strict';
import { launchVelocity, stepShell, predict, newWind, driftWind } from '../src/core/physics.js';
import { PHYS } from '../src/core/data.js';
import { Terrain } from '../src/core/terrain.js';
import { Rng } from '../src/core/rng.js';

const tank = { x: 100, y: 300, alive: true };
const flat = Terrain.flat(300);

test('launch velocity follows angle and power', () => {
  const v = launchVelocity(90, 100);
  assert.ok(Math.abs(v.vx) < 1e-9);
  assert.equal(v.vy, -PHYS.maxSpeed);
  assert.ok(Math.abs(launchVelocity(0, 50).vx - PHYS.maxSpeed / 2) < 1e-9);
  assert.ok(launchVelocity(180, 50).vx < 0);
});

test('gravity accelerates shells downward', () => {
  const s = { x: 100, y: 100, vx: 0, vy: 0, t: 0 };
  for (let i = 0; i < 60; i++) stepShell(s, 0, 'open');
  assert.ok(Math.abs(s.vy - PHYS.gravity) < 1e-6);
  assert.ok(Math.abs(s.y - 100 - PHYS.gravity / 2) < 3);
});

test('range matches the ballistic formula and grows with power', () => {
  const r = predict(flat, [], tank, 45, 50, 0, 'open', { dt: PHYS.dt });
  const v = PHYS.maxSpeed / 2;
  assert.ok(Math.abs(r.x - 100 - (v * v) / PHYS.gravity) < 25);
  assert.ok(predict(flat, [], tank, 45, 60, 0, 'open').x > r.x);
});

test('wind pushes shells along its direction', () => {
  const at = (w) => predict(flat, [], tank, 60, 55, w, 'open').x;
  assert.ok(at(8) > at(0) + 20);
  assert.ok(at(-8) < at(0) - 20);
});

test('wind stays in range and drifts gradually', () => {
  const rng = new Rng(9);
  let w = newWind(rng);
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const n = driftWind(w, rng);
    assert.ok(Math.abs(n - w) <= PHYS.windDrift);
    assert.ok(Math.abs(n) <= PHYS.maxWind);
    seen.add(n);
    w = n;
  }
  assert.ok(seen.size > 5);
});

test('wall modes', () => {
  const mk = () => ({ x: 639, y: 100, vx: 200, vy: 0, t: 0 });
  let s = mk();
  assert.equal(stepShell(s, 0, 'open'), 'out');
  s = mk();
  assert.equal(stepShell(s, 0, 'wrap'), 'fly');
  assert.ok(s.x < 10);
  s = mk();
  assert.equal(stepShell(s, 0, 'bounce'), 'fly');
  assert.ok(s.vx < 0 && s.x < 640);
  s = mk();
  assert.equal(stepShell(s, 0, 'concrete'), 'wall');
});
