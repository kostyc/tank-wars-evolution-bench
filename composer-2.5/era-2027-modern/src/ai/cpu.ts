import type { GameEngine } from "../core/game-engine.js";
import { SHOP_PRICES, type ShopItem } from "../core/constants.js";
import { aimAtTarget } from "../core/physics.js";
import type { Tank } from "../core/types.js";
import { SeededRng } from "../core/rng.js";

export function cpuChooseTarget(engine: GameEngine, tank: Tank): Tank | null {
  const enemies = engine.tanks.filter((t) => t.alive && t.id !== tank.id);
  if (enemies.length === 0) return null;
  const ag = tank.cpu?.aggression ?? 3;
  if (ag <= 1) {
    let nearest = enemies[0];
    let d = Math.abs(nearest.x - tank.x);
    for (const e of enemies) {
      const dd = Math.abs(e.x - tank.x);
      if (dd < d) {
        d = dd;
        nearest = e;
      }
    }
    return nearest;
  }
  if (ag >= 5 && tank.grudgeId !== null) {
    const g = enemies.find((e) => e.id === tank.grudgeId);
    if (g) return g;
    if (tank.lastDamagerId !== null) {
      const ld = enemies.find((e) => e.id === tank.lastDamagerId);
      if (ld) return ld;
    }
  }
  const leader = [...enemies].sort(
    (a, b) => b.roundWins - a.roundWins || b.totalEarnings - a.totalEarnings,
  )[0];
  const weakest = [...enemies].sort((a, b) => a.hp - b.hp)[0];
  if (ag >= 4 && weakest.hp < 35) return weakest;
  if (ag >= 3) return leader;
  return enemies[Math.floor(Math.random() * enemies.length)];
}

export function cpuAimAndFire(engine: GameEngine, tank: Tank): void {
  const intel = tank.cpu?.intelligence ?? 3;
  const target = cpuChooseTarget(engine, tank);
  if (!target) return;
  tank.grudgeId = target.id;

  if (intel <= 1) {
    tank.angle = 30 + Math.random() * 120;
    engine.setPower(20 + Math.random() * 80);
    engine.selectedWeapon = "Shell";
    engine.fire(false);
    return;
  }

  const err =
    intel >= 5 ? 4 : intel >= 4 ? 12 : intel >= 3 ? 25 : 45;
  const windErr = (engine.wind / 80) * (intel >= 5 ? 2 : 12);
  const aim = aimAtTarget(
    tank.x,
    tank.y,
    target.x + windErr,
    (x) => engine.terrain.surfaceY(x),
    err,
  );
  if (aim) {
    tank.angle = aim.angle;
    engine.setPower(aim.power);
  } else {
    tank.angle = target.x > tank.x ? 40 : 140;
    engine.setPower(55);
  }

  engine.selectedWeapon = cpuPickWeapon(engine, tank, target);
  engine.fire(false);
}

export function cpuPickWeapon(
  _engine: GameEngine,
  tank: Tank,
  target: Tank,
): import("../core/constants.js").WeaponId {
  const skill = tank.cpu?.skill ?? 3;
  const dist = Math.abs(target.x - tank.x);
  const options: import("../core/constants.js").WeaponId[] = ["Shell"];
  for (const [w, n] of Object.entries(tank.inventory.ammo)) {
    if ((n ?? 0) > 0) options.push(w as import("../core/constants.js").WeaponId);
  }
  if (skill <= 1) {
    return options[Math.floor(Math.random() * options.length)];
  }
  if (skill >= 5) {
    if (dist > 200 && (tank.inventory.ammo["Homing Missile"] ?? 0) > 0)
      return "Homing Missile";
    if (target.hp < 40 && (tank.inventory.ammo["Heavy Shell"] ?? 0) > 0)
      return "Heavy Shell";
    if (dist > 150 && (tank.inventory.ammo["Mini Nuke"] ?? 0) > 0)
      return "Mini Nuke";
    if ((tank.inventory.ammo["Heavy Shell"] ?? 0) > 0) return "Heavy Shell";
  }
  if (skill >= 3 && dist > 120 && (tank.inventory.ammo["Heavy Shell"] ?? 0) > 0) {
    return "Heavy Shell";
  }
  return "Shell";
}

export function cpuShop(engine: GameEngine, tank: Tank, rng: SeededRng): void {
  const skill = tank.cpu?.skill ?? 3;
  const items = Object.keys(SHOP_PRICES) as ShopItem[];
  if (skill <= 1) {
    const item = rng.pick(items);
    engine.buyItem(tank.id, item, 1);
    return;
  }
  const priorities: ShopItem[] =
    skill >= 5
      ? ["Heavy Shield", "Homing Missile", "Mini Nuke", "Fuel", "Repair Kit"]
      : skill >= 3
        ? ["Heavy Shell", "Medium Shield", "Fuel"]
        : ["Heavy Shell", "Fuel"];
  for (const item of priorities) {
    const price = SHOP_PRICES[item];
    while (tank.money >= price && rng.next() > 0.3) {
      if (!engine.buyItem(tank.id, item, 1)) break;
    }
  }
}

export function runCpuTurn(engine: GameEngine): void {
  const tank = engine.currentTank();
  if (tank.type !== "cpu" || engine.phase !== "aim") return;
  cpuAimAndFire(engine, tank);
}