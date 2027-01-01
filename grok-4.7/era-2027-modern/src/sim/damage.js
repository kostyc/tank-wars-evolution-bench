import { FALL_DMG_PER_PX, FALL_SAFE_PX, TANK_H, TANK_W, dist } from "./constants.js";
import { applyDamageMoney, applyKillMoney } from "./money.js";

export function blastDamage(distance, radius, maxDamage) {
  if (maxDamage <= 0 || radius <= 0) return 0;
  if (distance >= radius) return 0;
  return Math.max(1, Math.round(maxDamage * (1 - distance / radius)));
}

export function tankHitbox(tank) {
  return {
    x: tank.x - TANK_W / 2,
    y: tank.y - TANK_H,
    w: TANK_W,
    h: TANK_H + 2,
  };
}

export function pointHitsTank(tank, x, y) {
  if (!tank.alive) return false;
  const b = tankHitbox(tank);
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

export function bestShieldKey(gear) {
  if (gear.deflector > 0) return "deflector";
  if (gear.shield_heavy > 0) return "shield_heavy";
  if (gear.shield_medium > 0) return "shield_medium";
  if (gear.shield_light > 0) return "shield_light";
  return null;
}

export function raiseShield(tank, key) {
  if (!key) return false;
  if (key === "deflector") {
    if (tank.gear.deflector <= 0) return false;
    tank.activeShield = "deflector";
    tank.shieldHp = 1;
    return true;
  }
  const soak = key === "shield_heavy" ? 100 : key === "shield_medium" ? 50 : key === "shield_light" ? 25 : 0;
  if (!soak || tank.gear[key] <= 0) return false;
  tank.activeShield = key;
  tank.shieldHp = soak;
  return true;
}

export function cycleShield(tank) {
  const order = ["shield_light", "shield_medium", "shield_heavy", "deflector"];
  const owned = order.filter((k) => tank.gear[k] > 0);
  if (!owned.length) {
    tank.activeShield = null;
    tank.shieldHp = 0;
    return null;
  }
  const idx = owned.indexOf(tank.activeShield);
  const next = owned[(idx + 1) % owned.length];
  raiseShield(tank, next);
  return next;
}

export function maybeAutoDefense(tank) {
  if (!tank.alive || tank.gear.autodefense <= 0) return false;
  if (tank.activeShield) return false;
  const key = bestShieldKey(tank.gear);
  if (!key) return false;
  return raiseShield(tank, key);
}

export function applyHit(state, attacker, victim, rawDamage, events) {
  if (!victim.alive || rawDamage <= 0) return { dealt: 0, killed: false, deflected: false };
  maybeAutoDefense(victim);

  if (victim.activeShield === "deflector" && victim.gear.deflector > 0) {
    victim.gear.deflector -= 1;
    victim.activeShield = null;
    victim.shieldHp = 0;
    events.push({ type: "deflect", tankId: victim.id });
    return { dealt: 0, killed: false, deflected: true };
  }

  let dmg = rawDamage;
  if (victim.activeShield && victim.shieldHp > 0) {
    const soak = Math.min(victim.shieldHp, dmg);
    victim.shieldHp -= soak;
    dmg -= soak;
    events.push({ type: "soak", tankId: victim.id, soak });
    if (victim.shieldHp <= 0) {
      if (victim.gear[victim.activeShield] > 0) victim.gear[victim.activeShield] -= 1;
      events.push({ type: "shieldbreak", tankId: victim.id });
      victim.activeShield = null;
      victim.shieldHp = 0;
    }
  }

  dmg = Math.min(victim.hp, Math.max(0, Math.round(dmg)));
  if (dmg <= 0) return { dealt: 0, killed: false, deflected: false };

  victim.hp -= dmg;
  victim.lastHitBy = attacker ? attacker.id : victim.lastHitBy;
  applyDamageMoney(attacker, victim, dmg);
  events.push({ type: "damage", tankId: victim.id, dmg, hp: victim.hp, from: attacker ? attacker.id : null });

  let killed = false;
  if (victim.hp <= 0) {
    victim.hp = 0;
    victim.alive = false;
    killed = true;
    applyKillMoney(attacker, victim);
    events.push({ type: "kill", tankId: victim.id, from: attacker ? attacker.id : null });
  }
  return { dealt: dmg, killed, deflected: false };
}

export function explodeAt(state, attacker, x, y, radius, maxDamage, events, opts = {}) {
  const hits = [];
  for (const tank of state.tanks) {
    if (!tank.alive) continue;
    const d = dist(tank.x, tank.y - 4, x, y);
    const raw = blastDamage(d, radius, maxDamage);
    if (raw <= 0) continue;
    const result = applyHit(state, attacker, tank, raw, events);
    hits.push({ tank, result, d });
  }
  if (!opts.skipCrater && radius > 0) {
    events.push({ type: "crater", x, y, radius });
  }
  events.push({ type: "explode", x, y, radius, flash: !!opts.flash });
  return hits;
}

export function fallDamageAmount(pixels) {
  if (pixels <= FALL_SAFE_PX) return 0;
  return Math.round((pixels - FALL_SAFE_PX) * FALL_DMG_PER_PX);
}

export function applyFall(state, tank, pixels, events) {
  if (!tank.alive) return 0;
  if (tank.gear.parachute > 0 && pixels > FALL_SAFE_PX) {
    tank.gear.parachute -= 1;
    events.push({ type: "chute", tankId: tank.id });
    return 0;
  }
  const dmg = fallDamageAmount(pixels);
  if (dmg <= 0) return 0;
  applyHit(state, tank, tank, dmg, events);
  return dmg;
}
