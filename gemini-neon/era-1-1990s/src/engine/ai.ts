import { ITEMS, ITEM_ORDER, WEAPONS, WEAPON_ORDER } from './catalog';
import {
  computeLaunchVelocity,
  getBarrelMuzzle,
  getBestOwnedShield,
  RAILGUN_RANGE,
  simulateBallisticPath,
} from './physics';
import type { SimContext } from './physics';
import { SeededRNG } from './prng';
import type {
  ItemId,
  PlayerState,
  ShieldType,
  ShopLogEntry,
  TankState,
  WeaponId,
} from './types';

export interface CpuDecision {
  targetId: number;
  weaponId: WeaponId;
  angle: number;
  power: number;
  raiseShield: ShieldType | null;
}

/** Choose target based on Aggression (1..5). */
export function chooseTarget(
  ctx: SimContext,
  shooterTank: TankState,
  shooterPlayer: PlayerState,
): TankState | null {
  const enemies = ctx.tanks.filter((t) => t.alive && t.playerId !== shooterTank.playerId);
  if (enemies.length === 0) return null;

  const agg = shooterPlayer.cpu.aggression;

  // Aggression 1: strictly nearest enemy
  if (agg === 1) {
    let best = enemies[0];
    let bestDist = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - shooterTank.x, e.y - shooterTank.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  // Find current match leader
  let leaderId = -1;
  let leaderScore = -1;
  for (const p of ctx.players) {
    const score = p.roundWins * 100000 + p.totalEarnings;
    if (score > leaderScore) {
      leaderScore = score;
      leaderId = p.id;
    }
  }

  let bestEnemy = enemies[0];
  let bestScore = -Infinity;

  for (const e of enemies) {
    const dist = Math.hypot(e.x - shooterTank.x, e.y - shooterTank.y);
    const distScore = 1 - Math.min(1, dist / 640);
    const weakBonus = e.hp <= 35 ? 1.0 : e.hp <= 60 ? 0.45 : 0;
    const leaderBonus = e.playerId === leaderId ? 1.0 : 0;
    const grudgeBonus = shooterTank.cpuMemory.lastAttackerId === e.playerId ? 1.0 : 0;

    let score = distScore * (1.2 - agg * 0.12);
    if (agg >= 2) score += weakBonus * (0.25 * agg);
    if (agg >= 4) score += leaderBonus * (0.35 * (agg - 2));
    if (agg >= 4) score += grudgeBonus * (0.45 * (agg - 2));
    // Small deterministic tiebreaker
    score += ctx.rng.next() * 0.05;

    if (score > bestScore) {
      bestScore = score;
      bestEnemy = e;
    }
  }

  return bestEnemy;
}

function hasClearLineOfSight(
  ctx: SimContext,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(4, Math.floor(dist / 4));
  for (let i = 2; i < steps - 1; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (ctx.terrain.isSolid(x, y)) return false;
  }
  return true;
}

/** Choose weapon based on Skill (1..5), target distance, terrain, and shield. */
export function chooseWeapon(
  ctx: SimContext,
  shooterTank: TankState,
  shooterPlayer: PlayerState,
  target: TankState,
): WeaponId {
  const owned = WEAPON_ORDER.filter(
    (w) => w === 'shell' || shooterPlayer.weapons[w] > 0,
  );
  const skill = shooterPlayer.cpu.skill;

  if (owned.length === 1) return 'shell';

  if (skill === 1) {
    return ctx.rng.pick(owned);
  }

  const dist = Math.hypot(target.x - shooterTank.x, target.y - shooterTank.y);
  const clearLOS = hasClearLineOfSight(
    ctx,
    shooterTank.x,
    shooterTank.y - 8,
    target.x,
    target.y - 8,
  );
  const hasShield = target.shield !== null;

  // Avoid self-destructive huge blasts at point-blank range
  const safeOwned = owned.filter((w) => {
    if (w === 'dirt_bomb') return false; // CPUs generally prefer damaging weapons
    if (dist < WEAPONS[w].blastRadius + 24 && w !== 'shell' && w !== 'railgun') {
      return false;
    }
    return true;
  });
  const candidates = safeOwned.length > 0 ? safeOwned : ['shell' as WeaponId];

  if (skill <= 2) {
    return ctx.rng.pick(candidates);
  }

  let bestWeapon: WeaponId = 'shell';
  let bestScore = -Infinity;

  for (const w of candidates) {
    let score = WEAPONS[w].maxDamage * 0.6 + WEAPONS[w].blastRadius * 0.3;

    if (w === 'railgun') {
      score = clearLOS && dist <= RAILGUN_RANGE - 10 ? 95 : -50;
    } else if (w === 'nuke' || w === 'mini_nuke') {
      if (hasShield || target.hp > 60) score += 40;
      if (target.hp <= 25) score -= 40; // Don't waste nuke on nearly dead tank
    } else if (w === 'heavy_shell') {
      if (hasShield || target.hp > 30) score += 20;
    } else if (w === 'homing_missile') {
      if (Math.abs(ctx.wind) > 15 || dist > 260) score += 30;
    } else if (w === 'splitter' || w === 'cluster_bomb') {
      if (dist > 140) score += 24;
    } else if (w === 'digger') {
      if (!clearLOS) score += 28;
    } else if (w === 'roller') {
      const targetDownhill = target.y > shooterTank.y + 15;
      score += targetDownhill ? 26 : -10;
    } else if (w === 'napalm' || w === 'earthquake') {
      score += 14;
    }

    // Skill 3..4 adds mild randomness; Skill 5 is razor sharp
    score += (5 - skill) * ctx.rng.range(-12, 12);

    if (score > bestScore) {
      bestScore = score;
      bestWeapon = w;
    }
  }

  return bestWeapon;
}

/**
 * Exact ballistic solver using simulateBallisticPath for Intelligence 4–5.
 * Searches candidate angles and refines power to minimize impact distance to target.
 */
export function solveBallisticShot(
  ctx: SimContext,
  shooterTank: TankState,
  target: TankState,
  weaponId: WeaponId,
): { angle: number; power: number; error: number } {
  const dx = target.x - shooterTank.x;
  const dy = target.y - 5 - (shooterTank.y - 5);

  if (weaponId === 'railgun') {
    const rad = Math.atan2(-dy, dx);
    let deg = (rad * 180) / Math.PI;
    if (deg < 0) deg = dx >= 0 ? 0 : 180;
    deg = Math.max(0, Math.min(180, deg));
    return { angle: deg, power: 100, error: 0 };
  }

  const firingRight = dx >= 0;
  // Candidate angles covering flat, standard 45°, and high-lob arcs to clear mountains
  const candidateAngles = firingRight
    ? [25, 35, 45, 55, 65, 74, 81]
    : [155, 145, 135, 125, 115, 106, 99];

  // Also test opposite direction if wrap or bounce wall mode can reach closer
  if (ctx.wallMode === 'wrap' || ctx.wallMode === 'bounce') {
    candidateAngles.push(firingRight ? 135 : 45);
  }

  let bestAngle = firingRight ? 45 : 135;
  let bestPower = 55;
  let bestErr = Infinity;

  const evalShot = (angle: number, power: number): number => {
    const fakeTank = { ...shooterTank, angle, power };
    const muzzle = getBarrelMuzzle(fakeTank);
    const { vx, vy } = computeLaunchVelocity(angle, power, weaponId);
    const sim = simulateBallisticPath(
      muzzle.x,
      muzzle.y,
      vx,
      vy,
      ctx.wind,
      ctx.terrain,
      ctx.wallMode,
      360,
    );
    // Check closest approach along path (in case shot passes right through target body)
    let minD = Math.hypot(sim.hitX - target.x, sim.hitY - (target.y - 5));
    for (let i = 1; i < sim.points.length; i++) {
      const pt = sim.points[i];
      const d = Math.hypot(pt.x - target.x, pt.y - (target.y - 5));
      if (d < minD) minD = d;
    }
    return minD;
  };

  // Coarse grid search over angles & powers
  for (const ang of candidateAngles) {
    for (let pwr = 18; pwr <= 100; pwr += 12) {
      const err = evalShot(ang, pwr);
      if (err < bestErr) {
        bestErr = err;
        bestAngle = ang;
        bestPower = pwr;
      }
    }
  }

  // Coordinate refinement around best (angle, power)
  let stepA = 5;
  let stepP = 6;
  for (let iter = 0; iter < 5; iter++) {
    let improved = false;
    for (const da of [-stepA, 0, stepA]) {
      for (const dp of [-stepP, 0, stepP]) {
        if (da === 0 && dp === 0) continue;
        const a = Math.max(2, Math.min(178, bestAngle + da));
        const p = Math.max(8, Math.min(100, bestPower + dp));
        const err = evalShot(a, p);
        if (err < bestErr) {
          bestErr = err;
          bestAngle = a;
          bestPower = p;
          improved = true;
        }
      }
    }
    if (!improved) {
      stepA *= 0.5;
      stepP *= 0.5;
    }
  }

  return { angle: bestAngle, power: bestPower, error: bestErr };
}

/** Produce a full CPU turn decision (target, weapon, angle, power, optional shield). */
export function computeCpuDecision(
  ctx: SimContext,
  shooterTank: TankState,
  shooterPlayer: PlayerState,
): CpuDecision {
  const target = chooseTarget(ctx, shooterTank, shooterPlayer);
  if (!target) {
    return {
      targetId: -1,
      weaponId: 'shell',
      angle: 90,
      power: 50,
      raiseShield: null,
    };
  }

  const weaponId = chooseWeapon(ctx, shooterTank, shooterPlayer, target);
  const intel = shooterPlayer.cpu.intelligence;
  const skill = shooterPlayer.cpu.skill;

  let angle: number;
  let power: number;

  const dx = target.x - shooterTank.x;
  const firingRight = dx >= 0;

  if (intel === 1) {
    // Fires nearly at random
    angle = firingRight ? ctx.rng.range(15, 85) : ctx.rng.range(95, 165);
    power = ctx.rng.range(25, 95);
  } else if (intel === 2) {
    // Rough guess with wide error
    const solved = solveBallisticShot(ctx, shooterTank, target, weaponId);
    angle = clamp(solved.angle + ctx.rng.gaussian() * 10, 2, 178);
    power = clamp(solved.power + ctx.rng.gaussian() * 12, 10, 100);
  } else if (intel === 3) {
    // Adjusts from its own misses against the same target!
    const mem = shooterTank.cpuMemory;
    if (mem.lastTargetId === target.playerId && mem.lastImpactX !== null) {
      const missX = target.x - mem.lastImpactX; // positive means fell left of target
      const powerDelta = (firingRight ? missX : -missX) * 0.14;
      angle = clamp(mem.lastAngle + ctx.rng.gaussian() * 2.2, 5, 175);
      power = clamp(mem.lastPower + powerDelta + ctx.rng.gaussian() * 2.5, 10, 100);
    } else {
      const solved = solveBallisticShot(ctx, shooterTank, target, weaponId);
      angle = clamp(solved.angle + ctx.rng.gaussian() * 5.5, 5, 175);
      power = clamp(solved.power + ctx.rng.gaussian() * 7.5, 10, 100);
    }
  } else if (intel === 4) {
    // Solves trajectory with moderate human error
    const solved = solveBallisticShot(ctx, shooterTank, target, weaponId);
    angle = clamp(solved.angle + ctx.rng.gaussian() * 2.0, 2, 178);
    power = clamp(solved.power + ctx.rng.gaussian() * 2.6, 8, 100);
  } else {
    // Intelligence 5: exact solver with tiny human-like jitter (>= 70% hit rate in calm wind)
    const solved = solveBallisticShot(ctx, shooterTank, target, weaponId);
    angle = clamp(solved.angle + ctx.rng.gaussian() * 0.35, 1, 179);
    power = clamp(solved.power + ctx.rng.gaussian() * 0.45, 5, 100);
  }

  // Decide whether to raise a shield before firing
  let raiseShield: ShieldType | null = null;
  if (shooterTank.shield === null && skill >= 3) {
    const bestShield = getBestOwnedShield(shooterPlayer);
    if (bestShield) {
      const shouldRaise = skill >= 4 || shooterTank.hp <= 75;
      if (shouldRaise) {
        raiseShield = bestShield;
      }
    }
  }

  shooterTank.cpuMemory.lastTargetId = target.playerId;
  shooterTank.cpuMemory.lastAngle = angle;
  shooterTank.cpuMemory.lastPower = power;

  return {
    targetId: target.playerId,
    weaponId,
    angle: Math.round(angle * 10) / 10,
    power: Math.round(power * 10) / 10,
    raiseShield,
  };
}

/**
 * Automated CPU shopping between rounds based on Skill (1..5).
 */
export function runCpuShopping(
  player: PlayerState,
  rng: SeededRNG,
  roundsRemaining: number,
): ShopLogEntry[] {
  const logs: ShopLogEntry[] = [];
  const skill = player.cpu.skill;

  const tryBuyWeapon = (w: WeaponId): boolean => {
    const def = WEAPONS[w];
    if (def.cost <= 0 || player.money < def.cost) return false;
    player.money -= def.cost;
    player.weapons[w] += def.packSize;
    logs.push({
      playerId: player.id,
      playerName: player.name,
      text: `Bought ${def.name} (x${def.packSize}) for $${def.cost}`,
    });
    return true;
  };

  const tryBuyItem = (id: ItemId): boolean => {
    const def = ITEMS[id];
    if (player.money < def.cost) return false;
    player.money -= def.cost;
    player.items[id] += def.packSize;
    logs.push({
      playerId: player.id,
      playerName: player.name,
      text: `Bought ${def.name} (x${def.packSize}) for $${def.cost}`,
    });
    return true;
  };

  if (skill === 1) {
    // Buys randomly until out of money or 3 purchases
    for (let i = 0; i < 3; i++) {
      const affordableW = WEAPON_ORDER.filter((w) => WEAPONS[w].cost > 0 && WEAPONS[w].cost <= player.money);
      const affordableI = ITEM_ORDER.filter((id) => ITEMS[id].cost <= player.money);
      const total = affordableW.length + affordableI.length;
      if (total === 0) break;
      const pickIdx = rng.int(0, total - 1);
      if (pickIdx < affordableW.length) {
        tryBuyWeapon(affordableW[pickIdx]);
      } else {
        tryBuyItem(affordableI[pickIdx - affordableW.length]);
      }
    }
    return logs;
  }

  // Skill 5 saves cash for big items (Nuke / Heavy Shield) if close to affording them and rounds remain
  const reserveCash = skill >= 5 && roundsRemaining > 1 && player.money >= 1100 && player.money < 1800 && player.weapons.nuke === 0 ? 1200 : 0;

  // 1. Key defenses first for high-skill CPUs
  if (skill >= 4 && player.items.parachute === 0 && player.money - reserveCash >= ITEMS.parachute.cost) {
    tryBuyItem('parachute');
  }
  if (skill >= 4 && player.items.shield_heavy === 0 && player.money >= ITEMS.shield_heavy.cost) {
    tryBuyItem('shield_heavy');
  } else if (skill >= 3 && player.items.shield_medium === 0 && player.money - reserveCash >= ITEMS.shield_medium.cost) {
    tryBuyItem('shield_medium');
  } else if (player.items.shield_light === 0 && player.money - reserveCash >= ITEMS.shield_light.cost) {
    tryBuyItem('shield_light');
  }

  if (skill >= 5 && player.items.auto_defense === 0 && player.money - reserveCash >= ITEMS.auto_defense.cost) {
    tryBuyItem('auto_defense');
  }
  if (skill >= 3 && player.items.repair_kit === 0 && player.money - reserveCash >= ITEMS.repair_kit.cost) {
    tryBuyItem('repair_kit');
  }

  // 2. Strategic weapon purchases
  const weaponPriority: WeaponId[] =
    skill >= 5
      ? ['nuke', 'mini_nuke', 'homing_missile', 'railgun', 'splitter', 'heavy_shell', 'cluster_bomb', 'digger']
      : skill >= 3
        ? ['mini_nuke', 'heavy_shell', 'cluster_bomb', 'roller', 'napalm', 'bouncer', 'digger']
        : ['heavy_shell', 'roller', 'bouncer', 'earthquake'];

  let purchases = 0;
  for (const w of weaponPriority) {
    if (purchases >= 3) break;
    if (player.weapons[w] >= 2) continue;
    if (player.money - reserveCash >= WEAPONS[w].cost) {
      if (tryBuyWeapon(w)) purchases++;
    }
  }

  return logs;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
