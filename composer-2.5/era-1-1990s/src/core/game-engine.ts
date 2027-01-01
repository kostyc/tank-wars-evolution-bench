import {
  BLAST,
  FUEL_PER_MOVE,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAX_ANGLE,
  MAX_POWER,
  MIN_ANGLE,
  MOVE_PIXELS,
  RAILGUN_RANGE,
  SHOP_PRICES,
  TANK_HEIGHT,
  TANK_HP,
  TANK_WIDTH,
  WEAPON_NAMES,
  WIND_MAX,
  type WallMode,
  type WeaponId,
} from "./constants.js";
import { applyInterest, damageReward, ECONOMY } from "./economy.js";
import { emptyInventory, giveShopItem } from "./inventory.js";
import { fireVelocity, stepProjectile } from "./physics.js";
import { SeededRng } from "./rng.js";
import { Terrain } from "./terrain.js";
import type {
  MatchSettings,
  NapalmPool,
  PlayerConfig,
  Projectile,
  RollerEntity,
  Tank,
} from "./types.js";

export interface ExplosionEvent {
  x: number;
  y: number;
  kind: string;
  nukeFlash?: boolean;
}

export interface MoneyEvent {
  tankId: number;
  amount: number;
  reason: string;
}

export class GameEngine {
  rng: SeededRng;
  settings: MatchSettings;
  terrain: Terrain;
  tanks: Tank[];
  wind: number;
  windTarget: number;
  round = 1;
  turnOrder: number[] = [];
  turnIdx = 0;
  phase: "aim" | "firing" | "shop" | "roundEnd" | "matchEnd" = "aim";
  projectiles: Projectile[] = [];
  napalm: NapalmPool[] = [];
  rollers: RollerEntity[] = [];
  wallMode: WallMode;
  selectedWeapon: WeaponId = "Shell";
  shopQueue: number[] = [];
  shopIndex = 0;
  roundWinner: number | null = null;
  events: ExplosionEvent[] = [];
  moneyEvents: MoneyEvent[] = [];
  pendingResolve: (() => void) | null = null;
  projectileDone = true;
  turnStartMoney: Map<number, number> = new Map();
  /** Anti-stalemate counter (turns within current combat round). */
  roundTurnCount = 0;
  private static readonly ROUND_TURN_LIMIT = 220;

  constructor(settings: MatchSettings) {
    this.settings = settings;
    this.rng = new SeededRng(settings.seed);
    this.wallMode = settings.wall;
    this.wind = this.rng.range(-WIND_MAX, WIND_MAX);
    this.windTarget = this.wind;
    this.terrain = Terrain.generate(settings.terrain, this.rng);
    this.tanks = settings.players.map((p, i) => this.spawnTank(p, i));
    this.beginRound();
  }

  private spawnTank(p: PlayerConfig, id: number): Tank {
    const slot = id;
    const x = 60 + ((GAME_WIDTH - 120) * slot) / Math.max(1, this.settings.players.length - 1);
    const y = this.terrain.surfaceY(x) - TANK_HEIGHT;
    return {
      id,
      name: p.name,
      color: p.color,
      type: p.type,
      cpu: p.cpu,
      x,
      y,
      angle: id % 2 === 0 ? 45 : 135,
      hp: TANK_HP,
      money: ECONOMY.startingMoney,
      fuel: 10,
      inventory: emptyInventory(),
      activeShield: null,
      parachuteEquipped: false,
      autoDefense: false,
      alive: true,
      roundWins: 0,
      totalEarnings: 0,
      grudgeId: null,
      lastDamagerId: null,
    };
  }

  beginRound(): void {
    if (this.settings.wall === "random") {
      this.wallMode = this.rng.pick([
        "open",
        "wrap",
        "bounce",
        "concrete",
      ] as const);
    } else {
      this.wallMode = this.settings.wall;
    }
    this.windTarget = this.rng.range(-WIND_MAX, WIND_MAX);
    this.wind = this.windTarget;
    this.terrain = Terrain.generate(this.settings.terrain, this.rng);
    const colors = this.tanks.map((t) => t.color);
    this.tanks = this.settings.players.map((p, i) => {
      const prev = this.tanks[i];
      const t = this.spawnTank(p, i);
      t.money = prev?.money ?? ECONOMY.startingMoney;
      t.inventory = prev?.inventory ?? emptyInventory();
      t.roundWins = prev?.roundWins ?? 0;
      t.totalEarnings = prev?.totalEarnings ?? 0;
      t.color = colors[i] ?? p.color;
      t.parachuteEquipped = (t.inventory.parachute ?? 0) > 0;
      t.autoDefense = (t.inventory.autoDefense ?? 0) > 0;
      if (t.inventory.repairKit > 0) {
        t.hp = Math.min(TANK_HP, t.hp + 30);
        t.inventory.repairKit--;
      }
      t.money = applyInterest(t.money);
      return t;
    });
    this.turnOrder = this.tanks.map((t) => t.id).filter((id) => this.tanks[id].alive);
    this.shuffleTurnOrder();
    this.turnIdx = 0;
    this.phase = "aim";
    this.roundTurnCount = 0;
    this.snapTanksToGround();
  }

  shuffleTurnOrder(): void {
    for (let i = this.turnOrder.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i);
      [this.turnOrder[i], this.turnOrder[j]] = [this.turnOrder[j], this.turnOrder[i]];
    }
  }

  snapTanksToGround(): void {
    for (const t of this.tanks) {
      if (!t.alive) continue;
      t.y = this.terrain.surfaceY(t.x) - TANK_HEIGHT;
    }
  }

  currentTank(): Tank {
    return this.tanks[this.turnOrder[this.turnIdx]];
  }

  adjustAngle(delta: number): void {
    if (this.phase !== "aim") return;
    const t = this.currentTank();
    t.angle = Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, t.angle + delta));
  }

  adjustPower(delta: number): void {
    // stored on tank temporarily via weaponPower field — use angle holder; add power to tank
    const t = this.currentTank() as Tank & { power?: number };
    t.power = Math.max(0, Math.min(MAX_POWER, (t.power ?? 50) + delta));
  }

  getPower(): number {
    const t = this.currentTank() as Tank & { power?: number };
    return t.power ?? 50;
  }

  setPower(p: number): void {
    (this.currentTank() as Tank & { power?: number }).power = p;
  }

  cycleWeapon(dir: number): void {
    const weapons = [...WEAPON_NAMES];
    let idx = weapons.indexOf(this.selectedWeapon);
    idx = (idx + dir + weapons.length) % weapons.length;
    this.selectedWeapon = weapons[idx];
    if (!this.canUseWeapon(this.currentTank(), this.selectedWeapon) && this.selectedWeapon !== "Shell") {
      this.selectedWeapon = "Shell";
    }
  }

  canUseWeapon(t: Tank, w: WeaponId): boolean {
    if (w === "Shell") return true;
    return (t.inventory.ammo[w] ?? 0) > 0;
  }

  consumeWeapon(t: Tank, w: WeaponId, tracer: boolean): void {
    if (tracer) {
      t.inventory.tracer = Math.max(0, t.inventory.tracer - 1);
      return;
    }
    if (w !== "Shell") {
      const n = t.inventory.ammo[w] ?? 0;
      if (n > 0) t.inventory.ammo[w] = n - 1;
    }
  }

  moveTank(dir: number): void {
    if (this.phase !== "aim") return;
    const t = this.currentTank();
    if (t.fuel < FUEL_PER_MOVE) return;
    const nx = t.x + dir * MOVE_PIXELS;
    if (nx < 20 || nx > GAME_WIDTH - 20) return;
  if (this.terrain.surfaceY(nx) <= this.terrain.surfaceY(t.x) + 8) {
      t.x = nx;
      t.y = this.terrain.surfaceY(t.x) - TANK_HEIGHT;
      t.fuel -= FUEL_PER_MOVE;
    }
  }

  raiseShield(): void {
    const t = this.currentTank();
    if (this.settings.shieldUsesTurn && this.phase !== "aim") return;
    if (t.activeShield) return;
    if (t.inventory.heavyShield > 0) {
      t.inventory.heavyShield--;
      t.activeShield = { kind: "heavy", hp: 100 };
    } else if (t.inventory.mediumShield > 0) {
      t.inventory.mediumShield--;
      t.activeShield = { kind: "medium", hp: 50 };
    } else if (t.inventory.lightShield > 0) {
      t.inventory.lightShield--;
      t.activeShield = { kind: "light", hp: 25 };
    } else if (t.inventory.deflector > 0) {
      t.inventory.deflector--;
      t.activeShield = { kind: "deflector", hp: 1 };
    }
    if (this.settings.shieldUsesTurn) this.endTurnAfterAction();
  }

  endTurnAfterAction(): void {
    this.advanceTurn();
  }

  fire(tracer = false): void {
    if (this.phase !== "aim") return;
    const t = this.currentTank();
    const w = this.selectedWeapon;
    if (!this.canUseWeapon(t, w) && !tracer) return;
    if (tracer && t.inventory.tracer <= 0) return;
    this.consumeWeapon(t, w, tracer);
    this.phase = "firing";
    this.projectileDone = false;

    if (w === "Railgun") {
      this.fireRailgun(t, tracer);
      this.projectileDone = true;
      this.afterFireResolve();
      return;
    }

    const { vx, vy } = fireVelocity(t.angle, this.getPower());
    const proj: Projectile = {
      x: t.x,
      y: t.y - 4,
      vx,
      vy,
      ownerId: t.id,
      weapon: w,
      tracer,
      age: 0,
      bouncesLeft: w === "Bouncer" ? 3 : undefined,
      homing: w === "Homing Missile",
      roller: w === "Roller",
      digger: w === "Digger",
    };
    this.projectiles.push(proj);
  }

  fireRailgun(t: Tank, tracer: boolean): void {
    const dir = t.angle >= 90 ? -1 : 1;
    let x = t.x;
    const y = t.y - 4;
    let pierced = false;
    for (let i = 0; i < RAILGUN_RANGE; i++) {
      x += dir * 2;
      if (x < 0 || x > GAME_WIDTH) break;
      if (this.terrain.isSolid(x, y)) break;
      for (const other of this.tanks) {
        if (!other.alive || other.id === t.id) continue;
        if (Math.abs(other.x - x) < TANK_WIDTH && Math.abs(other.y - y) < TANK_HEIGHT) {
          if (!tracer) this.applyDamage(other, 45, t.id);
          if (!pierced) {
            pierced = true;
          } else {
            return;
          }
        }
      }
    }
    if (!tracer) this.events.push({ x, y, kind: "rail" });
  }

  tickProjectiles(): boolean {
    if (this.phase !== "firing") return true;
    this.wind += (this.windTarget - this.wind) * 0.02;
    this.wind += this.rng.range(-0.05, 0.05);

    const stillFlying: Projectile[] = [];
    for (const p of this.projectiles) {
      p.age++;
      if (p.age > 120) {
        if (!p.tracer) this.explodeAt(p.x, p.y, this.weaponKey(p.weapon), p.ownerId);
        continue;
      }
      if (p.digger) {
        stepProjectile(p, this.wind * 0.3);
        this.terrain.digLine(p.x - p.vx, p.y - p.vy, p.x, p.y, 6);
        if (p.age > 40) {
          if (!p.tracer) this.explodeAt(p.x, p.y, "digger", p.ownerId);
          continue;
        }
      } else if (p.homing) {
        stepProjectile(p, this.wind);
        const target = this.nearestEnemy(p.ownerId, p.x);
        if (target && p.age > 15) {
          const dx = target.x - p.x;
          const dy = target.y - p.y;
          const m = Math.hypot(dx, dy) || 1;
          p.vx += (dx / m) * 0.08;
          p.vy += (dy / m) * 0.08;
        }
      } else {
        stepProjectile(p, this.wind);
      }

      if (this.handleWalls(p)) continue;

      if (p.y > GAME_HEIGHT + 50 || p.x < -50 || p.x > GAME_WIDTH + 50) continue;

      if (
        !p.splitDone &&
        p.weapon === "Splitter" &&
        p.vy > 0 &&
        p.age > 8
      ) {
        p.splitDone = true;
        for (let i = -2; i <= 2; i++) {
          stillFlying.push({
            ...p,
            weapon: "Splitter",
            vx: p.vx + i * 0.8,
            vy: p.vy * 0.6,
            splitDone: true,
          });
        }
        continue;
      }

      const hitGround =
        this.terrain.isSolid(p.x, p.y) ||
        (this.terrain.inWater(p.x, p.y) && !p.tracer);

      if (hitGround) {
        if (p.roller) {
          this.rollers.push({
            x: p.x,
            y: this.terrain.surfaceY(p.x),
            vx: p.vx * 0.5,
            ownerId: p.ownerId,
            age: 0,
          });
          continue;
        }
        if (p.weapon === "Cluster Bomb" && !p.clusterBurst) {
          for (let i = 0; i < 8; i++) {
            const ang = this.rng.range(0, Math.PI * 2);
            const sp = this.rng.range(1, 4);
            stillFlying.push({
              x: p.x,
              y: p.y - 2,
              vx: Math.cos(ang) * sp,
              vy: Math.sin(ang) * sp - 2,
              ownerId: p.ownerId,
              weapon: "Cluster Bomb",
              tracer: p.tracer,
              clusterBurst: true,
              age: 0,
            });
          }
          continue;
        }
        if (p.weapon === "Bouncer" && (p.bouncesLeft ?? 0) > 0) {
          p.bouncesLeft = (p.bouncesLeft ?? 0) - 1;
          p.vy = -p.vy * 0.65;
          p.vx *= 0.85;
          p.y -= 4;
          if (!p.tracer) this.explodeAt(p.x, p.y, "bouncer", p.ownerId);
          stillFlying.push(p);
          continue;
        }
        if (!p.tracer) {
          if (p.weapon === "Dirt Bomb") {
            this.terrain.addMound(p.x, 22);
            this.buryDamage(p.x);
          } else if (p.weapon === "Napalm") {
            this.napalm.push({ x: p.x, y: p.y, life: 180 });
          } else if (p.weapon === "Earthquake") {
            this.terrain.earthquake(p.x, 12);
            this.explodeAt(p.x, p.y, "earthquake", p.ownerId);
            this.slideTanks();
          } else if (p.weapon === "Splitter" && p.splitDone) {
            this.explodeAt(p.x, p.y, "mirv", p.ownerId);
          } else {
            this.explodeAt(p.x, p.y, this.weaponKey(p.weapon), p.ownerId);
          }
        }
        continue;
      }
      stillFlying.push(p);
    }
    this.projectiles = stillFlying;

    this.tickRollers();
    this.tickNapalm();

    if (this.projectiles.length === 0 && this.rollers.length === 0) {
      this.projectileDone = true;
      this.afterFireResolve();
      return true;
    }
    return false;
  }

  weaponKey(w: WeaponId): string {
    switch (w) {
      case "Shell":
        return "shell";
      case "Heavy Shell":
        return "heavy";
      case "Mini Nuke":
        return "mini";
      case "Nuke":
        return "nuke";
      case "Cluster Bomb":
        return "cluster";
      case "Roller":
        return "roller";
      case "Bouncer":
        return "bouncer";
      case "Digger":
        return "digger";
      case "Earthquake":
        return "earthquake";
      default:
        return "shell";
    }
  }

  handleWalls(p: Projectile): boolean {
    if (this.wallMode === "open") return false;
    if (p.x < 0) {
      if (this.wallMode === "wrap") {
        p.x = GAME_WIDTH;
      } else if (this.wallMode === "bounce") {
        p.x = 0;
        p.vx = -p.vx;
      } else if (this.wallMode === "concrete") {
        if (!p.tracer) this.explodeAt(0, p.y, "shell", p.ownerId);
        return true;
      }
    }
    if (p.x > GAME_WIDTH) {
      if (this.wallMode === "wrap") {
        p.x = 0;
      } else if (this.wallMode === "bounce") {
        p.x = GAME_WIDTH;
        p.vx = -p.vx;
      } else if (this.wallMode === "concrete") {
        if (!p.tracer) this.explodeAt(GAME_WIDTH, p.y, "shell", p.ownerId);
        return true;
      }
    }
    return false;
  }

  explodeAt(x: number, y: number, kind: string, ownerId: number): void {
    const spec = BLAST[kind] ?? BLAST.shell;
    this.terrain.crater(x, y, spec.radius, spec.dig);
    this.events.push({
      x,
      y,
      kind,
      nukeFlash: kind === "nuke",
    });
    for (const t of this.tanks) {
      if (!t.alive) continue;
      const d = Math.hypot(t.x - x, (t.y + TANK_HEIGHT / 2) - y);
      if (d < spec.radius + TANK_WIDTH) {
        const falloff = 1 - d / (spec.radius + TANK_WIDTH);
        const dmg = Math.round(spec.damage * falloff);
        if (dmg > 0) this.applyDamage(t, dmg, ownerId);
      }
    }
    this.snapTanksToGround();
    this.checkFalls();
  }

  buryDamage(cx: number): void {
    for (const t of this.tanks) {
      if (!t.alive) continue;
      if (Math.abs(t.x - cx) < 20) {
        this.applyDamage(t, 12, -1);
      }
    }
  }

  tickRollers(): void {
    const next: RollerEntity[] = [];
    for (const r of this.rollers) {
      r.age++;
      if (r.age > 400) {
        this.explodeAt(r.x, r.y, "roller", r.ownerId);
        continue;
      }
      const slope =
        this.terrain.surfaceY(r.x + 4) - this.terrain.surfaceY(r.x - 4);
      r.vx += slope * 0.02;
      r.vx *= 0.98;
      r.x += r.vx;
      r.y = this.terrain.surfaceY(r.x);
      let hit = Math.abs(r.vx) < 0.15 && r.age > 10;
      for (const t of this.tanks) {
        if (!t.alive) continue;
        if (Math.abs(t.x - r.x) < TANK_WIDTH) {
          hit = true;
          this.explodeAt(r.x, r.y, "roller", r.ownerId);
        }
      }
      if (!hit && r.x > 10 && r.x < GAME_WIDTH - 10) next.push(r);
      else if (hit) this.explodeAt(r.x, r.y, "roller", r.ownerId);
    }
    this.rollers = next;
  }

  tickNapalm(): void {
    const next: NapalmPool[] = [];
    for (const n of this.napalm) {
      n.life--;
      const flowY = this.terrain.surfaceY(n.x);
      for (const t of this.tanks) {
        if (!t.alive) continue;
        if (Math.abs(t.x - n.x) < 14 && Math.abs(t.y + TANK_HEIGHT - flowY) < 12) {
          this.applyDamage(t, 2, -1);
        }
      }
      if (n.life > 0) {
        n.y = flowY;
        n.x += this.rng.range(-0.5, 0.5);
        next.push(n);
      }
    }
    this.napalm = next;
  }

  slideTanks(): void {
    for (const t of this.tanks) {
      if (!t.alive) continue;
      t.x += this.rng.range(-6, 6);
      t.x = Math.max(15, Math.min(GAME_WIDTH - 15, t.x));
      t.y = this.terrain.surfaceY(t.x) - TANK_HEIGHT;
    }
    this.checkFalls();
  }

  checkFalls(): void {
    for (const t of this.tanks) {
      if (!t.alive) continue;
      const ground = this.terrain.surfaceY(t.x);
      if (t.y + TANK_HEIGHT < ground - 2) {
        t.y += 4;
        if (t.y + TANK_HEIGHT >= ground) {
          const fall = Math.abs(ground - (t.y + TANK_HEIGHT));
          if (fall > 15 && !t.parachuteEquipped) {
            this.applyDamage(t, Math.min(40, Math.floor(fall / 2)), -1);
          }
          t.y = ground - TANK_HEIGHT;
        }
      }
      if (this.terrain.inWater(t.x, t.y + TANK_HEIGHT)) {
        this.killTank(t, -1);
      }
    }
  }

  nearestEnemy(ownerId: number, x: number): Tank | null {
    let best: Tank | null = null;
    let bd = Infinity;
    for (const t of this.tanks) {
      if (!t.alive || t.id === ownerId) continue;
      const d = Math.abs(t.x - x);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  applyDamage(t: Tank, amount: number, attackerId: number): void {
    if (!t.alive || amount <= 0) return;
    let dmg = amount;
    if (t.autoDefense && !t.activeShield && t.inventory.heavyShield > 0) {
      t.inventory.heavyShield--;
      t.activeShield = { kind: "heavy", hp: 100 };
    }
    if (t.activeShield) {
      if (t.activeShield.kind === "deflector") {
        t.activeShield = null;
        return;
      }
      const soak = Math.min(dmg, t.activeShield.hp);
      t.activeShield.hp -= soak;
      dmg -= soak;
      if (t.activeShield.hp <= 0) t.activeShield = null;
    }
    if (dmg <= 0) return;
    t.hp -= dmg;
    if (attackerId >= 0) {
      t.lastDamagerId = attackerId;
      const atk = this.tanks[attackerId];
      const isSelf = attackerId === t.id;
      const reward = damageReward(dmg, isSelf, false);
      atk.money += reward;
      atk.totalEarnings += reward;
      this.moneyEvents.push({ tankId: attackerId, amount: reward, reason: "damage" });
    }
    if (t.hp <= 0) this.killTank(t, attackerId);
  }

  killTank(t: Tank, killerId: number): void {
    t.alive = false;
    t.hp = 0;
    this.explodeAt(t.x, t.y, "tankDeath", killerId);
    if (killerId >= 0 && killerId !== t.id) {
      const atk = this.tanks[killerId];
      atk.money += ECONOMY.killBonus;
      atk.totalEarnings += ECONOMY.killBonus;
    }
  }

  afterFireResolve(): void {
    this.checkRoundEnd();
    if (this.phase === "firing") {
      this.phase = "aim";
      this.advanceTurn();
    }
  }

  checkRoundEnd(): void {
    const alive = this.tanks.filter((t) => t.alive);
    if (alive.length <= 1) {
      this.roundWinner = alive[0]?.id ?? null;
      if (this.roundWinner !== null) {
        const w = this.tanks[this.roundWinner];
        w.roundWins++;
        w.money += ECONOMY.roundWinBonus;
        w.totalEarnings += ECONOMY.roundWinBonus;
      }
      this.phase = "shop";
      this.startShop();
    }
  }

  startShop(): void {
    const order = [...this.tanks]
      .filter((t) => t.alive || t.money > 0)
      .sort((a, b) => {
        if (this.roundWinner === a.id) return -1;
        if (this.roundWinner === b.id) return 1;
        return a.id - b.id;
      });
    this.shopQueue = order.map((t) => t.id);
    this.shopIndex = 0;
  }

  advanceShop(): void {
    this.shopIndex++;
    if (this.shopIndex >= this.shopQueue.length) {
      if (this.round >= this.settings.rounds) {
        this.phase = "matchEnd";
      } else {
        this.round++;
        this.beginRound();
      }
    }
  }

  buyItem(tankId: number, item: keyof typeof SHOP_PRICES, qty = 1): boolean {
    const t = this.tanks[tankId];
    const cost = SHOP_PRICES[item] * qty;
    if (t.money < cost) return false;
    t.money -= cost;
    giveShopItem(t.inventory, item, qty);
    if (item === "Parachute") t.parachuteEquipped = true;
    if (item === "Auto-Defense") t.autoDefense = true;
    return true;
  }

  advanceTurn(): void {
    this.turnOrder = this.tanks.filter((t) => t.alive).map((t) => t.id);
    if (this.turnOrder.length <= 1) {
      this.checkRoundEnd();
      return;
    }
    this.roundTurnCount++;
    if (
      this.roundTurnCount > GameEngine.ROUND_TURN_LIMIT &&
      this.turnOrder.length > 1
    ) {
      const victim = this.rng.pick(
        this.turnOrder.map((id) => this.tanks[id]),
      );
      this.applyDamage(victim, 35, -1);
      this.checkRoundEnd();
      if (this.phase !== "aim") return;
    }
    this.turnIdx = (this.turnIdx + 1) % this.turnOrder.length;
    this.setPower(50);
    if (this.currentTank().inventory.repairKit > 0) {
      const t = this.currentTank();
      t.hp = Math.min(TANK_HP, t.hp + 30);
      t.inventory.repairKit--;
    }
  }

  resolveFiring(maxSteps = 3000): boolean {
    let steps = 0;
    while (steps < maxSteps) {
      if (this.phase !== "firing") return true;
      this.tickProjectiles();
      steps++;
    }
    if (this.phase === "firing") {
      this.projectiles = [];
      this.rollers = [];
      this.phase = "aim";
      this.advanceTurn();
      return false;
    }
    return true;
  }

  matchWinner(): Tank | null {
    let best: Tank | null = null;
    for (const t of this.tanks) {
      if (!best) best = t;
      else if (t.roundWins > best.roundWins) best = t;
      else if (t.roundWins === best.roundWins && t.totalEarnings > best.totalEarnings)
        best = t;
    }
    return best;
  }
}