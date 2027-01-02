import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, defaultSetup, normalizeSetup, rank } from '../src/core/match.js';
import { runSim, formatSim } from '../src/core/sim.js';
import { ECON } from '../src/core/data.js';
import { PALETTE_SIZE } from '../src/ui/gfx.js';
import { GLYPHS } from '../src/ui/font.js';
import { HELP } from '../src/ui/help.js';

test('setup limits', () => {
  assert.equal(defaultSetup().rounds, 10);
  const s = normalizeSetup({ rounds: 99, count: 1, timer: 7 });
  assert.deepEqual([s.rounds, s.count, s.timer], [20, 2, 0]);
});

test('round end pays the winner, interest, and orders the shop', () => {
  const m = new Match(defaultSetup());
  const b = m.startRound();
  b.tanks.forEach((t, i) => { t.alive = i === 2; });
  b.checkOver();
  m.endRound();
  assert.deepEqual(m.shopQueue.map((p) => p.id), [2, 3, 0, 1]);
  assert.equal(m.players[2].wins, 1);
  assert.equal(m.players[2].money, (ECON.start + ECON.win) * 1.05);
  assert.ok(m.buy(m.players[2], 'heavy'));
  assert.ok(!m.buy(m.players[0], 'nuke'));
  m.next();
  assert.equal(m.battle.ammo(m.battle.tanks[2], 'heavy'), 5);
});

test('ties go to total earnings', () => {
  const r = rank([{ id: 0, wins: 2, earned: 10 }, { id: 1, wins: 2, earned: 50 }, { id: 2, wins: 3, earned: 0 }]);
  assert.deepEqual(r.map((p) => p.id), [2, 1, 0]);
});

test('same seed reproduces the whole simulation', () => {
  const a = runSim({ seed: 'abc', rounds: 4 }), b = runSim({ seed: 'abc', rounds: 4 });
  assert.deepEqual(a.history, b.history);
  assert.deepEqual(a.table, b.table);
  assert.match(formatSim(a), /Average turn time/);
});

test('presentation stays within 256 colours and the bitmap font', () => {
  assert.ok(PALETTE_SIZE <= 256);
  for (const g of Object.values(GLYPHS)) assert.ok(g.every((r) => r >= 0 && r < 32));
  for (const page of HELP) for (const line of page.lines) {
    assert.ok(line.length <= 86, line);
    for (const ch of line.toUpperCase()) assert.ok(ch === ' ' || GLYPHS[ch], `missing glyph ${ch}`);
  }
});
