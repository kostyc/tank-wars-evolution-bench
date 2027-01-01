import { computeCpuDecision, runCpuShopping } from './ai';
import {
  CPU_PRESETS,
  createInitialItems,
  createInitialWeapons,
  ECONOMY,
  FUEL_PER_CAN,
  INITIAL_FUEL,
  ITEMS,
  MAX_HP,
  MAX_WIND,
  PLAYER_COLORS,
  PLAYFIELD_WIDTH,
  WEAPONS,
  WEAPON_ORDER,
} from './catalog';
import {
  activateShield,
  fireWeapon,
  FIXED_DT,
  getBestOwnedShield,
  isSimulationSettled,
  moveTank,
  stepPhysics,
} from './physics';
import type { SimContext } from './physics';
import { SeededRNG } from './prng';
import { Terrain } from './terrain';
import type {
  ActiveTerrainType,
  ActiveWallMode,
  ItemId,
  KillEvent,
  MatchConfig,
  PlayerConfig,
  PlayerState,
  RoundPhase,
  RoundSummaryEntry,
  ShopLogEntry,
  SoundEvent,
  TankState,
  WeaponId,
} from './types';

const ALL_TERRAINS: readonly ActiveTerrainType[] = [
  'rolling_hills',
  'mountains',
  'canyons',
  'islands',
];
const ALL_WALLS: readonly ActiveWallMode[] = ['open', 'wrap', 'bounce', 'concrete'];

export function createDefaultMatchConfig(): MatchConfig {
  const players: PlayerConfig[] = [
    {
      id: 0,
      name: 'Commander',
      color: PLAYER_COLORS[0],
      type: 'human',
      cpu: { ...CPU_PRESETS[2] },
    },
    {
      id: 1,
      name: 'Ironclad',
      color: PLAYER_COLORS[1],
      type: 'cpu',
      cpu: { ...CPU_PRESETS[2] },
    },
    {
      id: 2,
      name: 'Vanguard',
      color: PLAYER_COLORS[2],
      type: 'cpu',
      cpu: { ...CPU_PRESETS[3] },
    },
    {
      id: 3,
      name: 'Blitz',
      color: PLAYER_COLORS[3],
      type: 'cpu',
      cpu: { ...CPU_PRESETS[1] },
    },
  ];
  return {
    players,
    rounds: 10,
    terrain: 'random',
    walls: 'random',
    turnTimer: 0,
    seed: '1994',
  };
}

export class GameEngine {
  readonly config: MatchConfig;
  readonly rng: SeededRNG;
  readonly players: PlayerState[];

  roundNumber = 0;
  ctx!: SimContext;
  phase: RoundPhase = 'aiming';
  turnOrder: number[] = [];
  turnIndex = 0;
  turnTimerRemaining = 0;
  cpuThinkTimer = 0;
  roundWinnerId: number | null = null;
  roundSummary: RoundSummaryEntry[] = [];

  // Shop state
  shopOrder: number[] = [];
  shopIndex = 0;
  shopLogs: ShopLogEntry[] = [];

  // Safety counter against infinite turns in a round
  turnsTakenInRound = 0;

  constructor(config: MatchConfig) {
    this.config = {
      ...config,
      rounds: Math.max(1, config.rounds),
      players: config.players.map((p, idx) => ({
        ...p,
        id: idx,
        cpu: { ...p.cpu },
      })),
    };
    this.rng = new SeededRNG(this.config.seed || '1994');
    this.players = this.config.players.map((p) => ({
      id: p.id,
      name: p.name.trim() || `Player ${p.id + 1}`,
      color: p.color,
      type: p.type,
      cpu: { ...p.cpu },
      money: ECONOMY.startingMoney,
      totalEarnings: ECONOMY.startingMoney,
      roundWins: 0,
      totalKills: 0,
      totalDamage: 0,
      weapons: createInitialWeapons(),
      items: createInitialItems(),
      selectedWeapon: 'shell',
    }));
  }

  startNextRound(): void {
    this.roundNumber += 1;
    this.turnsTakenInRound = 0;
    this.roundWinnerId = null;
    this.roundSummary = [];

    const roundRng = this.rng.fork(`round-${this.roundNumber}`);

    const activeTerrain: ActiveTerrainType =
      this.config.terrain === 'random'
        ? roundRng.pick(ALL_TERRAINS)
        : this.config.terrain;

    const activeWalls: ActiveWallMode =
      this.config.walls === 'random'
        ? roundRng.pick(ALL_WALLS)
        : this.config.walls;

    const terrain = new Terrain(activeTerrain, roundRng);
    const wind = Math.round(roundRng.range(-MAX_WIND, MAX_WIND));

    // Deterministic shuffled spawn slots across the map
    const count = this.players.length;
    const slotIndices = this.players.map((_, i) => i);
    for (let i = slotIndices.length - 1; i > 0; i--) {
      const j = roundRng.int(0, i);
      const tmp = slotIndices[i];
      slotIndices[i] = slotIndices[j];
      slotIndices[j] = tmp;
    }

    const margin = 38;
    const usableW = PLAYFIELD_WIDTH - margin * 2;
    const tanks: TankState[] = this.players.map((player, idx) => {
      const slot = slotIndices[idx];
      const baseX =
        count === 1
          ? PLAYFIELD_WIDTH / 2
          : margin + (slot / (count - 1)) * usableW;
      const jitterX = count < 6 ? roundRng.range(-12, 12) : roundRng.range(-4, 4);
      const x = Math.round(Math.max(24, Math.min(PLAYFIELD_WIDTH - 24, baseX + jitterX)));
      const y = terrain.flattenPad(x, 11);

      // Convert any owned fuel cans into tank fuel at round start
      const extraFuel = player.items.fuel * FUEL_PER_CAN;
      player.items.fuel = 0;

      // Ensure selected weapon has ammo
      if (player.selectedWeapon !== 'shell' && player.weapons[player.selectedWeapon] <= 0) {
        player.selectedWeapon = 'shell';
      }

      return {
        playerId: player.id,
        x,
        y,
        hp: MAX_HP,
        maxHp: MAX_HP,
        angle: x < PLAYFIELD_WIDTH / 2 ? 45 : 135,
        power: 55,
        fuel: INITIAL_FUEL + extraFuel,
        alive: true,
        falling: false,
        fallStartY: y,
        parachuteDeployed: false,
        shield: null,
        roundDamage: 0,
        roundKills: 0,
        roundSelfDamage: 0,
        roundCashEarned: 0,
        cpuMemory: {
          lastTargetId: null,
          lastAngle: 45,
          lastPower: 55,
          lastImpactX: null,
          lastAttackerId: null,
        },
      };
    });

    // Turn order shuffled deterministically per round
    this.turnOrder = [...slotIndices];
    this.turnIndex = 0;

    this.ctx = {
      terrain,
      wallMode: activeWalls,
      wind,
      players: this.players,
      tanks,
      projectiles: [],
      napalm: [],
      explosions: [],
      beams: [],
      floatingTexts: [],
      tracerArcs: [],
      sounds: [],
      killEvents: [],
      rng: roundRng,
      nextEntityId: 1,
      screenFlash: 0,
      screenShake: 0,
    };

    this.phase = 'aiming';
    this.beginCurrentTurn();
  }

  getCurrentPlayer(): PlayerState {
    const pid = this.turnOrder[this.turnIndex];
    return this.players[pid];
  }

  getCurrentTank(): TankState {
    const pid = this.turnOrder[this.turnIndex];
    return this.ctx.tanks[pid];
  }

  private beginCurrentTurn(): void {
    const tank = this.getCurrentTank();
    const player = this.getCurrentPlayer();

    if (!tank.alive) {
      this.advanceTurn();
      return;
    }

    // Ensure selected weapon has ammo
    if (player.selectedWeapon !== 'shell' && player.weapons[player.selectedWeapon] <= 0) {
      player.selectedWeapon = 'shell';
    }

    // Repair Kit auto-heals 30 HP at the start of turn when hurt
    if (tank.hp < tank.maxHp && player.items.repair_kit > 0) {
      player.items.repair_kit -= 1;
      const heal = Math.min(30, tank.maxHp - tank.hp);
      tank.hp += heal;
      this.ctx.sounds.push({ type: 'repair' });
      this.ctx.floatingTexts.push({
        x: tank.x,
        y: tank.y - 22,
        text: `+${heal} HP REPAIR`,
        color: '#55FF55',
        age: 0,
        duration: 1.2,
      });
    }

    this.turnTimerRemaining = this.config.turnTimer;
    this.cpuThinkTimer = player.type === 'cpu' ? 0.35 : 0;
  }

  /** Step the active round by dt seconds. Returns true if round just ended. */
  update(dt = FIXED_DT, fastCpu = false): boolean {
    if (this.phase === 'round_over') return true;

    stepPhysics(this.ctx, dt);

    const phase: RoundPhase = this.phase;
    switch (phase) {
      case 'aiming': {
        const player = this.getCurrentPlayer();
        const tank = this.getCurrentTank();
        if (!tank.alive) {
          this.advanceTurn();
          return this.isRoundOver();
        }

        if (player.type === 'cpu') {
          this.cpuThinkTimer -= dt;
          if (fastCpu || this.cpuThinkTimer <= 0) {
            this.executeCpuTurn();
          }
        } else if (this.config.turnTimer > 0) {
          this.turnTimerRemaining = Math.max(0, this.turnTimerRemaining - dt);
          if (this.turnTimerRemaining <= 0) {
            this.fireCurrentTank();
          }
        }
        break;
      }
      case 'firing': {
        if (isSimulationSettled(this.ctx)) {
          this.phase = 'settling';
        }
        break;
      }
      case 'settling': {
        if (isSimulationSettled(this.ctx)) {
          const aliveTanks = this.ctx.tanks.filter((t) => t.alive);
          if (aliveTanks.length <= 1 || this.turnsTakenInRound >= 220) {
            this.finishRound();
            return true;
          }
          this.advanceTurn();
        }
        break;
      }
      default: {
        const _exhaustive: never = phase;
        throw new Error(`Unhandled round phase: ${String(_exhaustive)}`);
      }
    }

    return this.isRoundOver();
  }

  private isRoundOver(): boolean {
    return this.phase === 'round_over';
  }

  private advanceTurn(): void {
    const aliveTanks = this.ctx.tanks.filter((t) => t.alive);
    if (aliveTanks.length <= 1) {
      this.finishRound();
      return;
    }

    // Drift wind slightly each turn
    const drift = Math.round(this.ctx.rng.range(-5, 5));
    this.ctx.wind = Math.max(-MAX_WIND, Math.min(MAX_WIND, this.ctx.wind + drift));

    const total = this.turnOrder.length;
    for (let i = 1; i <= total; i++) {
      const nextIdx = (this.turnIndex + i) % total;
      const pid = this.turnOrder[nextIdx];
      if (this.ctx.tanks[pid].alive) {
        this.turnIndex = nextIdx;
        this.phase = 'aiming';
        this.beginCurrentTurn();
        return;
      }
    }
    this.finishRound();
  }

  executeCpuTurn(): void {
    if (this.phase !== 'aiming') return;
    const player = this.getCurrentPlayer();
    const tank = this.getCurrentTank();
    const decision = computeCpuDecision(this.ctx, tank, player);

    tank.angle = decision.angle;
    tank.power = decision.power;
    player.selectedWeapon = decision.weaponId;

    if (decision.raiseShield) {
      activateShield(this.ctx, tank, player, decision.raiseShield, false);
    }

    this.fireCurrentTank();
  }

  adjustAngle(delta: number): void {
    if (this.phase !== 'aiming') return;
    const tank = this.getCurrentTank();
    tank.angle = Math.round(Math.max(0, Math.min(180, tank.angle + delta)) * 10) / 10;
  }

  adjustPower(delta: number): void {
    if (this.phase !== 'aiming') return;
    const tank = this.getCurrentTank();
    tank.power = Math.round(Math.max(0, Math.min(100, tank.power + delta)) * 10) / 10;
  }

  cycleWeapon(dir: -1 | 1): void {
    if (this.phase !== 'aiming') return;
    const player = this.getCurrentPlayer();
    const owned = WEAPON_ORDER.filter(
      (w) => w === 'shell' || player.weapons[w] > 0,
    );
    const idx = owned.indexOf(player.selectedWeapon);
    const nextIdx = (idx + dir + owned.length) % owned.length;
    player.selectedWeapon = owned[nextIdx];
    this.ctx.sounds.push({ type: 'ui_click' });
  }

  selectWeapon(weaponId: WeaponId): void {
    if (this.phase !== 'aiming') return;
    const player = this.getCurrentPlayer();
    if (weaponId === 'shell' || player.weapons[weaponId] > 0) {
      player.selectedWeapon = weaponId;
      this.ctx.sounds.push({ type: 'ui_click' });
    }
  }

  moveCurrentTank(dir: -1 | 1): boolean {
    if (this.phase !== 'aiming') return false;
    return moveTank(this.ctx, this.getCurrentTank(), dir);
  }

  /** Raising a shield is a free action before firing (does not consume the turn). */
  raiseShieldCurrentTank(): boolean {
    if (this.phase !== 'aiming') return false;
    const player = this.getCurrentPlayer();
    const tank = this.getCurrentTank();
    if (tank.shield !== null) return false;
    const best = getBestOwnedShield(player);
    if (!best) return false;
    return activateShield(this.ctx, tank, player, best, false);
  }

  /** Firing a tracer is a free preview shot (consumes 1 tracer, does NOT end turn). */
  fireTracerCurrentTank(): boolean {
    if (this.phase !== 'aiming') return false;
    const player = this.getCurrentPlayer();
    const tank = this.getCurrentTank();
    if (player.items.tracer <= 0) return false;
    player.items.tracer -= 1;
    fireWeapon(this.ctx, tank, player.selectedWeapon, true);
    return true;
  }

  fireCurrentTank(): void {
    if (this.phase !== 'aiming') return;
    const player = this.getCurrentPlayer();
    const tank = this.getCurrentTank();
    const weaponId = player.selectedWeapon;

    if (weaponId !== 'shell') {
      if (player.weapons[weaponId] > 0) {
        player.weapons[weaponId] -= 1;
      } else {
        player.selectedWeapon = 'shell';
      }
    }

    fireWeapon(this.ctx, tank, player.selectedWeapon, false);
    this.turnsTakenInRound += 1;
    this.phase = 'firing';
  }

  private finishRound(): void {
    this.phase = 'round_over';
    const alive = this.ctx.tanks.filter((t) => t.alive);
    if (alive.length === 1) {
      this.roundWinnerId = alive[0].playerId;
      const winner = this.players[this.roundWinnerId];
      winner.roundWins += 1;
      winner.money += ECONOMY.roundWinBonus;
      winner.totalEarnings += ECONOMY.roundWinBonus;
      alive[0].roundCashEarned += ECONOMY.roundWinBonus;
      this.ctx.sounds.push({ type: 'round_win' });
    } else if (alive.length > 1) {
      // Safety fallback if turn cap reached: highest HP tank wins
      alive.sort((a, b) => b.hp - a.hp);
      this.roundWinnerId = alive[0].playerId;
      const winner = this.players[this.roundWinnerId];
      winner.roundWins += 1;
      winner.money += ECONOMY.roundWinBonus;
      winner.totalEarnings += ECONOMY.roundWinBonus;
      alive[0].roundCashEarned += ECONOMY.roundWinBonus;
      this.ctx.sounds.push({ type: 'round_win' });
    } else {
      this.roundWinnerId = null;
    }

    // Apply interest on savings between rounds and build round summary
    this.roundSummary = this.players.map((p) => {
      const tank = this.ctx.tanks[p.id];
      const interest = Math.round(p.money * ECONOMY.interestRate);
      p.money += interest;
      p.totalEarnings += interest;
      return {
        playerId: p.id,
        name: p.name,
        color: p.color,
        survived: tank.alive,
        kills: tank.roundKills,
        damage: tank.roundDamage,
        selfDamage: tank.roundSelfDamage,
        earned: tank.roundCashEarned,
        interest,
        newBalance: p.money,
      };
    });

    // Build shop turn order: winner first, then remaining players by round earnings desc
    const sortedIds = this.players
      .map((p) => p.id)
      .sort((a, b) => {
        if (a === this.roundWinnerId) return -1;
        if (b === this.roundWinnerId) return 1;
        return this.ctx.tanks[b].roundCashEarned - this.ctx.tanks[a].roundCashEarned;
      });
    this.shopOrder = sortedIds;
    this.shopIndex = 0;
    this.shopLogs = [];
  }

  isMatchComplete(): boolean {
    return this.roundNumber >= this.config.rounds && this.phase === 'round_over';
  }

  /** Begin shop phase: auto-shop any leading CPU players until a Human player or end of shop. */
  beginShop(): boolean {
    this.shopIndex = 0;
    this.shopLogs = [];
    return this.processCpuShoppers();
  }

  /** Returns true if a human shopper is waiting, false if all players finished shopping. */
  processCpuShoppers(): boolean {
    const roundsRemaining = Math.max(0, this.config.rounds - this.roundNumber);
    while (this.shopIndex < this.shopOrder.length) {
      const pid = this.shopOrder[this.shopIndex];
      const player = this.players[pid];
      if (player.type === 'human') {
        return true;
      }
      const logs = runCpuShopping(player, this.rng, roundsRemaining);
      if (logs.length === 0) {
        this.shopLogs.push({
          playerId: player.id,
          playerName: player.name,
          text: 'Saved cash for later rounds.',
        });
      } else {
        this.shopLogs.push(...logs);
      }
      this.shopIndex += 1;
    }
    return false;
  }

  getCurrentShopper(): PlayerState | null {
    if (this.shopIndex >= this.shopOrder.length) return null;
    return this.players[this.shopOrder[this.shopIndex]];
  }

  buyWeapon(playerId: number, weaponId: WeaponId): boolean {
    const player = this.players[playerId];
    const def = WEAPONS[weaponId];
    if (!player || def.cost <= 0 || player.money < def.cost) return false;
    player.money -= def.cost;
    player.weapons[weaponId] += def.packSize;
    this.shopLogs.push({
      playerId: player.id,
      playerName: player.name,
      text: `Bought ${def.name} (x${def.packSize}) for $${def.cost}`,
    });
    return true;
  }

  buyItem(playerId: number, itemId: ItemId): boolean {
    const player = this.players[playerId];
    const def = ITEMS[itemId];
    if (!player || player.money < def.cost) return false;
    player.money -= def.cost;
    player.items[itemId] += def.packSize;
    this.shopLogs.push({
      playerId: player.id,
      playerName: player.name,
      text: `Bought ${def.name} (x${def.packSize}) for $${def.cost}`,
    });
    return true;
  }

  finishCurrentShopper(): boolean {
    this.shopIndex += 1;
    return this.processCpuShoppers();
  }

  /** Match standings sorted by round wins desc, tiebreaker totalEarnings desc. */
  getMatchStandings(): PlayerState[] {
    return [...this.players].sort((a, b) => {
      if (b.roundWins !== a.roundWins) return b.roundWins - a.roundWins;
      if (b.totalEarnings !== a.totalEarnings) return b.totalEarnings - a.totalEarnings;
      return b.totalKills - a.totalKills;
    });
  }

  drainSounds(): SoundEvent[] {
    if (!this.ctx) return [];
    const out = this.ctx.sounds;
    this.ctx.sounds = [];
    return out;
  }

  drainKillEvents(): KillEvent[] {
    if (!this.ctx || !this.ctx.killEvents) return [];
    const out = this.ctx.killEvents;
    this.ctx.killEvents = [];
    return out;
  }
}
