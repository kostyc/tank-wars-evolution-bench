import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MONEY } from "../src/sim/constants.js";
import { blastDamage, fallDamageAmount } from "../src/sim/damage.js";
import {
  applyDamageMoney,
  applyInterest,
  applyKillMoney,
  applyRoundWin,
  damagePayout,
  interestOn,
  rankPlayers,
  selfDamagePenalty,
} from "../src/sim/money.js";

describe("damage table", () => {
  it("does full damage at the center and none outside the radius", () => {
    assert.equal(blastDamage(0, 14, 38), 38);
    assert.equal(blastDamage(14, 14, 38), 0);
    assert.equal(blastDamage(20, 14, 38), 0);
  });

  it("falls off with distance", () => {
    const near = blastDamage(2, 20, 40);
    const far = blastDamage(15, 20, 40);
    assert.ok(near > far);
    assert.ok(far > 0);
  });

  it("ignores short falls and scales longer ones", () => {
    assert.equal(fallDamageAmount(4), 0);
    assert.ok(fallDamageAmount(30) > fallDamageAmount(16));
  });
});

describe("money table", () => {
  it("pays per damage point", () => {
    assert.equal(damagePayout(10), 10 * MONEY.perDamage);
    assert.equal(damagePayout(0), 0);
  });

  it("awards kill and round-win bonuses", () => {
    const a = { id: 0, money: 0, earnings: 0, kills: 0, wins: 0 };
    const b = { id: 1, money: 0, earnings: 0, kills: 0, wins: 0 };
    applyKillMoney(a, b);
    assert.equal(a.money, MONEY.killBonus);
    applyRoundWin(a);
    assert.equal(a.wins, 1);
    assert.equal(a.money, MONEY.killBonus + MONEY.roundWin);
  });

  it("pays interest on savings", () => {
    assert.equal(interestOn(1000), Math.round(1000 * MONEY.interestRate));
    const p = { money: 2000, earnings: 2000 };
    const gain = applyInterest(p);
    assert.equal(gain, interestOn(2000));
    assert.equal(p.money, 2000 + gain);
  });

  it("charges for self-damage", () => {
    const a = { id: 0, money: 500, earnings: 500 };
    applyDamageMoney(a, a, 10);
    assert.equal(a.money, 500 - selfDamagePenalty(10));
  });

  it("ranks by wins, then earnings", () => {
    const ranked = rankPlayers([
      { id: 0, wins: 2, earnings: 100 },
      { id: 1, wins: 3, earnings: 10 },
      { id: 2, wins: 2, earnings: 400 },
    ]);
    assert.equal(ranked[0].id, 1);
    assert.equal(ranked[1].id, 2);
    assert.equal(ranked[2].id, 0);
  });
});
