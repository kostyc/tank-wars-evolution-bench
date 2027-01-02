import type { SimContext } from '../engine/physics';
import type {
  ActiveTerrainType,
  ActiveWallMode,
  ExplosionEffect,
  NapalmParticle,
  Projectile,
  RailgunBeam,
  TankState,
  WeaponId,
} from '../engine/types';

export interface ReplayFrame {
  tanks: Array<{
    playerId: number;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    angle: number;
    alive: boolean;
    parachuteDeployed: boolean;
    shieldType: string | null;
    shieldHp: number;
  }>;
  projectiles: Array<{
    id: number;
    weaponId: WeaponId;
    x: number;
    y: number;
    vx: number;
    vy: number;
    trail: Array<{ x: number; y: number }>;
  }>;
  explosions: ExplosionEffect[];
  beams: RailgunBeam[];
  napalm: NapalmParticle[];
  screenFlash: number;
  screenShake: number;
  /** Optional updated terrain cells snapshot whenever terrain changed on this frame */
  terrainCells?: Uint8Array;
}

export interface RecordedKillShot {
  shooterName: string;
  victimName: string;
  weaponName: string;
  terrainType: ActiveTerrainType;
  wallMode: ActiveWallMode;
  waterLevel: number;
  hasWater: boolean;
  initialTerrainCells: Uint8Array;
  frames: ReplayFrame[];
  killX: number;
  killY: number;
}

/**
 * Records every shot's visual state in a bounded buffer and promotes shots
 * that score a kill into the Last Kill Shot Replay without mutating gameplay.
 */
export class KillReplayManager {
  private activeRecording: {
    shooterName: string;
    weaponName: string;
    terrainType: ActiveTerrainType;
    wallMode: ActiveWallMode;
    waterLevel: number;
    hasWater: boolean;
    initialTerrainCells: Uint8Array;
    frames: ReplayFrame[];
    victimName: string | null;
    killX: number;
    killY: number;
  } | null = null;

  lastKillReplay: RecordedKillShot | null = null;

  // Playback state
  playing = false;
  playbackFrame = 0;
  playbackSpeed = 0.45; // Dramatic slow-motion
  private frameAccumulator = 0;

  startShotRecording(
    ctx: SimContext,
    shooterName: string,
    weaponName: string,
  ): void {
    this.activeRecording = {
      shooterName,
      weaponName,
      terrainType: ctx.terrain.type,
      wallMode: ctx.wallMode,
      waterLevel: ctx.terrain.waterLevel,
      hasWater: ctx.terrain.hasWater,
      initialTerrainCells: new Uint8Array(ctx.terrain.cells),
      frames: [],
      victimName: null,
      killX: 320,
      killY: 200,
    };
    this.captureFrame(ctx, false);
  }

  captureFrame(ctx: SimContext, terrainChanged: boolean): void {
    if (!this.activeRecording) return;
    // Cap replay length to ~7 seconds of 60Hz frames to keep memory tiny
    if (this.activeRecording.frames.length >= 420) return;

    const frame: ReplayFrame = {
      tanks: ctx.tanks.map((t: TankState) => ({
        playerId: t.playerId,
        x: t.x,
        y: t.y,
        hp: t.hp,
        maxHp: t.maxHp,
        angle: t.angle,
        alive: t.alive,
        parachuteDeployed: t.parachuteDeployed,
        shieldType: t.shield?.type ?? null,
        shieldHp: t.shield?.hp ?? 0,
      })),
      projectiles: ctx.projectiles.map((p: Projectile) => ({
        id: p.id,
        weaponId: p.weaponId,
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        trail: p.trail.slice(-24).map((pt) => ({ x: pt.x, y: pt.y })),
      })),
      explosions: ctx.explosions.map((e) => ({ ...e })),
      beams: ctx.beams.map((b) => ({ ...b })),
      napalm: ctx.napalm.map((n) => ({ ...n })),
      screenFlash: ctx.screenFlash,
      screenShake: ctx.screenShake,
    };

    if (terrainChanged) {
      frame.terrainCells = new Uint8Array(ctx.terrain.cells);
    }

    this.activeRecording.frames.push(frame);
  }

  noteKill(victimName: string, x: number, y: number): void {
    if (!this.activeRecording) return;
    this.activeRecording.victimName = victimName;
    this.activeRecording.killX = x;
    this.activeRecording.killY = y;
  }

  finishShotRecording(): boolean {
    if (!this.activeRecording) return false;
    const rec = this.activeRecording;
    this.activeRecording = null;
    if (rec.victimName && rec.frames.length > 4) {
      this.lastKillReplay = {
        shooterName: rec.shooterName,
        victimName: rec.victimName,
        weaponName: rec.weaponName,
        terrainType: rec.terrainType,
        wallMode: rec.wallMode,
        waterLevel: rec.waterLevel,
        hasWater: rec.hasWater,
        initialTerrainCells: rec.initialTerrainCells,
        frames: rec.frames,
        killX: rec.killX,
        killY: rec.killY,
      };
      return true;
    }
    return false;
  }

  startPlayback(): boolean {
    if (!this.lastKillReplay || this.lastKillReplay.frames.length === 0) return false;
    this.playing = true;
    this.playbackFrame = 0;
    this.frameAccumulator = 0;
    return true;
  }

  stopPlayback(): void {
    this.playing = false;
    this.playbackFrame = 0;
    this.frameAccumulator = 0;
  }

  stepPlayback(dt: number): ReplayFrame | null {
    if (!this.playing || !this.lastKillReplay) return null;
    const frames = this.lastKillReplay.frames;
    this.frameAccumulator += dt * 60 * this.playbackSpeed;
    while (this.frameAccumulator >= 1) {
      this.frameAccumulator -= 1;
      this.playbackFrame += 1;
      if (this.playbackFrame >= frames.length) {
        this.stopPlayback();
        return null;
      }
    }
    return frames[Math.min(this.playbackFrame, frames.length - 1)];
  }

  getCurrentReplayFrame(): ReplayFrame | null {
    if (!this.playing || !this.lastKillReplay) return null;
    return this.lastKillReplay.frames[
      Math.min(this.playbackFrame, this.lastKillReplay.frames.length - 1)
    ];
  }
}
