import { describe, expect, it } from 'vitest';
import {
  CPU_PRESETS,
  createInitialItems,
  createInitialWeapons,
  ECONOMY,
  MAX_HP,
  PLAYER_COLORS,
} from '../src/engine/catalog';
import { activateShield, applyDamageToTank, FIXED_DT, stepPhysics } from '../src/engine/physics';
import type { SimContext } from '../src/engine/physics';
import { SeededRNG } from '../src/engine/prng';
import { Terrain } from '../src/engine/terrain';
import type { PlayerState, TankState } from '../src/engine/types';

function makeEconomyContext(): SimContext {
  const rng = new SeededRNG('econ-test');
  const terrain = new Terrain('rolling_hills', rng);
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
  const tanks: TankState[] = players.map((p, i) => ({
    playerId: p.id,
    x: 150 + i * 200,
    y: terrain.flattenPad(150 + i * 200, 10),
    hp: MAX_HP,
    maxHp: MAX_HP,
    angle: 45,
    power: 50,
    fuel: 40,
    alive: true,
    falling: false,
    fallStartY: 200,
    parachuteDeployed: false,
    shield: null,
    roundDamage: 0,
    roundKills: 0,
    roundSelfDamage: 0,
    roundCashEarned: 0,
    cpuMemory: {
      lastTargetId: null,
      lastAngle: 45,
      lastPower: 50,
      lastImpactX: null,
      lastAttackerId: null,
    },
  }));
  return {
    terrain,
    wallMode: 'open',
    wind: 0,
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

describe('Damage, shields, deflector, auto-defense, and economy tables', () => {
  it('awards money for enemy damage & kills, and penalizes self-damage', () => {
    const ctx = makeEconomyContext();
    const startCash = ctx.players[0].money;

    // Deal 40 enemy damage
    applyDamageToTank(ctx, ctx.tanks[1], 0, 40);
    expect(ctx.tanks[1].hp).toBe(60);
    expect(ctx.players[0].money).toBe(startCash + 40 * ECONOMY.damageRewardPerHp);

    // Finish enemy off (60 dmg + kill bonus)
    applyDamageToTank(ctx, ctx.tanks[1], 0, 80);
    expect(ctx.tanks[1].alive).toBe(false);
    expect(ctx.players[0].money).toBe(
      startCash + 100 * ECONOMY.damageRewardPerHp + ECONOMY.killBonus,
    );

    // Self-damage penalty
    const beforeSelf = ctx.players[0].money;
    applyDamageToTank(ctx, ctx.tanks[0], 0, 20);
    expect(ctx.players[0].money).toBe(beforeSelf - 20 * ECONOMY.selfDamagePenaltyPerHp);
  });

  it('Light/Medium/Heavy shields soak 25/50/100 damage before breaking', () => {
    const cases = [
      { type: 'shield_light' as const, absorb: 25 },
      { type: 'shield_medium' as const, absorb: 50 },
      { type: 'shield_heavy' as const, absorb: 100 },
    ];
    for (const c of cases) {
      const ctx = makeEconomyContext();
      ctx.players[1].items[c.type] = 1;
      activateShield(ctx, ctx.tanks[1], ctx.players[1], c.type);
      applyDamageToTank(ctx, ctx.tanks[1], 0, c.absorb + 15);
      expect(ctx.tanks[1].shield).toBeNull();
      expect(ctx.tanks[1].hp).toBe(MAX_HP - 15);
    }
  });

  it('Auto-Defense raises best owned shield before damage is applied', () => {
    const ctx = makeEconomyContext();
    ctx.players[1].items.auto_defense = 1;
    ctx.players[1].items.shield_medium = 1;

    applyDamageToTank(ctx, ctx.tanks[1], 0, 40);
    expect(ctx.players[1].items.auto_defense).toBe(0);
    expect(ctx.players[1].items.shield_medium).toBe(0);
    expect(ctx.tanks[1].hp).toBe(MAX_HP);
    expect(ctx.tanks[1].shield?.hp).toBe(10);
  });

  it('Deflector Shield reflects an incoming projectile and breaks after 1 use', () => {
    const ctx = makeEconomyContext();
    ctx.players[1].items.shield_deflector = 1;
    activateShield(ctx, ctx.tanks[1], ctx.players[1], 'shield_deflector');

    const target = ctx.tanks[1];
    ctx.projectiles.push({
      id: 99,
      ownerId: 0,
      weaponId: 'shell',
      x: target.x - 16,
      y: target.y - 5,
      vx: 200,
      vy: 0,
      age: 0.5,
      isTracer: false,
      isSubmunition: false,
      hasSplit: false,
      bouncesLeft: 0,
      rolling: false,
      rollTimer: 0,
      digging: false,
      digDistance: 0,
      trail: [],
      alive: true,
    });

    stepPhysics(ctx, FIXED_DT);
    expect(ctx.tanks[1].shield).toBeNull();
    expect(ctx.tanks[1].hp).toBe(MAX_HP);
    expect(ctx.projectiles[0].vx).toBeLessThan(0);
  });
});
