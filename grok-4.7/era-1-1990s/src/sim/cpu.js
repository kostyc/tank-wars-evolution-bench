import { TICK, WEAPONS, WORLD_H, WORLD_W, clamp, dist, weaponById } from "./constants.js";
import { angleToVel, applyWalls, muzzlePosition, stepProjectile } from "./physics.js";
import { buy, catalog } from "./shop.js";
import { isSolid, surfaceY } from "./terrain.js";

function livingEnemies(state, tank) {
  return state.tanks.filter((t) => t.alive && t.id !== tank.id);
}

export function chooseTarget(state, tank, rng) {
  const enemies = livingEnemies(state, tank);
  if (!enemies.length) return null;
  const agg = tank.aggression;
  if (agg <= 1) {
    return enemies.reduce((a, b) => (dist(tank.x, tank.y, a.x, a.y) < dist(tank.x, tank.y, b.x, b.y) ? a : b));
  }
  if (agg === 2) {
    if (rng.chance(0.55)) {
      return enemies.reduce((a, b) => (dist(tank.x, tank.y, a.x, a.y) < dist(tank.x, tank.y, b.x, b.y) ? a : b));
    }
    return rng.pick(enemies);
  }
  if (agg === 3) {
    const weak = enemies.filter((e) => e.hp <= 40);
    if (weak.length && rng.chance(0.45)) return weak.sort((a, b) => a.hp - b.hp)[0];
    return enemies.reduce((a, b) => (dist(tank.x, tank.y, a.x, a.y) < dist(tank.x, tank.y, b.x, b.y) ? a : b));
  }
  const leader = [...state.tanks].filter((t) => t.alive).sort((a, b) => b.wins - a.wins || b.hp - a.hp)[0];
  const grudge = tank.lastHitBy != null ? enemies.find((e) => e.id === tank.lastHitBy) : null;
  if (agg >= 5) {
    if (grudge && rng.chance(0.55)) return grudge;
    const weak = enemies.filter((e) => e.hp <= 35);
    if (weak.length) return weak.sort((a, b) => a.hp - b.hp)[0];
    if (leader && leader.id !== tank.id) return leader;
  }
  if (agg === 4) {
    if (grudge && rng.chance(0.35)) return grudge;
    const weak = enemies.filter((e) => e.hp <= 30);
    if (weak.length && rng.chance(0.4)) return weak[0];
    if (leader && leader.id !== tank.id && rng.chance(0.5)) return leader;
  }
  return enemies.reduce((a, b) => (dist(tank.x, tank.y, a.x, a.y) < dist(tank.x, tank.y, b.x, b.y) ? a : b));
}

function simulateImpact(state, tank, angle, power, weaponId) {
  const muzzle = muzzlePosition({ ...tank, angle });
  const vel = angleToVel(angle, power);
  const p = { x: muzzle.x, y: muzzle.y, vx: vel.vx, vy: vel.vy, age: 0 };
  const maxSteps = 900;
  for (let i = 0; i < maxSteps; i++) {
    if (weaponId === "railgun") {
      const len = Math.hypot(p.vx, p.vy) || 1;
      p.x += (p.vx / len) * 4;
      p.y += (p.vy / len) * 4;
      p.age += TICK;
      if (i * 4 > 190) return { x: p.x, y: p.y, hit: false };
    } else {
      stepProjectile(p, state.wind, TICK);
    }
    const wall = applyWalls(p, state.walls);
    if (wall === "gone") return { x: p.x, y: p.y, hit: false, gone: true };
    if (wall === "detonate") return { x: p.x, y: p.y, hit: false };
    if (p.y > WORLD_H + 4 || p.x < -20 || p.x > WORLD_W + 20) return { x: p.x, y: p.y, hit: false, gone: true };
    for (const other of state.tanks) {
      if (!other.alive || other.id === tank.id) continue;
      if (Math.abs(other.x - p.x) < 8 && Math.abs(other.y - 4 - p.y) < 8) {
        return { x: p.x, y: p.y, hit: true, tankId: other.id };
      }
    }
    if (isSolid(state.terrain, p.x, p.y)) return { x: p.x, y: p.y, hit: false };
    if (state.terrain.waterline != null && p.y >= state.terrain.waterline) {
      return { x: p.x, y: p.y, hit: false, water: true };
    }
  }
  return { x: p.x, y: p.y, hit: false };
}

function scoreShot(state, tank, target, angle, power, weaponId) {
  const impact = simulateImpact(state, tank, angle, power, weaponId);
  if (impact.hit && impact.tankId === target.id) return 0;
  if (impact.hit) return 12;
  const weapon = weaponById(weaponId) || weaponById("shell");
  const d = dist(impact.x, impact.y, target.x, target.y - 4);
  const selfD = dist(impact.x, impact.y, tank.x, tank.y - 4);
  if (selfD < 28) return 500 + d;
  if (impact.gone || impact.water) return 400 + d;
  if (d <= weapon.radius + 2) return d * 0.05;
  return d;
}

export function solveAim(state, tank, target, weaponId, rng, intel) {
  if (intel <= 1) {
    return {
      angle: rng.float(15, 165),
      power: rng.float(25, 100),
    };
  }

  if (intel === 2) {
    const dir = target.x >= tank.x ? 1 : -1;
    const base = dir > 0 ? 50 : 130;
    return {
      angle: clamp(base + rng.signed() * 25, 5, 175),
      power: clamp(40 + dist(tank.x, tank.y, target.x, target.y) * 0.08 + rng.signed() * 20, 15, 100),
    };
  }

  if (intel === 3) {
    const last = tank.lastShot;
    let angle = tank.angle;
    let power = tank.power;
    const dir = target.x >= tank.x ? 1 : -1;
    if (last && last.targetId === target.id) {
      const err = last.impactX - target.x;
      power = clamp(power - err * 0.12 * dir, 12, 100);
      angle = clamp(angle + (dir > 0 ? -err * 0.04 : err * 0.04), 5, 175);
    } else {
      angle = dir > 0 ? 48 : 132;
      power = clamp(35 + dist(tank.x, 0, target.x, 0) * 0.12, 20, 95);
    }
    const refined = solveAim(state, tank, target, weaponId, rng, 4);
    return {
      angle: clamp(refined.angle * 0.65 + angle * 0.35 + rng.signed() * 3.2, 0, 180),
      power: clamp(refined.power * 0.65 + power * 0.35 + rng.signed() * 5, 1, 100),
    };
  }

  const coarseAngle = intel >= 5 ? 2 : 4;
  const coarsePower = intel >= 5 ? 2 : 6;
  let best = { angle: tank.angle, power: tank.power, score: Infinity };
  const dir = target.x >= tank.x ? 1 : -1;
  const a0 = dir > 0 ? 8 : 88;
  const a1 = dir > 0 ? 92 : 172;
  for (let angle = a0; angle <= a1; angle += coarseAngle) {
    for (let power = 16; power <= 100; power += coarsePower) {
      const score = scoreShot(state, tank, target, angle, power, weaponId);
      if (score < best.score) best = { angle, power, score };
    }
  }
  if (intel >= 4) {
    for (let angle = best.angle - 4; angle <= best.angle + 4; angle += 0.5) {
      for (let power = best.power - 5; power <= best.power + 5; power += 0.5) {
        const a = clamp(angle, 0, 180);
        const p = clamp(power, 1, 100);
        const score = scoreShot(state, tank, target, a, p, weaponId);
        if (score < best.score) best = { angle: a, power: p, score };
      }
    }
  }

  const errA = intel >= 5 ? 0.45 : 2.4;
  const errP = intel >= 5 ? 0.7 : 3.5;
  return {
    angle: clamp(best.angle + rng.signed() * errA, 0, 180),
    power: clamp(best.power + rng.signed() * errP, 1, 100),
  };
}

export function chooseWeapon(state, tank, target, rng) {
  const owned = WEAPONS.filter((w) => w.unlimited || (tank.inventory[w.id] || 0) > 0);
  if (!owned.length) return "shell";
  const skill = tank.skill;
  if (skill <= 1) return rng.pick(owned).id;
  const d = dist(tank.x, tank.y, target.x, target.y);
  const shielded = !!target.activeShield || target.gear.shield_heavy + target.gear.shield_medium + target.gear.shield_light > 0;
  if (skill === 2) {
    if (d < 80 && tank.inventory.heavy > 0 && rng.chance(0.4)) return "heavy";
    return "shell";
  }
  if (skill >= 5) {
    if (d < 160 && tank.inventory.railgun > 0) return "railgun";
    if (shielded && tank.inventory.nuke > 0) return "nuke";
    if (d > 220 && tank.inventory.homing > 0) return "homing";
    if (target.hp < 35 && tank.inventory.heavy > 0) return "heavy";
    if (tank.inventory.mininuke > 0 && d < 200) return "mininuke";
    if (tank.inventory.cluster > 0) return "cluster";
    if (tank.inventory.heavy > 0) return "heavy";
    return "shell";
  }
  if (skill >= 3) {
    if (tank.inventory.heavy > 0 && rng.chance(0.35 + skill * 0.08)) return "heavy";
    if (skill >= 4 && tank.inventory.mininuke > 0 && rng.chance(0.25)) return "mininuke";
    const fancy = owned.filter((w) => !w.unlimited && w.id !== "heavy");
    if (fancy.length && rng.chance(0.2 * skill)) return rng.pick(fancy).id;
  }
  return "shell";
}

function moveTowardCover(state, tank, rng) {
  if (tank.fuel < 4) return;
  if (tank.skill < 3 && rng.chance(0.7)) return;
  const dir = rng.chance(0.5) ? -1 : 1;
  const steps = tank.skill >= 4 ? 4 : 2;
  for (let i = 0; i < steps; i++) {
    tryMove(state, tank, dir);
  }
}

export function tryMove(state, tank, dir) {
  if (!tank.alive || tank.fuel <= 0) return false;
  const nx = clamp(tank.x + dir * 2, 8, WORLD_W - 8);
  const ny = surfaceY(state.terrain, nx);
  if (Math.abs(ny - tank.y) > 10) return false;
  if (state.terrain.waterline != null && ny >= state.terrain.waterline) return false;
  tank.x = nx;
  tank.y = ny;
  tank.fuel -= 1;
  return true;
}

export function cpuTakeTurn(state, tank, rng) {
  const target = chooseTarget(state, tank, rng);
  if (!target) return { fired: false };
  if (tank.gear.repair > 0 && tank.hp <= 70) {
    tank.hp = Math.min(100, tank.hp + 30);
    tank.gear.repair -= 1;
  }
  if (tank.skill >= 4 && !tank.activeShield) {
    const key = tank.gear.shield_heavy ? "shield_heavy" : tank.gear.shield_medium ? "shield_medium" : tank.gear.shield_light ? "shield_light" : null;
    if (key) {
      tank.activeShield = key;
      tank.shieldHp = key === "shield_heavy" ? 100 : key === "shield_medium" ? 50 : 25;
    }
  }
  moveTowardCover(state, tank, rng);
  const weaponId = chooseWeapon(state, tank, target, rng);
  tank.weaponId = weaponId;
  const aim = solveAim(state, tank, target, weaponId, rng, tank.intel);
  tank.angle = aim.angle;
  tank.power = aim.power;
  return { fired: true, targetId: target.id, weaponId, angle: aim.angle, power: aim.power };
}

export function cpuShop(player, rng) {
  const skill = player.skill;
  const items = catalog();
  let guard = 0;
  if (skill <= 1) {
    while (guard++ < 12) {
      const affordable = items.filter((it) => player.money >= it.price);
      if (!affordable.length) break;
      buy(player, rng.pick(affordable).id);
    }
    return;
  }
  const priority = [];
  if (skill >= 5) {
    priority.push("shield_heavy", "repair", "nuke", "autodefense", "mininuke", "homing", "railgun", "deflector", "parachute", "heavy", "fuel", "tracer");
  } else if (skill >= 4) {
    priority.push("shield_medium", "repair", "mininuke", "heavy", "parachute", "fuel", "homing", "nuke");
  } else if (skill >= 3) {
    priority.push("heavy", "shield_light", "repair", "fuel", "cluster", "parachute");
  } else {
    priority.push("heavy", "fuel", "shield_light", "tracer");
  }
  for (const id of priority) {
    while (player.money >= (items.find((i) => i.id === id)?.price || 1e9) && guard++ < 20) {
      if (skill >= 5 && player.money < 5500 && id !== "nuke" && player.money >= 2600 && !player._saved) {
        player._saved = true;
        break;
      }
      if (!buy(player, id)) break;
    }
  }
  if (skill >= 3) {
    while (player.money >= 800 && guard++ < 30) {
      if (!buy(player, "heavy")) break;
    }
  }
}

export function recordMiss(tank, targetId, impactX) {
  tank.lastShot = { targetId, impactX };
}
