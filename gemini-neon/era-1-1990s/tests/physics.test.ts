import { describe, expect, it } from 'vitest';
import {
  computeLaunchVelocity,
  fireWeapon,
  FIXED_DT,
  isSimulationSettled,
  simulateBallisticPath,
  stepPhysics,
} from '../src/engine/physics';
import type { SimContext } from '../src/engine/physics';
import { SeededRNG } from '../src/engine/prng';
import { Terrain } from '../src/engine/terrain';
import {
  CPU_PRESETS,
  createInitialItems,
  createInitialWeapons,
  ECONOMY,
  MAX_HP,
  PLAYER_COLORS,
} from '../src/engine/catalog';
import type { ActiveWallMode, PlayerState, TankState } from '../src/engine/types';

function makeTestContext(wallMode: ActiveWallMode = 'open', wind = 0): SimContext {
  const rng = new SeededRNG('physics-test');
  const terrain = new Terrain('rolling_hills', rng);
  // Make a clean flat floor at y = 320 for predictable physics tests
  terrain.cells.fill(0);
  for (let y = 320; y < terrain.height; y++) {
    for (let x = 0; x < terrain.width; x++) {
      terrain.cells[y * terrain.width + x] = 2;
    }
  }

  const players: PlayerState[] = [0, 1].map((id) => ({
    id,
    name: `P${id + 1}`,
    color: PLAYER_COLORS[id],
    type: 'human',
    cpu: { ...CPU_PRESETS[2] },
    money: ECONOMY.startingMoney,
    totalEarnings: ECONOMY.startingMoney,
    roundWins: 0,
    totalKills: 0,
    totalDamage: 0,
    weapons: createInitialWeapons(),
    items: createInitialItems(),
    selectedWeapon: 'shell',
  }));

  const tanks: TankState[] = [
    {
      playerId: 0,
      x: 120,
      y: 320,
      hp: MAX_HP,
      maxHp: MAX_HP,
      angle: 45,
      power: 60,
      fuel: 40,
      alive: true,
      falling: false,
      fallStartY: 320,
      parachuteDeployed: false,
      shield: null,
      roundDamage: 0,
      roundKills: 0,
      roundSelfDamage: 0,
      roundCashEarned: 0,
      cpuMemory: {
        lastTargetId: null,
        lastAngle: 45,
        lastPower: 60,
        lastImpactX: null,
        lastAttackerId: null,
      },
    },
    {
      playerId: 1,
      x: 340,
      y: 320,
      hp: MAX_HP,
      maxHp: MAX_HP,
      angle: 135,
      power: 60,
      fuel: 40,
      alive: true,
      falling: false,
      fallStartY: 320,
      parachuteDeployed: false,
      shield: null,
      roundDamage: 0,
      roundKills: 0,
      roundSelfDamage: 0,
      roundCashEarned: 0,
      cpuMemory: {
        lastTargetId: null,
        lastAngle: 135,
        lastPower: 60,
        lastImpactX: null,
        lastAttackerId: null,
      },
    },
  ];

  return {
    terrain,
    wallMode,
    wind,
    players,
    tanks,
    projectiles: [],
    napalm: [],
    explosions: [],
    beams: [],
    floatingTexts: [],
    tracerArcs: [],
    sounds: [],
    rng,
    nextEntityId: 1,
    screenFlash: 0,
    screenShake: 0,
  };
}

describe('Projectile physics, wind, walls, and weapons', () => {
  it('follows ballistic arc under gravity and deflects with wind', () => {
    const ctxCalm = makeTestContext('open', 0);
    const { vx, vy } = computeLaunchVelocity(45, 55, 'shell');
    const calm = simulateBallisticPath(120, 305, vx, vy, 0, ctxCalm.terrain, 'open');
    const tailwind = simulateBallisticPath(120, 305, vx, vy, 30, ctxCalm.terrain, 'open');
    const headwind = simulateBallisticPath(120, 305, vx, vy, -30, ctxCalm.terrain, 'open');

    expect(calm.hitGround).toBe(true);
    expect(tailwind.hitX).toBeGreaterThan(calm.hitX + 20);
    expect(headwind.hitX).toBeLessThan(calm.hitX - 20);
  });

  it('handles Open, Wrap, Bounce, and Concrete wall modes correctly', () => {
    const { vx, vy } = computeLaunchVelocity(25, 100, 'shell');

    const openCtx = makeTestContext('open', 0);
    const openRes = simulateBallisticPath(600, 200, vx, vy, 0, openCtx.terrain, 'open');
    expect(openRes.hitGround).toBe(false);

    const wrapCtx = makeTestContext('wrap', 0);
    const wrapRes = simulateBallisticPath(600, 200, vx, vy, 0, wrapCtx.terrain, 'wrap');
    expect(wrapRes.hitGround).toBe(true);
    expect(wrapRes.hitX).toBeLessThan(500);

    const bounceCtx = makeTestContext('bounce', 0);
    const bounceRes = simulateBallisticPath(600, 200, vx, vy, 0, bounceCtx.terrain, 'bounce');
    expect(bounceRes.hitGround).toBe(true);
    expect(bounceRes.hitX).toBeLessThan(600);

    const concreteCtx = makeTestContext('concrete', 0);
    const concreteRes = simulateBallisticPath(600, 200, vx, vy, 0, concreteCtx.terrain, 'concrete');
    expect(concreteRes.hitGround).toBe(true);
    expect(concreteRes.hitX).toBeGreaterThanOrEqual(638);
  });

  it('Splitter (MIRV) splits into 5 warheads at apex', () => {
    const ctx = makeTestContext('open', 0);
    ctx.tanks[0].angle = 65;
    ctx.tanks[0].power = 60;
    fireWeapon(ctx, ctx.tanks[0], 'splitter', false);

    let maxProjs = 0;
    for (let i = 0; i < 300; i++) {
      stepPhysics(ctx, FIXED_DT);
      if (ctx.projectiles.length > maxProjs) maxProjs = ctx.projectiles.length;
      if (isSimulationSettled(ctx)) break;
    }
    expect(maxProjs).toBe(5);
  });

  it('Cluster Bomb bursts into 8 bomblets on impact', () => {
    const ctx = makeTestContext('open', 0);
    ctx.tanks[0].angle = 55;
    ctx.tanks[0].power = 50;
    fireWeapon(ctx, ctx.tanks[0], 'cluster_bomb', false);

    let maxProjs = 0;
    for (let i = 0; i < 400; i++) {
      stepPhysics(ctx, FIXED_DT);
      if (ctx.projectiles.length > maxProjs) maxProjs = ctx.projectiles.length;
      if (isSimulationSettled(ctx)) break;
    }
    expect(maxProjs).toBe(8);
  });

  it('Bouncer bounces 3 times, exploding on each bounce', () => {
    const ctx = makeTestContext('open', 0);
    ctx.tanks[0].angle = 45;
    ctx.tanks[0].power = 45;
    fireWeapon(ctx, ctx.tanks[0], 'bouncer', false);

    let bounceExplosions = 0;
    for (let i = 0; i < 500; i++) {
      const prevExp = ctx.explosions.length;
      stepPhysics(ctx, FIXED_DT);
      if (ctx.explosions.length > prevExp) {
        bounceExplosions += ctx.explosions.length - prevExp;
      }
      if (isSimulationSettled(ctx)) break;
    }
    expect(bounceExplosions).toBe(3);
  });

  it('Dirt Bomb adds dirt and deals 0 damage', () => {
    const ctx = makeTestContext('open', 0);
    const beforeCells = ctx.terrain.countSolidCells();
    ctx.tanks[0].angle = 45;
    ctx.tanks[0].power = 40;
    fireWeapon(ctx, ctx.tanks[0], 'dirt_bomb', false);

    for (let i = 0; i < 400; i++) {
      stepPhysics(ctx, FIXED_DT);
      if (isSimulationSettled(ctx)) break;
    }
    expect(ctx.terrain.countSolidCells()).toBeGreaterThan(beforeCells);
    expect(ctx.tanks[1].hp).toBe(MAX_HP);
  });

  it('Railgun fires straight ignoring gravity/wind and pierces 1 tank', () => {
    const ctx = makeTestContext('open', 50);
    // Add a 3rd tank behind tank 1 along horizontal line
    ctx.tanks[1].x = 200;
    ctx.tanks.push({
      ...ctx.tanks[1],
      playerId: 2,
      x: 260,
      hp: MAX_HP,
    });
    ctx.players.push({ ...ctx.players[1], id: 2, name: 'P3' });

    ctx.tanks[0].angle = 0;
    ctx.tanks[0].power = 100;
    fireWeapon(ctx, ctx.tanks[0], 'railgun', false);

    expect(ctx.tanks[1].hp).toBeLessThan(MAX_HP);
    expect(ctx.tanks[2].hp).toBeLessThan(MAX_HP);
    expect(ctx.beams.length).toBe(1);
  });

  it('Nuke triggers screen flash and large crater', () => {
    const ctx = makeTestContext('open', 0);
    const before = ctx.terrain.countSolidCells();
    ctx.tanks[0].angle = 50;
    ctx.tanks[0].power = 45;
    fireWeapon(ctx, ctx.tanks[0], 'nuke', false);

    let sawFlash = false;
    for (let i = 0; i < 400; i++) {
      stepPhysics(ctx, FIXED_DT);
      if (ctx.screenFlash > 0) sawFlash = true;
      if (isSimulationSettled(ctx)) break;
    }
    expect(sawFlash).toBe(true);
    expect(ctx.terrain.countSolidCells()).toBeLessThan(before - 3000);
  });
});
