import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, BY_ID } from '../src/core/data.js';
import { Terrain } from '../src/core/terrain.js';
import { battle, drop, events } from './helpers.js';

const slope = () => Terrain.fromHeights(Array.from({ length: 640 }, (_, x) => 150 + x * 0.3));

test('every weapon fires and resolves on every wall type', () => {
  for (const walls of ['open', 'wrap', 'bounce', 'concrete']) for (const w of WEAPONS) {
    const b = battle([100, 250, 500], { walls, wind: 5 });
    b.tank.p.inv[w.id] = 2;
    b.setWeapon(w.id); b.setAngle(40); b.setPower(60);
    assert.ok(b.fire());
    b.resolve();
    if (w.id !== 'shell') assert.equal(b.tanks[0].p.inv[w.id], 1);
  }
});

test('nuke flashes the screen', () => {
  const b = battle([60, 400]);
  drop(b, 'nuke', 400); b.resolve();
  assert.equal(events(b, 'flash').length, 1);
  assert.ok(!b.tanks[1].alive);
});

test('splitter makes 5 warheads at the apex', () => {
  const b = battle([60, 600]);
  b.tank.p.inv.splitter = 1; b.setWeapon('splitter'); b.setAngle(60); b.setPower(50); b.fire();
  while (!events(b, 'split').length) b.step();
  assert.equal(b.shells.length, 5);
  b.resolve();
  assert.equal(events(b, 'explode').length, 5);
});

test('cluster bomb releases 8 bomblets', () => {
  const b = battle([60, 600]);
  drop(b, 'cluster', 300);
  while (b.shells.length < 2) b.step();
  assert.equal(b.shells.length, 8);
});

test('roller rolls downhill into a tank', () => {
  const b = battle([60, 400], { terrain: slope() });
  drop(b, 'roller', 300); b.resolve();
  assert.ok(b.tanks[1].hp < 100);
});

test('roller on flat ground explodes where it stops', () => {
  const b = battle([60, 600]);
  drop(b, 'roller', 300); b.resolve();
  assert.ok(Math.abs(events(b, 'explode')[0].x - 300) < 3);
});

test('bouncer explodes three times', () => {
  const b = battle([60, 620]);
  const s = drop(b, 'bouncer', 250); s.vx = 80;
  b.resolve();
  const ex = events(b, 'explode');
  assert.equal(ex.length, 3);
  assert.ok(ex[2].x > ex[0].x);
});

test('digger tunnels forward before detonating', () => {
  const b = battle([60, 620], { terrain: Terrain.flat(250) });
  const s = drop(b, 'digger', 250); s.vx = 100;
  b.resolve();
  const e = events(b, 'explode')[0];
  assert.ok(e.x > 290 && e.y > 250);
});

test('dirt bomb buries without damage', () => {
  const b = battle([60, 400]);
  drop(b, 'dirt', 400); b.resolve();
  assert.equal(b.tanks[1].hp, 100);
  assert.ok(b.buried(b.tanks[1]));
});

test('napalm flows downhill and burns over time', () => {
  const b = battle([60, 360], { terrain: slope() });
  drop(b, 'napalm', 320); b.resolve();
  assert.ok(events(b, 'damage').filter((e) => e.tank === 1).length > 2);
});

test('railgun pierces exactly one tank and has short range', () => {
  const b = battle([100, 160, 220, 280]);
  b.tank.p.inv.railgun = 1; b.setWeapon('railgun'); b.setAngle(0); b.fire();
  assert.deepEqual(b.tanks.map((t) => t.hp), [100, 40, 40, 100]);
  const c = battle([100, 100 + BY_ID.railgun.range + 60], { wind: 10 });
  c.tank.p.inv.railgun = 1; c.setWeapon('railgun'); c.setAngle(0); c.fire();
  assert.equal(c.tanks[1].hp, 100);
});

test('homing missile steers toward a nearby enemy', () => {
  const land = (id) => {
    const b = battle([60, 400]);
    const s = drop(b, id, 300);
    Object.assign(s, { y: 180, vx: 60, vy: 20 });
    b.resolve();
    return b.lastShot.impact.x;
  };
  assert.ok(Math.abs(land('homing') - 400) < Math.abs(land('shell') - 400));
});

test('earthquake moves and drops nearby tanks', () => {
  const b = battle([60, 400]);
  drop(b, 'quake', 370); b.resolve();
  const t = b.tanks[1];
  assert.notEqual(t.x, 400);
  assert.ok(t.y > 300 && t.hp < 100);
});
