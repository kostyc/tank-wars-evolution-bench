import {
  GRAVITY,
  MAX_FLIGHT_SEC,
  NAPALM_TICKS,
  TICK,
  WORLD_H,
  WORLD_W,
  dist,
  weaponById,
} from "./constants.js";
import { applyFall, explodeAt, maybeAutoDefense, pointHitsTank } from "./damage.js";
import { angleToVel, applyWalls, muzzlePosition, stepProjectile } from "./physics.js";
import {
  addMound,
  carveCircle,
  carveTunnel,
  isSolid,
  isWater,
  quake,
  settleDirt,
  slopeAt,
  surfaceY,
} from "./terrain.js";

function living(state) {
  return state.tanks.filter((t) => t.alive);
}

function placeTankOnSurface(state, tank) {
  const y = surfaceY(state.terrain, tank.x);
  tank.y = y;
}

function dropTanks(state, events) {
  for (const tank of state.tanks) {
    if (!tank.alive) continue;
    const ground = surfaceY(state.terrain, tank.x);
    if (state.terrain.waterline != null && (ground >= state.terrain.waterline || isWater(state.terrain, tank.x, tank.y))) {
      if (tank.y >= state.terrain.waterline - 1 || ground >= state.terrain.waterline) {
        tank.hp = 0;
        tank.alive = false;
        events.push({ type: "drown", tankId: tank.id });
        continue;
      }
    }
    if (tank.y < ground - 0.5) {
      const fall = ground - tank.y;
      tank.y = ground;
      applyFall(state, tank, fall, events);
      events.push({ type: "fall", tankId: tank.id, fall });
    } else if (tank.y > ground) {
      tank.y = ground;
    }
  }
}

function deathBlasts(state, events) {
  const dying = state.tanks.filter((t) => !t.alive && !t.deathBlastDone);
  for (const tank of dying) {
    tank.deathBlastDone = true;
    explodeAt(state, tank, tank.x, tank.y - 4, 14, 22, events);
    carveCircle(state.terrain, tank.x, tank.y - 4, 12);
  }
}

function settleWorld(state, events) {
  settleDirt(state.terrain);
  dropTanks(state, events);
  deathBlasts(state, events);
  settleDirt(state.terrain);
  dropTanks(state, events);
}

function nearestEnemy(state, x, y, ownerId) {
  let best = null;
  let bestD = Infinity;
  for (const t of state.tanks) {
    if (!t.alive || t.id === ownerId) continue;
    const d = dist(t.x, t.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function checkTankHit(state, proj) {
  for (const tank of state.tanks) {
    if (!tank.alive) continue;
    if (proj.ownerId === tank.id && proj.age < 0.12) continue;
    if (pointHitsTank(tank, proj.x, proj.y)) return tank;
  }
  return null;
}

function detonate(state, proj, events) {
  const weapon = weaponById(proj.weaponId) || weaponById("shell");
  const owner = state.tanks.find((t) => t.id === proj.ownerId);
  const x = proj.x;
  const y = proj.y;

  if (proj.tracer) {
    events.push({ type: "tracerhit", x, y });
    return;
  }

  if (proj.weaponId === "dirt") {
    addMound(state.terrain, x, y, weapon.radius);
    events.push({ type: "dirt", x, y, radius: weapon.radius });
    settleWorld(state, events);
    return;
  }

  if (proj.weaponId === "napalm") {
    spawnNapalm(state, x, y, owner);
    events.push({ type: "napalm", x, y });
    return;
  }

  if (proj.weaponId === "quake") {
    quake(state.terrain, x, y, weapon.radius, state.rng);
    explodeAt(state, owner, x, y, weapon.radius, weapon.damage, events);
    for (const tank of state.tanks) {
      if (!tank.alive) continue;
      if (dist(tank.x, tank.y, x, y) < weapon.radius + 8) {
        tank.x += state.rng.signed() * 10;
        tank.x = Math.max(8, Math.min(WORLD_W - 8, tank.x));
      }
    }
    settleWorld(state, events);
    return;
  }

  if (proj.weaponId === "cluster" && !proj.bomblet) {
    events.push({ type: "explode", x, y, radius: 8 });
    for (let i = 0; i < 8; i++) {
      const ang = -Math.PI * 0.15 - (i / 7) * Math.PI * 0.7;
      const spd = 40 + state.rng.float(0, 50);
      state.projectiles.push({
        x,
        y: y - 2,
        vx: Math.cos(ang) * spd * (i % 2 === 0 ? 1 : -1) * 0.6 + (state.rng.signed() * 30),
        vy: -Math.abs(Math.sin(ang) * spd) - 20,
        age: 0,
        ownerId: proj.ownerId,
        weaponId: "cluster",
        bomblet: true,
        tracer: false,
      });
    }
    return;
  }

  if (proj.weaponId === "digger" && !proj.dug) {
    const end = carveTunnel(state.terrain, x, y, proj.vx, proj.vy || 40, 36, 4);
    explodeAt(state, owner, end.x, end.y, weapon.radius, weapon.damage, events);
    carveCircle(state.terrain, end.x, end.y, weapon.radius);
    settleWorld(state, events);
    return;
  }

  explodeAt(state, owner, x, y, weapon.radius, weapon.damage, events, { flash: weapon.flash });
  carveCircle(state.terrain, x, y, weapon.radius);
  settleWorld(state, events);
}

function spawnNapalm(state, x, y, owner) {
  for (let i = -10; i <= 10; i++) {
    state.fires.push({
      x: x + i * 2,
      y: surfaceY(state.terrain, x + i * 2),
      life: NAPALM_TICKS,
      ownerId: owner ? owner.id : null,
    });
  }
}

function stepFires(state, events) {
  if (!state.fires.length) return;
  const next = [];
  for (const fire of state.fires) {
    fire.life -= 1;
    const slope = slopeAt(state.terrain, fire.x);
    if (slope > 0.4) fire.x += 1.2;
    else if (slope < -0.4) fire.x -= 1.2;
    fire.x = Math.max(2, Math.min(WORLD_W - 2, fire.x));
    fire.y = surfaceY(state.terrain, fire.x);
    const owner = state.tanks.find((t) => t.id === fire.ownerId);
    if (fire.life % 15 === 0) {
      for (const tank of state.tanks) {
        if (!tank.alive) continue;
        if (dist(tank.x, tank.y, fire.x, fire.y) < 10) {
          explodeAt(state, owner, fire.x, fire.y, 8, 8, events, { skipCrater: true });
        }
      }
    }
    if (fire.life > 0) next.push(fire);
    events.push({ type: "fire", x: fire.x, y: fire.y });
  }
  state.fires = next;
}

function stepRoller(state, proj, events) {
  const slope = slopeAt(state.terrain, proj.x);
  const dir = slope > 0.2 ? 1 : slope < -0.2 ? -1 : proj.vx >= 0 ? 1 : -1;
  proj.x += dir * 1.6;
  proj.y = surfaceY(state.terrain, proj.x) - 2;
  proj.roll = (proj.roll || 0) + 1;
  const hit = checkTankHit(state, proj);
  if (hit || proj.roll > 90 || Math.abs(slope) < 0.15 && proj.roll > 18) {
    detonate(state, proj, events);
    return false;
  }
  if (proj.x < 2 || proj.x > WORLD_W - 2) {
    detonate(state, proj, events);
    return false;
  }
  return true;
}

function stepOneProjectile(state, proj, events) {
  if (proj.rolling) return stepRoller(state, proj, events);

  if (proj.weaponId === "railgun") {
    const speed = 420;
    const step = 4;
    const len = Math.hypot(proj.vx, proj.vy) || 1;
    proj.x += (proj.vx / len) * step;
    proj.y += (proj.vy / len) * step;
    proj.traveled = (proj.traveled || 0) + step;
    proj.age += TICK;
    const wall = applyWalls(proj, state.walls);
    const tank = checkTankHit(state, proj);
    if (tank) {
      maybeAutoDefense(tank);
      if (tank.activeShield === "deflector") {
        const owner = state.tanks.find((t) => t.id === proj.ownerId);
        explodeAt(state, owner, tank.x, tank.y, 4, 0, events, { skipCrater: true });
        tank.gear.deflector = Math.max(0, tank.gear.deflector - 1);
        tank.activeShield = null;
        events.push({ type: "deflect", tankId: tank.id });
        return false;
      }
      const owner = state.tanks.find((t) => t.id === proj.ownerId);
      explodeAt(state, owner, tank.x, tank.y - 4, 6, 55, events, { skipCrater: true });
      proj.pierced = (proj.pierced || 0) + 1;
      if (proj.pierced > 1) return false;
    }
    if (wall === "detonate" || wall === "gone" || isSolid(state.terrain, proj.x, proj.y) || proj.traveled >= 190) {
      const owner = state.tanks.find((t) => t.id === proj.ownerId);
      if (!proj.tracer) {
        explodeAt(state, owner, proj.x, proj.y, 6, 20, events);
        carveCircle(state.terrain, proj.x, proj.y, 5);
        settleWorld(state, events);
      }
      return false;
    }
    return true;
  }

  if (proj.weaponId === "homing" && proj.age > 0.35 && proj.vy > 0) {
    const target = nearestEnemy(state, proj.x, proj.y, proj.ownerId);
    if (target) {
      const dx = target.x - proj.x;
      const dy = target.y - 4 - proj.y;
      const d = Math.hypot(dx, dy) || 1;
      proj.vx += (dx / d) * 28 * TICK * 8;
      proj.vy += (dy / d) * 18 * TICK * 8;
    }
  }

  stepProjectile(proj, state.wind, TICK);

  if (proj.weaponId === "splitter" && !proj.split && proj.age > 0.15 && proj.vy >= 0) {
    proj.split = true;
    for (let i = 0; i < 5; i++) {
      const spread = (i - 2) * 18;
      state.projectiles.push({
        x: proj.x,
        y: proj.y,
        vx: proj.vx + spread,
        vy: proj.vy + 10,
        age: 0,
        ownerId: proj.ownerId,
        weaponId: "heavy",
        child: true,
        tracer: proj.tracer,
      });
    }
    events.push({ type: "split", x: proj.x, y: proj.y });
    return false;
  }

  const wall = applyWalls(proj, state.walls);
  if (wall === "gone") return false;
  if (wall === "detonate") {
    detonate(state, proj, events);
    return false;
  }

  if (proj.y > WORLD_H + 4) return false;
  if (state.terrain.waterline != null && proj.y >= state.terrain.waterline && !isSolid(state.terrain, proj.x, proj.y)) {
    events.push({ type: "splash", x: proj.x, y: proj.y });
    return false;
  }

  for (const tank of state.tanks) {
    if (tank.alive) maybeAutoDefense(tank);
  }

  const hitTank = checkTankHit(state, proj);
  if (hitTank) {
    if (hitTank.activeShield === "deflector" && !proj.tracer) {
      hitTank.gear.deflector = Math.max(0, hitTank.gear.deflector - 1);
      hitTank.activeShield = null;
      hitTank.shieldHp = 0;
      proj.vx = -proj.vx;
      proj.vy = -Math.abs(proj.vy) - 20;
      proj.ownerId = hitTank.id;
      proj.age = 0.2;
      events.push({ type: "deflect", tankId: hitTank.id });
      return true;
    }
    detonate(state, proj, events);
    return false;
  }

  if (isSolid(state.terrain, proj.x, proj.y)) {
    if (proj.weaponId === "bouncer" && (proj.bounces || 0) < 3) {
      proj.bounces = (proj.bounces || 0) + 1;
      detonate(state, { ...proj }, events);
      proj.vy = -Math.abs(proj.vy) * 0.62;
      proj.vx *= 0.82;
      proj.y -= 3;
      events.push({ type: "bounce", x: proj.x, y: proj.y, n: proj.bounces });
      return proj.bounces < 3 || true;
    }
    if (proj.weaponId === "roller") {
      proj.rolling = true;
      proj.y = surfaceY(state.terrain, proj.x) - 2;
      return true;
    }
    detonate(state, proj, events);
    return false;
  }

  if (proj.age > MAX_FLIGHT_SEC) {
    detonate(state, proj, events);
    return false;
  }
  return true;
}

export function fireWeapon(state, tank, opts = {}) {
  const weaponId = opts.weaponId || tank.weaponId;
  const tracer = !!opts.tracer;
  if (!tracer) {
    if (weaponId !== "shell") {
      if ((tank.inventory[weaponId] || 0) <= 0) return false;
      tank.inventory[weaponId] -= 1;
    }
  } else {
    if (tank.gear.tracer <= 0) return false;
    tank.gear.tracer -= 1;
  }

  const muzzle = muzzlePosition(tank);
  const vel = angleToVel(tank.angle, tank.power);
  const proj = {
    x: muzzle.x,
    y: muzzle.y,
    vx: vel.vx,
    vy: vel.vy,
    age: 0,
    ownerId: tank.id,
    weaponId: tracer ? "shell" : weaponId,
    tracer,
    bounces: 0,
  };
  if (!tracer && weaponId === "railgun") {
    proj.vx = vel.vx;
    proj.vy = vel.vy;
  }
  state.projectiles.push(proj);
  state.phase = "flight";
  return true;
}

export function stepFlight(state, events) {
  const next = [];
  const spawned = [];
  const original = state.projectiles;
  state.projectiles = spawned;
  for (const proj of original) {
    const alive = stepOneProjectile(state, proj, events);
    if (alive) next.push(proj);
  }
  state.projectiles = next.concat(spawned);
  stepFires(state, events);
  if (state.projectiles.length === 0 && state.fires.length === 0) {
    settleWorld(state, events);
    state.phase = living(state).length <= 1 ? "roundover" : "aim";
    return true;
  }
  return false;
}

export function resolveShotInstant(state, tank, opts = {}) {
  const events = [];
  if (!fireWeapon(state, tank, opts)) return { events, ok: false };
  let guard = 0;
  while (state.phase === "flight" && guard++ < 8000) {
    stepFlight(state, events);
  }
  if (state.phase === "flight") {
    state.projectiles = [];
    state.fires = [];
    settleWorld(state, events);
    state.phase = living(state).length <= 1 ? "roundover" : "aim";
  }
  return { events, ok: true };
}

export function dropAllTanks(state, events) {
  for (const tank of state.tanks) {
    if (tank.alive) placeTankOnSurface(state, tank);
  }
  dropTanks(state, events);
}

export { settleWorld, living };
