/** Money rules — see DESIGN.md for balance narrative. */
export const ECONOMY = {
  damagePerHp: 1.2,
  killBonus: 450,
  roundWinBonus: 800,
  selfDamagePenalty: 1.5,
  allyDamagePenalty: 1.2,
  interestRate: 0.04,
  startingMoney: 500,
};

export function damageReward(amount: number, isSelf: boolean, isAlly: boolean): number {
  let mult = ECONOMY.damagePerHp;
  if (isSelf) mult *= ECONOMY.selfDamagePenalty;
  if (isAlly) mult *= ECONOMY.allyDamagePenalty;
  return Math.round(amount * mult * (isSelf || isAlly ? -1 : 1));
}

export function applyInterest(money: number): number {
  return Math.floor(money * (1 + ECONOMY.interestRate));
}