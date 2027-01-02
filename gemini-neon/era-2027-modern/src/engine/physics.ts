import {
  ECONOMY,
  GRAVITY,
  ITEMS,
  MAX_LAUNCH_SPEED,
  SHIELD_RADIUS,
  TANK_BARREL_LENGTH,
  TANK_HIT_RADIUS,
  WEAPONS,
  WIND_ACCEL_SCALE,
} from './catalog';
import { SeededRNG } from './prng';
import { Terrain } from './terrain';
import type {
  ActiveWallMode,
  ExplosionEffect,
  FloatingText,
  KillEvent,
  NapalmParticle,
  PlayerState,
  Projectile,
  RailgunBeam,
  ShieldType,
  SoundEvent,
  TankState,
  TracerArc,
  WeaponId,
} from './types';

export const FIXED_DT = 1 / 60;
export const RAILGUN_RANGE = 220;

export interface SimContext {
  terrain: Terrain;
  wallMode: ActiveWallMode;
  wind: number;
  players: PlayerState[];
  tanks: TankState[];
  projectiles: Projectile[];
  napalm: NapalmParticle[];
  explosions: ExplosionEffect[];
  beams: RailgunBeam[];
  floatingTexts: FloatingText[];
  tracerArcs: TracerArc[];
  sounds: SoundEvent[];
  killEvents?: KillEvent[];
  rng: SeededRNG;
  nextEntityId: number;
  screenFlash: number;
  screenShake: number;
}

export function getBarrelMuzzle(tank: TankState): { x: number; y: number } {
  const rad = (tank.angle * Math.PI) / 180;
  return {
    x: tank.x + Math.cos(rad) * TANK_BARREL_LENGTH,
    y: tank.y - 5 - Math.sin(rad) * TANK_BARREL_LENGTH,
  };
}

export function computeLaunchVelocity(
  angleDeg: number,
  power: number,
  weaponId: WeaponId,
): { vx: number; vy: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const speed = (power / 100) * MAX_LAUNCH_SPEED * WEAPONS[weaponId].speedMultiplier;
  return {
    vx: Math.cos(rad) * speed,
    vy: -Math.sin(rad) * speed,
  };
}

/**
 * Pure ballistic trajectory helper used by Tracer, tests, and AI solver.
 * Simulates a single non-splitting point projectile under gravity, wind, and wallMode.
 */
export function simulateBallisticPath(
  startX: number,
  startY: number,
  vx0: number,
  vy0: number,
  wind: number,
  terrain: Terrain,
  wallMode: ActiveWallMode,
  maxSteps = 480,
): { points: Array<{ x: number; y: number }>; hitX: number; hitY: number; hitGround: boolean } {
  let x = startX;
  let y = startY;
  let vx = vx0;
  let vy = vy0;
  const points: Array<{ x: number; y: number }> = [{ x, y }];
  const w = terrain.width;
  const h = terrain.height;

  for (let step = 0; step < maxSteps; step++) {
    vx += wind * WIND_ACCEL_SCALE * FIXED_DT;
    vy += GRAVITY * FIXED_DT;

    const subSteps = 3;
    const subDt = FIXED_DT / subSteps;
    for (let s = 0; s < subSteps; s++) {
      x += vx * subDt;
      y += vy * subDt;

      if (x < 0 || x >= w) {
        switch (wallMode) {
          case 'open':
            points.push({ x, y });
            return { points, hitX: x, hitY: y, hitGround: false };
          case 'wrap':
            x = ((x % w) + w) % w;
            break;
          case 'bounce':
            if (x < 0) {
              x = -x;
              vx = Math.abs(vx);
            } else {
              x = 2 * w - x - 1;
              vx = -Math.abs(vx);
            }
            break;
          case 'concrete':
            x = Math.max(0, Math.min(w - 1, x));
            points.push({ x, y });
            return { points, hitX: x, hitY: y, hitGround: true };
          default: {
            const _exhaustive: never = wallMode;
            throw new Error(`Unhandled wall mode: ${String(_exhaustive)}`);
          }
        }
      }

      if (y >= h) {
        points.push({ x, y: h - 1 });
        return { points, hitX: x, hitY: h - 1, hitGround: true };
      }

      if (y >= 0 && terrain.isSolid(x, y)) {
        points.push({ x, y });
        return { points, hitX: x, hitY: y, hitGround: true };
      }
    }

    if (step % 2 === 0) {
      points.push({ x, y });
    }
  }

  return { points, hitX: x, hitY: y, hitGround: false };
}

export function getBestOwnedShield(player: PlayerState): ShieldType | null {
  const priority: readonly ShieldType[] = [
    'shield_heavy',
    'shield_medium',
    'shield_light',
    'shield_deflector',
  ];
  for (const s of priority) {
    if (player.items[s] > 0) return s;
  }
  return null;
}

export function activateShield(
  ctx: SimContext,
  tank: TankState,
  player: PlayerState,
  shieldType: ShieldType,
  isAuto = false,
): boolean {
  if (player.items[shieldType] <= 0) return false;
  player.items[shieldType] -= 1;
  const maxHp = ITEMS[shieldType].shieldHp ?? 25;
  tank.shield = {
    type: shieldType,
    hp: maxHp,
    maxHp,
  };
  ctx.sounds.push({ type: 'shield_up', x: tank.x, y: tank.y });
  ctx.floatingTexts.push({
    x: tank.x,
    y: tank.y - 20,
    text: isAuto ? 'AUTO-SHIELD!' : `${ITEMS[shieldType].shortName} UP`,
    color: '#55FFFF',
    age: 0,
    duration: 1.1,
  });
  return true;
}

function tryAutoDefense(ctx: SimContext, tank: TankState): void {
  if (tank.shield !== null || !tank.alive) return;
  const player = ctx.players.find((p) => p.id === tank.playerId);
  if (!player || player.items.auto_defense <= 0) return;
  const best = getBestOwnedShield(player);
  if (!best) return;
  player.items.auto_defense -= 1;
  activateShield(ctx, tank, player, best, true);
}

export function fireWeapon(
  ctx: SimContext,
  tank: TankState,
  weaponId: WeaponId,
  isTracer = false,
): void {
  const muzzle = getBarrelMuzzle(tank);

  if (isTracer) {
    const { vx, vy } = computeLaunchVelocity(tank.angle, tank.power, weaponId);
    const result = simulateBallisticPath(
      muzzle.x,
      muzzle.y,
      vx,
      vy,
      ctx.wind,
      ctx.terrain,
      ctx.wallMode,
    );
    ctx.tracerArcs.push({
      points: result.points,
      age: 0,
      duration: 4.5,
    });
    ctx.sounds.push({ type: 'tracer', x: muzzle.x, y: muzzle.y });
    return;
  }

  if (weaponId === 'railgun') {
    fireRailgun(ctx, tank, muzzle.x, muzzle.y);
    return;
  }

  const { vx, vy } = computeLaunchVelocity(tank.angle, tank.power, weaponId);
  ctx.projectiles.push({
    id: ctx.nextEntityId++,
    ownerId: tank.playerId,
    weaponId,
    x: muzzle.x,
    y: muzzle.y,
    vx,
    vy,
    age: 0,
    isTracer: false,
    isSubmunition: false,
    hasSplit: false,
    bouncesLeft: weaponId === 'bouncer' ? 3 : 0,
    rolling: false,
    rollTimer: 0,
    digging: false,
    digDistance: 0,
    trail: [{ x: muzzle.x, y: muzzle.y }],
    alive: true,
  });
  ctx.sounds.push({ type: 'fire', x: muzzle.x, y: muzzle.y });
}

function fireRailgun(ctx: SimContext, shooter: TankState, sx: number, sy: number): void {
  const rad = (shooter.angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = -Math.sin(rad);
  const stepSize = 2;
  const maxSteps = Math.floor(RAILGUN_RANGE / stepSize);

  let endX = sx;
  let endY = sy;
  let piercedTanks = 0;
  const hitTankIds = new Set<number>();
  let solidTravel = 0;

  for (let i = 1; i <= maxSteps; i++) {
    const px = sx + dx * (i * stepSize);
    const py = sy + dy * (i * stepSize);

    if (px < 0 || px >= ctx.terrain.width || py < 0 || py >= ctx.terrain.height) {
      endX = Math.max(0, Math.min(ctx.terrain.width - 1, px));
      endY = Math.max(0, Math.min(ctx.terrain.height - 1, py));
      break;
    }

    endX = px;
    endY = py;

    // Check tanks along straight line
    for (const tank of ctx.tanks) {
      if (!tank.alive || tank.playerId === shooter.playerId || hitTankIds.has(tank.playerId)) {
        continue;
      }
      const dist = Math.hypot(px - tank.x, py - (tank.y - 5));
      if (dist <= TANK_HIT_RADIUS + 2) {
        hitTankIds.add(tank.playerId);
        applyDamageToTank(ctx, tank, shooter.playerId, WEAPONS.railgun.maxDamage);
        ctx.explosions.push({
          x: px,
          y: py,
          radius: 1,
          maxRadius: 12,
          age: 0,
          duration: 0.25,
          color: '#00FFFF',
          isDirt: false,
        });
        piercedTanks++;
        // Pierces 1 tank (so stops after hitting a 2nd tank)
        if (piercedTanks >= 2) {
          break;
        }
      }
    }
    if (piercedTanks >= 2) break;

    if (ctx.terrain.isSolid(px, py)) {
      ctx.terrain.carveCircle(px, py, 4, false);
      solidTravel += stepSize;
      if (solidTravel >= 18) {
        ctx.terrain.settleDirt(Math.floor(px - 12), Math.ceil(px + 12));
        break;
      }
    }
  }

  ctx.beams.push({
    x1: sx,
    y1: sy,
    x2: endX,
    y2: endY,
    age: 0,
    duration: 0.35,
    color: '#00FFFF',
  });
  ctx.sounds.push({ type: 'railgun', x: sx, y: sy });
}

export function stepPhysics(ctx: SimContext, dt = FIXED_DT): void {
  // Decay screen effects
  if (ctx.screenFlash > 0) ctx.screenFlash = Math.max(0, ctx.screenFlash - dt);
  if (ctx.screenShake > 0) ctx.screenShake = Math.max(0, ctx.screenShake - dt * 24);

  // Step projectiles
  const spawned: Projectile[] = [];
  for (const p of ctx.projectiles) {
    if (!p.alive) continue;
    stepSingleProjectile(ctx, p, dt, spawned);
  }
  if (spawned.length > 0) {
    ctx.projectiles.push(...spawned);
  }
  ctx.projectiles = ctx.projectiles.filter((p) => p.alive);

  // Step napalm particles
  stepNapalm(ctx, dt);

  // Step falling tanks
  stepTanksGravity(ctx, dt);

  // Step visual effects
  for (const e of ctx.explosions) e.age += dt;
  ctx.explosions = ctx.explosions.filter((e) => e.age < e.duration);

  for (const b of ctx.beams) b.age += dt;
  ctx.beams = ctx.beams.filter((b) => b.age < b.duration);

  for (const ft of ctx.floatingTexts) {
    ft.age += dt;
    ft.y -= 18 * dt;
  }
  ctx.floatingTexts = ctx.floatingTexts.filter((ft) => ft.age < ft.duration);

  for (const tr of ctx.tracerArcs) tr.age += dt;
  ctx.tracerArcs = ctx.tracerArcs.filter((tr) => tr.age < tr.duration);
}

function stepSingleProjectile(
  ctx: SimContext,
  p: Projectile,
  dt: number,
  spawned: Projectile[],
): void {
  p.age += dt;

  // Safety cap against infinite wrap/bounce loops
  if (p.age > 14) {
    p.alive = false;
    return;
  }

  // Rolling mode for Roller weapon
  if (p.rolling) {
    stepRoller(ctx, p, dt);
    return;
  }

  // Digging mode for Digger weapon
  if (p.digging) {
    stepDigger(ctx, p, dt);
    return;
  }

  // Splitter (MIRV) splits at apex of arc
  if (p.weaponId === 'splitter' && !p.hasSplit && !p.isSubmunition && p.age > 0.14 && p.vy >= 0) {
    p.hasSplit = true;
    p.alive = false;
    const offsets = [-52, -26, 0, 26, 52];
    for (const ox of offsets) {
      spawned.push({
        id: ctx.nextEntityId++,
        ownerId: p.ownerId,
        weaponId: 'splitter',
        x: p.x,
        y: p.y,
        vx: p.vx + ox,
        vy: p.vy - 12,
        age: 0.15,
        isTracer: false,
        isSubmunition: true,
        hasSplit: true,
        bouncesLeft: 0,
        rolling: false,
        rollTimer: 0,
        digging: false,
        digDistance: 0,
        trail: [{ x: p.x, y: p.y }],
        alive: true,
      });
    }
    ctx.sounds.push({ type: 'fire', x: p.x, y: p.y });
    return;
  }

  // Homing missile steers toward nearest enemy near end of flight
  if (p.weaponId === 'homing_missile' && p.age > 0.35 && p.vy > -35) {
    let bestTank: TankState | null = null;
    let bestDist = 175;
    for (const t of ctx.tanks) {
      if (!t.alive || t.playerId === p.ownerId) continue;
      const d = Math.hypot(t.x - p.x, t.y - 5 - p.y);
      if (d < bestDist) {
        bestDist = d;
        bestTank = t;
      }
    }
    if (bestTank) {
      const speed = Math.hypot(p.vx, p.vy) || 120;
      const desiredAngle = Math.atan2(bestTank.y - 5 - p.y, bestTank.x - p.x);
      const currentAngle = Math.atan2(p.vy, p.vx);
      let diff = desiredAngle - currentAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = 2.4 * dt;
      const newAngle = currentAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
      p.vx = Math.cos(newAngle) * speed;
      p.vy = Math.sin(newAngle) * speed;
    }
  }

  // Apply wind & gravity
  p.vx += ctx.wind * WIND_ACCEL_SCALE * dt;
  p.vy += GRAVITY * dt;

  const subSteps = 3;
  const subDt = dt / subSteps;
  const w = ctx.terrain.width;
  const h = ctx.terrain.height;

  for (let s = 0; s < subSteps; s++) {
    p.x += p.vx * subDt;
    p.y += p.vy * subDt;

    // Wall handling
    if (p.x < 0 || p.x >= w) {
      switch (ctx.wallMode) {
        case 'open':
          p.alive = false;
          return;
        case 'wrap':
          p.x = ((p.x % w) + w) % w;
          break;
        case 'bounce':
          if (p.x < 0) {
            p.x = -p.x;
            p.vx = Math.abs(p.vx);
          } else {
            p.x = 2 * w - p.x - 1;
            p.vx = -Math.abs(p.vx);
          }
          ctx.sounds.push({ type: 'bounce' });
          break;
        case 'concrete':
          p.x = Math.max(0, Math.min(w - 1, p.x));
          detonateProjectile(ctx, p, spawned);
          return;
        default: {
          const _exhaustive: never = ctx.wallMode;
          throw new Error(`Unhandled wall mode: ${String(_exhaustive)}`);
        }
      }
    }

    // Check tank hit & Deflector Shield
    if (p.age > 0.08) {
      for (const tank of ctx.tanks) {
        if (!tank.alive) continue;
        const dist = Math.hypot(p.x - tank.x, p.y - (tank.y - 5));

        // Deflector Shield check (including Auto-Defense triggering Deflector)
        if (dist <= SHIELD_RADIUS) {
          if (tank.shield === null && tank.playerId !== p.ownerId) {
            tryAutoDefense(ctx, tank);
          }
          if (tank.shield !== null && tank.shield.type === 'shield_deflector') {
            const nx = (p.x - tank.x) / (dist || 1);
            const ny = (p.y - (tank.y - 5)) / (dist || 1);
            const dot = p.vx * nx + p.vy * ny;
            if (dot < 0) {
              p.vx -= 2 * dot * nx;
              p.vy -= 2 * dot * ny;
              p.x = tank.x + nx * (SHIELD_RADIUS + 2);
              p.y = tank.y - 5 + ny * (SHIELD_RADIUS + 2);
              tank.shield = null;
              ctx.sounds.push({ type: 'deflect' });
              ctx.floatingTexts.push({
                x: tank.x,
                y: tank.y - 22,
                text: 'DEFLECTED!',
                color: '#55FFFF',
                age: 0,
                duration: 1.0,
              });
              return;
            }
          }
        }

        if (dist <= TANK_HIT_RADIUS) {
          detonateProjectile(ctx, p, spawned);
          return;
        }
      }
    }

    // Bottom of map or water
    if (p.y >= h) {
      p.y = h - 1;
      detonateProjectile(ctx, p, spawned);
      return;
    }

    if (ctx.terrain.isWater(p.x, p.y)) {
      p.alive = false;
      ctx.explosions.push({
        x: p.x,
        y: ctx.terrain.waterLevel,
        radius: 1,
        maxRadius: 10,
        age: 0,
        duration: 0.25,
        color: '#55FFFF',
        isDirt: false,
      });
      return;
    }

    // Terrain impact
    if (p.y >= 0 && ctx.terrain.isSolid(p.x, p.y)) {
      if (p.weaponId === 'roller') {
        p.rolling = true;
        p.y = ctx.terrain.getSurfaceY(p.x) - 1;
        const dir = ctx.terrain.getDownhillDirection(p.x);
        p.vx = dir !== 0 ? dir * 75 : Math.sign(p.vx || 1) * 45;
        p.vy = 0;
        return;
      }

      if (p.weaponId === 'digger') {
        p.digging = true;
        const mag = Math.hypot(p.vx, p.vy) || 1;
        p.vx = (p.vx / mag) * 75;
        p.vy = (p.vy / mag) * 75;
        return;
      }

      if (p.weaponId === 'bouncer' && p.bouncesLeft > 1) {
        p.bouncesLeft -= 1;
        applyExplosion(ctx, p.x, p.y, WEAPONS.bouncer.blastRadius, WEAPONS.bouncer.maxDamage, p.ownerId, WEAPONS.bouncer.color);
        p.y -= 3;
        p.vy = -Math.max(70, Math.abs(p.vy) * 0.65);
        p.vx *= 0.78;
        ctx.sounds.push({ type: 'bounce' });
        return;
      }

      detonateProjectile(ctx, p, spawned);
      return;
    }
  }

  p.trail.push({ x: p.x, y: p.y });
  if (p.trail.length > 26) p.trail.shift();
}

function stepRoller(ctx: SimContext, p: Projectile, dt: number): void {
  p.rollTimer += dt;
  const dir = ctx.terrain.getDownhillDirection(p.x);
  if (dir !== 0) {
    p.vx = dir * 82;
  } else {
    p.vx *= 0.88;
  }
  p.x += p.vx * dt;

  if (p.x <= 1 || p.x >= ctx.terrain.width - 2) {
    detonateProjectile(ctx, p, []);
    return;
  }

  const surfY = ctx.terrain.getSurfaceY(p.x);
  p.y = surfY - 1;
  p.trail.push({ x: p.x, y: p.y });
  if (p.trail.length > 18) p.trail.shift();

  // Check tank collision
  for (const t of ctx.tanks) {
    if (!t.alive) continue;
    if (Math.hypot(p.x - t.x, p.y - (t.y - 5)) <= TANK_HIT_RADIUS + 2) {
      detonateProjectile(ctx, p, []);
      return;
    }
  }

  if (ctx.terrain.isWater(p.x, p.y + 2)) {
    p.alive = false;
    return;
  }

  if (Math.abs(p.vx) < 12 || p.rollTimer > 2.8) {
    detonateProjectile(ctx, p, []);
  }
}

function stepDigger(ctx: SimContext, p: Projectile, dt: number): void {
  const stepDist = Math.hypot(p.vx * dt, p.vy * dt);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.digDistance += stepDist;

  // Carve tunnel without collapsing roof above
  ctx.terrain.carveCircle(p.x, p.y, 4, false);
  p.trail.push({ x: p.x, y: p.y });
  if (p.trail.length > 20) p.trail.shift();

  for (const t of ctx.tanks) {
    if (!t.alive) continue;
    if (Math.hypot(p.x - t.x, p.y - (t.y - 5)) <= TANK_HIT_RADIUS) {
      detonateProjectile(ctx, p, []);
      return;
    }
  }

  if (
    p.digDistance >= 34 ||
    p.x <= 2 ||
    p.x >= ctx.terrain.width - 3 ||
    p.y >= ctx.terrain.height - 3
  ) {
    detonateProjectile(ctx, p, []);
  }
}

function detonateProjectile(ctx: SimContext, p: Projectile, spawned: Projectile[]): void {
  p.alive = false;
  const def = WEAPONS[p.weaponId];

  // Record impact X for CPU Intelligence-3 miss adjustment
  const shooterTank = ctx.tanks.find((t) => t.playerId === p.ownerId);
  if (shooterTank && !p.isSubmunition) {
    shooterTank.cpuMemory.lastImpactX = p.x;
  }

  switch (p.weaponId) {
    case 'dirt_bomb': {
      ctx.terrain.addDirtCircle(p.x, p.y, def.blastRadius);
      ctx.explosions.push({
        x: p.x,
        y: p.y,
        radius: 1,
        maxRadius: def.blastRadius,
        age: 0,
        duration: 0.35,
        color: def.color,
        isDirt: true,
      });
      ctx.sounds.push({ type: 'dirt', x: p.x, y: p.y });
      return;
    }
    case 'cluster_bomb': {
      applyExplosion(ctx, p.x, p.y, def.blastRadius, def.maxDamage, p.ownerId, def.color);
      if (!p.isSubmunition) {
        for (let i = 0; i < 8; i++) {
          const frac = (i / 7) * 2 - 1; // -1 .. +1
          spawned.push({
            id: ctx.nextEntityId++,
            ownerId: p.ownerId,
            weaponId: 'cluster_bomb',
            x: p.x,
            y: Math.max(2, p.y - 4),
            vx: frac * 115 + ctx.rng.range(-12, 12),
            vy: -115 - Math.abs(1 - Math.abs(frac)) * 55 + ctx.rng.range(-15, 15),
            age: 0.05,
            isTracer: false,
            isSubmunition: true,
            hasSplit: true,
            bouncesLeft: 0,
            rolling: false,
            rollTimer: 0,
            digging: false,
            digDistance: 0,
            trail: [{ x: p.x, y: p.y }],
            alive: true,
          });
        }
      }
      return;
    }
    case 'napalm': {
      applyExplosion(ctx, p.x, p.y, def.blastRadius, def.maxDamage, p.ownerId, def.color);
      for (let i = 0; i < 14; i++) {
        ctx.napalm.push({
          id: ctx.nextEntityId++,
          ownerId: p.ownerId,
          x: p.x + ctx.rng.range(-10, 10),
          y: Math.max(2, p.y - 4),
          vx: ctx.rng.range(-55, 55),
          vy: ctx.rng.range(-65, -15),
          life: 0,
          maxLife: ctx.rng.range(1.9, 2.7),
          damageTick: 0,
        });
      }
      ctx.sounds.push({ type: 'napalm', x: p.x, y: p.y });
      return;
    }
    case 'earthquake': {
      ctx.terrain.applyEarthquake(p.x, def.blastRadius, ctx.rng);
      ctx.screenShake = Math.max(ctx.screenShake, 14);
      ctx.explosions.push({
        x: p.x,
        y: p.y,
        radius: 1,
        maxRadius: def.blastRadius,
        age: 0,
        duration: 0.45,
        color: def.color,
        isDirt: false,
      });
      ctx.sounds.push({ type: 'earthquake', x: p.x, y: p.y });
      // Nudge nearby tanks downhill and apply light shock damage
      for (const t of ctx.tanks) {
        if (!t.alive) continue;
        const d = Math.abs(t.x - p.x);
        if (d < def.blastRadius) {
          const factor = 1 - d / def.blastRadius;
          const dir = ctx.terrain.getDownhillDirection(t.x) || (t.x >= p.x ? 1 : -1);
          t.x = Math.max(10, Math.min(ctx.terrain.width - 10, t.x + dir * (6 + factor * 14)));
          const shockDmg = Math.round(def.maxDamage * factor);
          if (shockDmg > 0) {
            applyDamageToTank(ctx, t, p.ownerId, shockDmg);
          }
        }
      }
      return;
    }
    case 'nuke': {
      ctx.screenFlash = 0.55;
      ctx.screenShake = Math.max(ctx.screenShake, 14);
      applyExplosion(ctx, p.x, p.y, def.blastRadius, def.maxDamage, p.ownerId, def.color, 'explosion_nuke');
      return;
    }
    case 'mini_nuke': {
      ctx.screenShake = Math.max(ctx.screenShake, 8);
      applyExplosion(ctx, p.x, p.y, def.blastRadius, def.maxDamage, p.ownerId, def.color, 'explosion_large');
      return;
    }
    case 'heavy_shell':
    case 'digger':
    case 'roller':
    case 'homing_missile': {
      applyExplosion(ctx, p.x, p.y, def.blastRadius, def.maxDamage, p.ownerId, def.color, 'explosion_medium');
      return;
    }
    case 'shell':
    case 'splitter':
    case 'bouncer':
    case 'railgun': {
      applyExplosion(ctx, p.x, p.y, def.blastRadius, def.maxDamage, p.ownerId, def.color, 'explosion_small');
      return;
    }
    default: {
      const _exhaustive: never = p.weaponId;
      throw new Error(`Unhandled weapon id: ${String(_exhaustive)}`);
    }
  }
}

export function applyExplosion(
  ctx: SimContext,
  cx: number,
  cy: number,
  radius: number,
  maxDamage: number,
  attackerId: number,
  color: string,
  sound: SoundEvent['type'] = 'explosion_small',
): void {
  ctx.terrain.carveCircle(cx, cy, radius, true);
  ctx.explosions.push({
    x: cx,
    y: cy,
    radius: 1,
    maxRadius: radius,
    age: 0,
    duration: Math.min(0.65, 0.25 + radius * 0.005),
    color,
    isDirt: false,
  });
  ctx.sounds.push({ type: sound, x: cx, y: cy });

  const damageRadius = radius + TANK_HIT_RADIUS;
  for (const tank of ctx.tanks) {
    if (!tank.alive) continue;
    const dist = Math.hypot(tank.x - cx, tank.y - 5 - cy);
    if (dist <= damageRadius) {
      const falloff = Math.max(0.15, 1 - dist / damageRadius);
      const rawDamage = Math.round(maxDamage * falloff);
      if (rawDamage > 0) {
        applyDamageToTank(ctx, tank, attackerId, rawDamage);
      }
    }
  }
}

export function applyDamageToTank(
  ctx: SimContext,
  victim: TankState,
  attackerId: number,
  rawDamage: number,
): number {
  if (!victim.alive || rawDamage <= 0) return 0;

  // Trigger Auto-Defense if available before taking damage
  if (victim.shield === null) {
    tryAutoDefense(ctx, victim);
  }

  let remaining = rawDamage;
  if (victim.shield !== null && victim.shield.type !== 'shield_deflector') {
    const absorbed = Math.min(victim.shield.hp, remaining);
    victim.shield.hp -= absorbed;
    remaining -= absorbed;
    if (victim.shield.hp <= 0) {
      victim.shield = null;
      ctx.floatingTexts.push({
        x: victim.x,
        y: victim.y - 26,
        text: 'SHIELD BROKE',
        color: '#55FFFF',
        age: 0,
        duration: 0.9,
      });
    }
  }

  const dealt = Math.min(victim.hp, remaining);
  victim.hp = Math.max(0, victim.hp - dealt);

  if (dealt > 0) {
    ctx.floatingTexts.push({
      x: victim.x,
      y: victim.y - 16,
      text: `-${dealt}`,
      color: '#FF5555',
      age: 0,
      duration: 1.0,
    });

    // Economy & stats
    const attackerPlayer = ctx.players.find((p) => p.id === attackerId);
    const attackerTank = ctx.tanks.find((t) => t.playerId === attackerId);
    if (attackerId === victim.playerId) {
      // Self-damage penalty
      const penalty = dealt * ECONOMY.selfDamagePenaltyPerHp;
      if (attackerPlayer) {
        attackerPlayer.money = Math.max(0, attackerPlayer.money - penalty);
      }
      victim.roundSelfDamage += dealt;
      victim.roundCashEarned -= penalty;
    } else if (attackerId >= 0) {
      const reward = dealt * ECONOMY.damageRewardPerHp;
      if (attackerPlayer) {
        attackerPlayer.money += reward;
        attackerPlayer.totalEarnings += reward;
        attackerPlayer.totalDamage += dealt;
      }
      if (attackerTank) {
        attackerTank.roundDamage += dealt;
        attackerTank.roundCashEarned += reward;
      }
      victim.cpuMemory.lastAttackerId = attackerId;
    }
  }

  if (victim.hp <= 0 && victim.alive) {
    destroyTank(ctx, victim, attackerId);
  }

  return dealt;
}

export function destroyTank(ctx: SimContext, victim: TankState, attackerId: number): void {
  if (!victim.alive) return;
  victim.alive = false;
  victim.hp = 0;
  victim.shield = null;

  if (attackerId >= 0 && attackerId !== victim.playerId) {
    const attackerPlayer = ctx.players.find((p) => p.id === attackerId);
    const attackerTank = ctx.tanks.find((t) => t.playerId === attackerId);
    if (attackerPlayer) {
      attackerPlayer.money += ECONOMY.killBonus;
      attackerPlayer.totalEarnings += ECONOMY.killBonus;
      attackerPlayer.totalKills += 1;
    }
    if (attackerTank) {
      attackerTank.roundKills += 1;
      attackerTank.roundCashEarned += ECONOMY.killBonus;
    }
    ctx.floatingTexts.push({
      x: victim.x,
      y: victim.y - 28,
      text: `+$${ECONOMY.killBonus} KILL`,
      color: '#FFFF55',
      age: 0,
      duration: 1.3,
    });
  }

  ctx.sounds.push({ type: 'tank_destroy', x: victim.x, y: victim.y });
  if (!ctx.killEvents) ctx.killEvents = [];
  ctx.killEvents.push({
    killerId: attackerId,
    victimId: victim.playerId,
    x: victim.x,
    y: victim.y,
  });
  // Small death explosion that damages nearby tanks
  applyExplosion(ctx, victim.x, victim.y - 4, 24, 30, victim.playerId, '#FFAA00', 'explosion_medium');
}

function stepNapalm(ctx: SimContext, dt: number): void {
  for (const n of ctx.napalm) {
    n.life += dt;
    n.damageTick += dt;

    if (ctx.terrain.isSolid(n.x, n.y + 1)) {
      const dir = ctx.terrain.getDownhillDirection(n.x);
      n.vx = dir !== 0 ? dir * 42 : n.vx * 0.7;
      n.vy = 0;
      n.x += n.vx * dt;
      n.x = Math.max(1, Math.min(ctx.terrain.width - 2, n.x));
      n.y = ctx.terrain.getSurfaceY(n.x) - 1;
    } else {
      n.vy += GRAVITY * 0.85 * dt;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      n.x = Math.max(1, Math.min(ctx.terrain.width - 2, n.x));
      if (n.y >= ctx.terrain.height - 1) {
        n.y = ctx.terrain.height - 1;
        n.vy = 0;
      }
    }

    if (ctx.terrain.isWater(n.x, n.y + 1)) {
      n.life = n.maxLife;
      continue;
    }

    if (n.damageTick >= 0.28) {
      n.damageTick = 0;
      for (const t of ctx.tanks) {
        if (!t.alive) continue;
        if (Math.hypot(n.x - t.x, n.y - (t.y - 4)) <= 13) {
          applyDamageToTank(ctx, t, n.ownerId, 4);
        }
      }
    }
  }
  ctx.napalm = ctx.napalm.filter((n) => n.life < n.maxLife);
}

function stepTanksGravity(ctx: SimContext, dt: number): void {
  for (const tank of ctx.tanks) {
    if (!tank.alive) continue;

    // Check lethal water on Islands
    if (ctx.terrain.hasWater && tank.y >= ctx.terrain.waterLevel) {
      ctx.floatingTexts.push({
        x: tank.x,
        y: ctx.terrain.waterLevel - 14,
        text: 'SPLASH!',
        color: '#55FFFF',
        age: 0,
        duration: 1.2,
      });
      destroyTank(ctx, tank, -1);
      continue;
    }

    const groundY = ctx.terrain.getGroundBelow(tank.x, tank.y);
    if (groundY > tank.y + 1) {
      if (!tank.falling) {
        tank.falling = true;
        tank.fallStartY = tank.y;
        const player = ctx.players.find((p) => p.id === tank.playerId);
        tank.parachuteDeployed = Boolean(player && player.items.parachute > 0);
      }
      const fallSpeed = tank.parachuteDeployed ? 55 : 155;
      tank.y = Math.min(groundY, tank.y + fallSpeed * dt);
    } else if (tank.falling) {
      tank.y = groundY;
      tank.falling = false;
      const fallDist = tank.y - tank.fallStartY;
      if (fallDist > 12) {
        const player = ctx.players.find((p) => p.id === tank.playerId);
        if (tank.parachuteDeployed && player && player.items.parachute > 0) {
          player.items.parachute -= 1;
          ctx.floatingTexts.push({
            x: tank.x,
            y: tank.y - 20,
            text: 'CHUTE SAVED',
            color: '#55FF55',
            age: 0,
            duration: 1.0,
          });
        } else {
          const fallDmg = Math.round((fallDist - 12) * 0.8);
          if (fallDmg > 0) {
            applyDamageToTank(ctx, tank, -1, fallDmg);
          }
        }
      }
      tank.parachuteDeployed = false;
    }
  }
}

export function isSimulationSettled(ctx: SimContext): boolean {
  if (ctx.projectiles.length > 0) return false;
  if (ctx.napalm.length > 0) return false;
  if (ctx.explosions.length > 0) return false;
  if (ctx.beams.length > 0) return false;
  for (const t of ctx.tanks) {
    if (t.alive && t.falling) return false;
  }
  return true;
}

/**
 * Move a tank left or right by 1 step if it has fuel and the slope is climbable.
 */
export function moveTank(ctx: SimContext, tank: TankState, dir: -1 | 1): boolean {
  if (!tank.alive || tank.falling || tank.fuel <= 0) return false;
  const nextX = tank.x + dir * 2;
  if (nextX < 10 || nextX > ctx.terrain.width - 11) return false;

  const nextSurface = ctx.terrain.getSurfaceY(nextX);
  // Can climb slopes up to 5 px per 2 px horizontal step
  if (nextSurface < tank.y - 5) return false;
  if (ctx.terrain.hasWater && nextSurface >= ctx.terrain.waterLevel) return false;

  tank.x = nextX;
  tank.y = nextSurface;
  tank.fuel = Math.max(0, tank.fuel - 1);
  ctx.sounds.push({ type: 'move', x: tank.x, y: tank.y });
  return true;
}
