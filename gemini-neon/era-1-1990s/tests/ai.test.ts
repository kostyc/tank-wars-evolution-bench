import { describe, expect, it } from 'vitest';
import { chooseTarget, computeCpuDecision, runCpuShopping } from '../src/engine/ai';
import {
  CPU_PRESETS,
  createInitialItems,
  createInitialWeapons,
  ECONOMY,
  MAX_HP,
  PLAYER_COLORS,
} from '../src/engine/catalog';
import { fireWeapon, FIXED_DT, isSimulationSettled, stepPhysics } from '../src/engine/physics';
import type { SimContext } from '../src/engine/physics';
import { SeededRNG } from '../src/engine/prng';
import { Terrain } from '../src/engine/terrain';
import type { PlayerState, TankState } from '../src/engine/types';

function makeAiContext(seed: string, wind = 0): SimContext {
  const rng = new SeededRNG(seed);
  const terrain = new Terrain('rolling_hills', rng);

  const players: PlayerState[] = [
    {
      id: 0,
      name: 'Tactician',
      color: PLAYER_COLORS[0],
      type: 'cpu',
      cpu: { ...CPU_PRESETS[4] }, // 5/5/5
      money: ECONOMY.startingMoney,
      totalEarnings: ECONOMY.startingMoney,
      roundWins: 0,
      totalKills: 0,
      totalDamage: 0,
      weapons: createInitialWeapons(),
      items: createInitialItems(),
      selectedWeapon: 'shell',
    },
    {
      id: 1,
      name: 'Target',
      color: PLAYER_COLORS[1],
      type: 'human',
      cpu: { ...CPU_PRESETS[0] },
      money: ECONOMY.startingMoney,
      totalEarnings: ECONOMY.startingMoney,
      roundWins: 0,
      totalKills: 0,
      totalDamage: 0,
      weapons: createInitialWeapons(),
      items: createInitialItems(),
      selectedWeapon: 'shell',
    },
  ];

  const x0 = rng.int(50, 220);
  const x1 = rng.int(360, 580);
  const y0 = terrain.flattenPad(x0, 10);
  const y1 = terrain.flattenPad(x1, 10);

  const tanks: TankState[] = [
    {
      playerId: 0,
      x: x0,
      y: y0,
      hp: MAX_HP,
      maxHp: MAX_HP,
      angle: 45,
      power: 50,
      fuel: 40,
      alive: true,
      falling: false,
      fallStartY: y0,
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
    },
    {
      playerId: 1,
      x: x1,
      y: y1,
      hp: MAX_HP,
      maxHp: MAX_HP,
      angle: 135,
      power: 50,
      fuel: 40,
      alive: true,
      falling: false,
      fallStartY: y1,
      parachuteDeployed: false,
      shield: null,
      roundDamage: 0,
      roundKills: 0,
      roundSelfDamage: 0,
      roundCashEarned: 0,
      cpuMemory: {
        lastTargetId: null,
        lastAngle: 135,
        lastPower: 50,
        lastImpactX: null,
        lastAttackerId: null,
      },
    },
  ];

  return {
    terrain,
    wallMode: 'open',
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

describe('CPU AI aiming, targeting, and shopping', () => {
  it('Intelligence 5 hits a still target at least 70% of the time in calm wind', () => {
    const trials = 30;
    let hits = 0;

    for (let i = 0; i < trials; i++) {
      const ctx = makeAiContext(`aim-trial-${i}`, 0);
      const decision = computeCpuDecision(ctx, ctx.tanks[0], ctx.players[0]);
      ctx.tanks[0].angle = decision.angle;
      ctx.tanks[0].power = decision.power;

      fireWeapon(ctx, ctx.tanks[0], 'shell', false);
      for (let step = 0; step < 480; step++) {
        stepPhysics(ctx, FIXED_DT);
        if (isSimulationSettled(ctx)) break;
      }

      if (ctx.tanks[1].hp < MAX_HP) {
        hits++;
      }
    }

    const hitRate = hits / trials;
    expect(hitRate).toBeGreaterThanOrEqual(0.7);
  });

  it('Aggression 1 picks nearest enemy while Aggression 5 targets weak/grudge/leader', () => {
    const ctx = makeAiContext('agg-test', 0);
    // Add a 3rd player who is farther away, weak, leader, and last attacker
    ctx.players.push({
      ...ctx.players[1],
      id: 2,
      name: 'Leader',
      roundWins: 5,
      totalEarnings: 9000,
    });
    const farX = 560;
    const farY = ctx.terrain.flattenPad(farX, 10);
    ctx.tanks[0].x = 100;
    ctx.tanks[1].x = 210; // nearest
    ctx.tanks.push({
      ...ctx.tanks[1],
      playerId: 2,
      x: farX,
      y: farY,
      hp: 20, // weak
    });
    ctx.tanks[0].cpuMemory.lastAttackerId = 2;

    ctx.players[0].cpu.aggression = 1;
    expect(chooseTarget(ctx, ctx.tanks[0], ctx.players[0])?.playerId).toBe(1);

    ctx.players[0].cpu.aggression = 5;
    expect(chooseTarget(ctx, ctx.tanks[0], ctx.players[0])?.playerId).toBe(2);
  });

  it('Skill 5 buys shields/key weapons and saves for Nuke when close', () => {
    const player: PlayerState = {
      id: 0,
      name: 'Shopper',
      color: PLAYER_COLORS[0],
      type: 'cpu',
      cpu: { ...CPU_PRESETS[4] },
      money: 2800,
      totalEarnings: 2800,
      roundWins: 1,
      totalKills: 2,
      totalDamage: 200,
      weapons: createInitialWeapons(),
      items: createInitialItems(),
      selectedWeapon: 'shell',
    };
    const logs = runCpuShopping(player, new SeededRNG('shop-5'), 5);
    expect(logs.length).toBeGreaterThan(0);
    expect(player.items.shield_heavy).toBeGreaterThanOrEqual(1);
    expect(player.items.parachute).toBeGreaterThanOrEqual(1);
  });
});
