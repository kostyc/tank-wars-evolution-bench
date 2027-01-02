import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain, generateTerrain, spawnPoints } from '../src/core/terrain.js';
import { Rng } from '../src/core/rng.js';

test('craters remove a disc of dirt', () => {
  const t = Terrain.flat(300);
  const before = t.count();
  const removed = t.carve(200, 300, 20);
  assert.equal(before - t.count(), removed);
  assert.ok(Math.abs(removed - (Math.PI * 400) / 2) < 60);
  assert.equal(t.surface(200), 321);
  assert.equal(t.surface(100), 300);
});

test('unsupported dirt above a buried blast falls', () => {
  const t = Terrain.flat(200);
  t.carve(300, 300, 10);
  assert.ok(t.surface(300) > 215);
  for (let y = t.surface(300); y < t.h; y++) assert.ok(t.solid(300, y));
});

test('tunnels stay open but detached chunks fall', () => {
  const t = Terrain.flat(200);
  t.carve(300, 260, 6, false);
  assert.equal(t.dropFloating(250, 350), false);
  assert.ok(!t.solid(300, 260) && t.solid(300, 220));
  // Island of dirt floating in the sky.
  for (let x = 100; x < 110; x++) for (let y = 100; y < 105; y++) t.cells[y * t.w + x] = 1;
  t.touch(100, 110);
  assert.equal(t.dropFloating(90, 120), true);
  assert.equal(t.surface(105), 195);
});

test('dirt bombs add a mound', () => {
  const t = Terrain.flat(300);
  const n = t.count();
  assert.equal(t.addDirt(300, 300, 30), t.count() - n);
  assert.ok(t.surface(300) < 270);
});

test('every terrain type generates valid, seeded spawns', () => {
  for (const kind of ['hills', 'mountains', 'canyons', 'islands']) {
    for (let seed = 0; seed < 10; seed++) {
      const a = generateTerrain(kind, new Rng(seed), 8), b = generateTerrain(kind, new Rng(seed), 8);
      assert.deepEqual(a.top, b.top);
      const xs = spawnPoints(a, 8, new Rng(seed));
      assert.equal(xs.length, 8);
      for (const x of xs) {
        assert.ok(x > 0 && x < 640);
        if (a.water !== null) assert.ok(a.surface(x) < a.water, 'spawn above water');
      }
      const sorted = xs.slice().sort((p, q) => p - q);
      for (let i = 1; i < 8; i++) assert.ok(sorted[i] - sorted[i - 1] >= 14);
    }
  }
});
