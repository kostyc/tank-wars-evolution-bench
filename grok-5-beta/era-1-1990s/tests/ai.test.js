import test from 'node:test';
import assert from 'node:assert/strict';
import { aim, chooseTarget, chooseWeapon, remember } from '../src/core/ai.js';
import { generateTerrain, spawnPoints } from '../src/core/terrain.js';
import { Rng } from '../src/core/rng.js';
import { PRESETS, presetName } from '../src/core/data.js';
import { Match, defaultSetup } from '../src/core/match.js';
import { battle } from './helpers.js';

function hitRate(int, wind = 0, n = 40) {
  const rng = new Rng(42);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const terrain = generateTerrain('hills', rng, 2);
    const xs = spawnPoints(terrain, 2, rng);
    xs.forEach((x) => terrain.flatten(x, 8));
    const b = battle(xs, { terrain, wind: wind ? rng.int(-wind, wind) : 0, extra: [{ int }] });
    const [me, t] = b.tanks;
    const s = aim(b, me, t, rng, 'shell');
    b.setAngle(s.a); b.setPower(s.p); b.fire(); b.resolve();
    if (t.hp < 100) hits++;
  }
  return hits / n;
}

test('intelligence 5 hits a still target at least 70% in calm wind', () => {
  const r = hitRate(5);
  assert.ok(r >= 0.7, `hit rate ${r}`);
});

test('intelligence 5 compensates for wind and beats intelligence 1', () => {
  const hi = hitRate(5, 10), lo = hitRate(1, 10);
  assert.ok(hi >= 0.7, `hit rate ${hi}`);
  assert.ok(lo < 0.3 && hi > lo);
});

test('intelligence 3 corrects from its own miss', () => {
  const b = battle([100, 450], { extra: [{ int: 3 }] });
  const [me, t] = b.tanks;
  b.lastShot = { impact: { x: 350, y: 300 } };
  remember(b, me, { target: t, a: 60, p: 50 });
  assert.ok(aim(b, me, t, new Rng(1), 'shell').p > 55);
});

test('aggression drives target choice', () => {
  const mk = (agg) => battle([100, 180, 500, 600], { extra: [{ agg }] });
  let b = mk(1);
  b.tanks[3].p.wins = 5; b.tanks[2].hp = 10; b.tanks[0].lastHitBy = 2;
  assert.equal(chooseTarget(b, b.tanks[0], new Rng(1)).id, 1);
  b = mk(5); b.tanks[3].p.wins = 5;
  assert.equal(chooseTarget(b, b.tanks[0], new Rng(1)).id, 3);
  b = mk(5); b.tanks[2].hp = 15;
  assert.equal(chooseTarget(b, b.tanks[0], new Rng(1)).id, 2);
  b = mk(5); b.tanks[0].lastHitBy = 3;
  assert.equal(chooseTarget(b, b.tanks[0], new Rng(1)).id, 3);
});

test('skilled CPU picks weapons for the situation', () => {
  const inv = () => ({ heavy: 3, nuke: 1, railgun: 1 });
  let b = battle([100, 500], { extra: [{ skill: 5, inv: inv() }] });
  b.tanks[1].shield = { id: 'shield3', hp: 100 };
  assert.equal(chooseWeapon(b, b.tanks[0], b.tanks[1], new Rng(1)), 'nuke');
  b.tanks[1].shield = null; b.tanks[1].hp = 20;
  assert.equal(chooseWeapon(b, b.tanks[0], b.tanks[1], new Rng(1)), 'shell');
  b = battle([100, 140], { extra: [{ skill: 5, inv: inv() }] });
  assert.equal(chooseWeapon(b, b.tanks[0], b.tanks[1], new Rng(1)), 'railgun');
});

test('skilled CPU buys defense and saves money', () => {
  const m = new Match(defaultSetup());
  const p = m.players[1];
  Object.assign(p, { skill: 5, money: 2500 });
  m.cpuBuy(p);
  assert.ok(p.inv.shield2 >= 1);
  assert.ok(p.money >= 800);
});

test('five presets with the required values', () => {
  assert.deepEqual(PRESETS.map((p) => `${p.int}/${p.skill}/${p.agg}`), ['1/1/1', '2/2/3', '3/3/3', '4/4/4', '5/5/5']);
  assert.equal(presetName({ int: 1, skill: 5, agg: 2 }), 'Custom');
});
