import { describe, expect, it } from 'vitest';
import { SeededRNG } from '../src/engine/prng';
import { CELL_DIRT_LIGHT, CELL_EMPTY, Terrain } from '../src/engine/terrain';
import { FIXED_DT, stepPhysics } from '../src/engine/physics';
import type { SimContext } from '../src/engine/physics';
import {
  CPU_PRESETS,
  createInitialItems,
  createInitialWeapons,
  ECONOMY,
  MAX_HP,
  PLAYER_COLORS,
} from '../src/engine/catalog';

describe('Terrain generation, destruction, falling dirt, and tank falls', () => {
  it('generates identical terrain for the same seed across all 4 terrain types', () => {
    const types = ['rolling_hills', 'mountains', 'canyons', 'islands'] as const;
    for (const type of types) {
      const t1 = new Terrain(type, new SeededRNG('seed-42'));
      const t2 = new Terrain(type, new SeededRNG('seed-42'));
      expect(t1.cells).toEqual(t2.cells);
      expect(t1.countSolidCells()).toBeGreaterThan(10000);
    }
  });

  it('carves craters and settles unsupported dirt above the crater', () => {
    const t = new Terrain('mountains', new SeededRNG('crater-seed'));
    // Place an isolated floating block of dirt at x=200, y=50
    t.cells[50 * t.width + 200] = CELL_DIRT_LIGHT;
    expect(t.isSolid(200, 50)).toBe(true);

    t.settleDirt(200, 200);
    // Floating pixel must have fallen down to rest on the surface
    expect(t.cells[50 * t.width + 200]).toBe(CELL_EMPTY);

    const before = t.countSolidCells();
    const removed = t.carveCircle(300, t.getSurfaceY(300) + 10, 25, true);
    expect(removed).toBeGreaterThan(200);
    expect(t.countSolidCells()).toBe(before - removed);
  });

  it('deals fall damage when a tank falls without a Parachute, and 0 damage with a Parachute', () => {
    const makeCtx = (hasParachute: boolean): SimContext => {
      const rng = new SeededRNG('fall-test');
      const terrain = new Terrain('rolling_hills', rng);
      terrain.cells.fill(0);
      for (let y = 340; y < terrain.height; y++) {
        for (let x = 0; x < terrain.width; x++) {
          terrain.cells[y * terrain.width + x] = 2;
        }
      }
      const items = createInitialItems();
      if (hasParachute) items.parachute = 1;
      return {
        terrain,
        wallMode: 'open',
        wind: 0,
        players: [
          {
            id: 0,
            name: 'Tester',
            color: PLAYER_COLORS[0],
            type: 'human',
            cpu: { ...CPU_PRESETS[0] },
            money: ECONOMY.startingMoney,
            totalEarnings: ECONOMY.startingMoney,
            roundWins: 0,
            totalKills: 0,
            totalDamage: 0,
            weapons: createInitialWeapons(),
            items,
            selectedWeapon: 'shell',
          },
        ],
        tanks: [
          {
            playerId: 0,
            x: 200,
            y: 260, // 80 px above ground at 340
            hp: MAX_HP,
            maxHp: MAX_HP,
            angle: 45,
            power: 50,
            fuel: 40,
            alive: true,
            falling: false,
            fallStartY: 260,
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
        ],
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
    };

    const noChute = makeCtx(false);
    for (let i = 0; i < 180; i++) stepPhysics(noChute, FIXED_DT);
    expect(noChute.tanks[0].y).toBe(340);
    expect(noChute.tanks[0].hp).toBeLessThan(MAX_HP);

    const withChute = makeCtx(true);
    for (let i = 0; i < 240; i++) stepPhysics(withChute, FIXED_DT);
    expect(withChute.tanks[0].y).toBe(340);
    expect(withChute.tanks[0].hp).toBe(MAX_HP);
    expect(withChute.players[0].items.parachute).toBe(0);
  });

  it('kills tanks that fall into water on Islands terrain', () => {
    const rng = new SeededRNG('island-water');
    const terrain = new Terrain('islands', rng);
    expect(terrain.hasWater).toBe(true);
    // Find an open water column
    let waterX = 10;
    for (let x = 10; x < terrain.width - 10; x++) {
      if (terrain.isWater(x, terrain.waterLevel + 2)) {
        waterX = x;
        break;
      }
    }
    const ctx: SimContext = {
      terrain,
      wallMode: 'open',
      wind: 0,
      players: [
        {
          id: 0,
          name: 'Swimmer',
          color: PLAYER_COLORS[0],
          type: 'human',
          cpu: { ...CPU_PRESETS[0] },
          money: 0,
          totalEarnings: 0,
          roundWins: 0,
          totalKills: 0,
          totalDamage: 0,
          weapons: createInitialWeapons(),
          items: createInitialItems(),
          selectedWeapon: 'shell',
        },
      ],
      tanks: [
        {
          playerId: 0,
          x: waterX,
          y: terrain.waterLevel - 10,
          hp: MAX_HP,
          maxHp: MAX_HP,
          angle: 45,
          power: 50,
          fuel: 40,
          alive: true,
          falling: false,
          fallStartY: terrain.waterLevel - 10,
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
      ],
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

    for (let i = 0; i < 60; i++) stepPhysics(ctx, FIXED_DT);
    expect(ctx.tanks[0].alive).toBe(false);
  });
});
