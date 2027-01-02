import { MONEY } from "./constants.js";

export function damagePayout(hpDealt) {
  return Math.round(Math.max(0, hpDealt) * MONEY.perDamage);
}

export function killBonus() {
  return MONEY.killBonus;
}

export function roundWinBonus() {
  return MONEY.roundWin;
}

export function interestOn(savings) {
  return Math.round(Math.max(0, savings) * MONEY.interestRate);
}

export function selfDamagePenalty(hp) {
  return Math.round(Math.max(0, hp) * MONEY.selfDamagePerHp);
}

export function allyDamagePenalty(hp) {
  return Math.round(Math.max(0, hp) * MONEY.allyDamagePerHp);
}

export function applyDamageMoney(attacker, victim, hpDealt) {
  if (!attacker || hpDealt <= 0) return 0;
  if (victim && attacker.id === victim.id) {
    const pen = selfDamagePenalty(hpDealt);
    attacker.money = Math.max(0, attacker.money - pen);
    attacker.earnings -= pen;
    return -pen;
  }
  if (victim && attacker.team != null && victim.team != null && attacker.team === victim.team) {
    const pen = allyDamagePenalty(hpDealt);
    attacker.money = Math.max(0, attacker.money - pen);
    attacker.earnings -= pen;
    return -pen;
  }
  const gain = damagePayout(hpDealt);
  attacker.money += gain;
  attacker.earnings += gain;
  return gain;
}

export function applyKillMoney(attacker, victim) {
  if (!attacker || !victim || attacker.id === victim.id) return 0;
  if (attacker.team != null && victim.team != null && attacker.team === victim.team) return 0;
  const gain = killBonus();
  attacker.money += gain;
  attacker.earnings += gain;
  attacker.kills += 1;
  return gain;
}

export function applyRoundWin(player) {
  const gain = roundWinBonus();
  player.money += gain;
  player.earnings += gain;
  player.wins += 1;
}

export function applyInterest(player) {
  const gain = interestOn(player.money);
  player.money += gain;
  player.earnings += gain;
  return gain;
}

export function rankPlayers(players) {
  return [...players].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.earnings !== a.earnings) return b.earnings - a.earnings;
    return a.id - b.id;
  });
}
