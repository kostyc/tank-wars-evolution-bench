// Money rules. `relation` is 'enemy' | 'self' | 'ally'.
import { ECON } from './data.js';

export function damageMoney(amount, relation) {
  if (relation === 'self') return -amount * ECON.selfPerDamage;
  if (relation === 'ally') return -amount * ECON.allyPerDamage;
  return amount * ECON.perDamage;
}

export function killMoney(relation) {
  if (relation === 'self') return 0;
  if (relation === 'ally') return -ECON.allyKill;
  return ECON.kill;
}

export function interest(savings) {
  return Math.min(ECON.interestCap, Math.floor(Math.max(0, savings) * ECON.interest));
}

// Apply a payment. Earnings track gross battle income (net of penalties).
export function pay(player, amount) {
  player.money = Math.max(0, player.money + amount);
  player.earned += amount;
  player.roundEarned = (player.roundEarned || 0) + amount;
}
