import { SpatialSoundEngine } from '../audio/sound';
import {
  CPU_PRESETS,
  getPlayerDisplayColor,
  ITEM_ORDER,
  ITEMS,
  PLAYER_COLORS,
  WEAPON_ORDER,
  WEAPONS,
} from '../engine/catalog';
import { GameEngine } from '../engine/game';
import { FIXED_DT } from '../engine/physics';
import type {
  CpuRating,
  GameScreen,
  GraphicsQuality,
  ItemId,
  MatchConfig,
  PlayerConfig,
  TerrainSetting,
  TurnTimerSetting,
  UiScale,
  WallModeSetting,
  WeaponId,
} from '../engine/types';
import { GamepadController } from '../input/gamepad';
import { Modern3DRenderer } from '../render/modernRenderer';
import { KillReplayManager } from '../render/replay';
import { loadSettings, quitApp, saveSettings, toggleFullscreen } from '../storage';
import type { SavedSettings } from '../storage';

const TERRAIN_LABELS: Record<TerrainSetting, string> = {
  rolling_hills: 'Rolling Hills',
  mountains: 'Mountains',
  canyons: 'Canyons',
  islands: 'Islands',
  random: 'Random',
};

const WALL_LABELS: Record<WallModeSetting, string> = {
  open: 'Open',
  wrap: 'Wrap',
  bounce: 'Bounce',
  concrete: 'Concrete',
  random: 'Random',
};

const DEFAULT_NAMES = [
  'Commander',
  'Ironclad',
  'Vanguard',
  'Blitz',
  'Valkyrie',
  'Titan',
  'Spectre',
  'Nova',
];

export class TankWarsModernApp {
  private root: HTMLElement;
  private glHost: HTMLElement;
  private worldOverlay: HTMLElement;
  private hudLayer: HTMLElement;
  private modalLayer: HTMLElement;
  private flashOverlay: HTMLElement;
  private replayBannerSlot: HTMLElement;

  private renderer: Modern3DRenderer;
  private sound = new SpatialSoundEngine();
  private gamepad = new GamepadController();
  private replay = new KillReplayManager();

  private settings: SavedSettings;
  private setupDraft: MatchConfig;
  private engine: GameEngine;
  private attractEngine: GameEngine;

  private screen: GameScreen = 'title';
  private paused = false;
  private showHelp = false;
  private showSettings = false;
  private shopTab: 'weapons' | 'items' = 'weapons';
  private gamepadConnected = false;

  // Input state
  private keysHeld = new Set<string>();
  private draggingAim = false;
  private rafId = 0;
  private lastTime = 0;
  private simAccum = 0;
  private moveRepeat = 0;
  private hudDirty = true;
  private lastHudKey = '';
  private shotRecordingActive = false;

  constructor(container: HTMLElement) {
    this.settings = loadSettings();
    this.setupDraft = structuredClone(this.settings.lastMatchConfig);

    this.sound.setMuted(this.settings.muted);
    this.sound.setVolume(this.settings.volume);

    this.root = document.createElement('div');
    this.root.className = 'stage-root';
    this.root.innerHTML = `
      <div class="gl-host"></div>
      <div class="world-overlay"></div>
      <div class="flash-overlay"></div>
      <div class="replay-banner-slot"></div>
      <div class="hud-layer"></div>
      <div class="modal-layer"></div>
    `;
    container.innerHTML = '';
    container.appendChild(this.root);

    this.glHost = this.root.querySelector('.gl-host')!;
    this.worldOverlay = this.root.querySelector('.world-overlay')!;
    this.flashOverlay = this.root.querySelector('.flash-overlay')!;
    this.replayBannerSlot = this.root.querySelector('.replay-banner-slot')!;
    this.hudLayer = this.root.querySelector('.hud-layer')!;
    this.modalLayer = this.root.querySelector('.modal-layer')!;

    this.applyAccessibilityAttrs();

    this.renderer = new Modern3DRenderer(this.glHost, this.settings.graphicsQuality);

    // Live 3D attract-mode battlefield behind title/setup screens
    this.attractEngine = new GameEngine({
      players: [
        { id: 0, name: 'Alpha', color: PLAYER_COLORS[0], type: 'cpu', cpu: { ...CPU_PRESETS[3] } },
        { id: 1, name: 'Bravo', color: PLAYER_COLORS[1], type: 'cpu', cpu: { ...CPU_PRESETS[3] } },
        { id: 2, name: 'Charlie', color: PLAYER_COLORS[2], type: 'cpu', cpu: { ...CPU_PRESETS[4] } },
        { id: 3, name: 'Delta', color: PLAYER_COLORS[3], type: 'cpu', cpu: { ...CPU_PRESETS[2] } },
      ],
      rounds: 20,
      terrain: 'random',
      walls: 'bounce',
      turnTimer: 0,
      seed: '2027-attract',
    });
    this.attractEngine.startNextRound();

    this.engine = new GameEngine(this.setupDraft);

    this.bindEvents();
    this.renderUI();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private applyAccessibilityAttrs(): void {
    document.documentElement.style.setProperty('--ui-scale', String(this.settings.uiScale));
    document.documentElement.setAttribute(
      'data-reduced-motion',
      this.settings.reducedMotion ? 'true' : 'false',
    );
  }

  private persistSettings(): void {
    this.settings.lastMatchConfig = structuredClone(this.setupDraft);
    saveSettings(this.settings);
    this.applyAccessibilityAttrs();
    this.renderer.setQuality(this.settings.graphicsQuality);
    this.sound.setMuted(this.settings.muted);
    this.sound.setVolume(this.settings.volume);
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.renderer.resize(this.glHost.clientWidth, this.glHost.clientHeight);
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', (e) => {
      this.keysHeld.delete(e.code);
    });

    this.renderer.canvas.addEventListener('pointerdown', (e) => {
      if (this.screen !== 'playing' || this.paused || this.showHelp || this.showSettings) return;
      if (this.replay.playing) return;
      if (this.engine.phase !== 'aiming' || this.engine.getCurrentPlayer().type !== 'human') return;
      this.draggingAim = true;
      this.aimFromPointer(e.clientX, e.clientY);
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.draggingAim) return;
      this.aimFromPointer(e.clientX, e.clientY);
    });

    window.addEventListener('pointerup', () => {
      this.draggingAim = false;
    });
  }

  private aimFromPointer(clientX: number, clientY: number): void {
    const worldPt = this.renderer.screenToWorld(clientX, clientY);
    if (!worldPt) return;
    const tank = this.engine.getCurrentTank();
    const dx = worldPt.x - tank.x;
    const dy = tank.y - 5 - worldPt.y;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const clampedDeg = Math.max(0, Math.min(180, deg));
    const dist = Math.hypot(dx, dy);
    const power = Math.max(5, Math.min(100, (dist / 160) * 100));
    tank.angle = Math.round(clampedDeg * 10) / 10;
    tank.power = Math.round(power * 10) / 10;
    this.hudDirty = true;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    const typingInInput =
      target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

    // Global shortcuts
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'q') {
      e.preventDefault();
      quitApp();
      return;
    }
    if ((e.metaKey && e.ctrlKey && e.key.toLowerCase() === 'f') || (!typingInInput && e.key.toLowerCase() === 'f')) {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (typingInInput) {
      if (e.key === 'Escape') {
        target.blur();
      }
      return;
    }

    this.keysHeld.add(e.code);

    if (e.key.toLowerCase() === 'h') {
      e.preventDefault();
      this.showHelp = !this.showHelp;
      this.showSettings = false;
      this.renderUI();
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.showHelp || this.showSettings) {
        this.showHelp = false;
        this.showSettings = false;
        this.renderUI();
        return;
      }
      if (this.replay.playing) {
        this.stopReplay();
        return;
      }
      if (this.screen === 'playing') {
        this.paused = !this.paused;
        this.renderUI();
      } else if (this.screen === 'setup') {
        this.screen = 'title';
        this.renderUI();
      }
      return;
    }

    if (this.showHelp || this.showSettings) return;

    if (this.replay.playing) {
      if (e.code === 'Space' || e.key.toLowerCase() === 'r') {
        e.preventDefault();
        this.stopReplay();
      }
      return;
    }

    // Menu / Summary / Shop Enter key
    if (e.key === 'Enter') {
      if (this.screen === 'title') {
        e.preventDefault();
        this.screen = 'setup';
        this.renderUI();
        return;
      }
      if (this.screen === 'round_summary') {
        e.preventDefault();
        this.proceedAfterRoundSummary();
        return;
      }
      if (this.screen === 'shop') {
        e.preventDefault();
        this.finishShopperTurn();
        return;
      }
      if (this.screen === 'match_over') {
        e.preventDefault();
        this.screen = 'setup';
        this.renderUI();
        return;
      }
    }

    if (this.screen !== 'playing') return;

    if (e.key.toLowerCase() === 'p') {
      e.preventDefault();
      this.paused = !this.paused;
      this.renderUI();
      return;
    }

    if (e.key.toLowerCase() === 'r' && this.replay.lastKillReplay) {
      e.preventDefault();
      this.startReplay();
      return;
    }

    if (this.paused) return;
    if (this.engine.phase !== 'aiming' || this.engine.getCurrentPlayer().type !== 'human') return;

    const step = e.shiftKey ? 0.5 : 2;
    switch (e.code) {
      case 'ArrowLeft':
        e.preventDefault();
        this.engine.adjustAngle(step);
        this.hudDirty = true;
        break;
      case 'ArrowRight':
        e.preventDefault();
        this.engine.adjustAngle(-step);
        this.hudDirty = true;
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.engine.adjustPower(step);
        this.hudDirty = true;
        break;
      case 'ArrowDown':
        e.preventDefault();
        this.engine.adjustPower(-step);
        this.hudDirty = true;
        break;
      case 'Space':
        e.preventDefault();
        this.triggerFire();
        break;
      case 'Tab':
      case 'KeyE':
        e.preventDefault();
        this.engine.cycleWeapon(1);
        this.hudDirty = true;
        break;
      case 'KeyQ':
        e.preventDefault();
        this.engine.cycleWeapon(-1);
        this.hudDirty = true;
        break;
      case 'KeyA':
        e.preventDefault();
        this.engine.moveCurrentTank(-1);
        this.hudDirty = true;
        break;
      case 'KeyD':
        e.preventDefault();
        this.engine.moveCurrentTank(1);
        this.hudDirty = true;
        break;
      case 'KeyS':
        e.preventDefault();
        if (this.engine.raiseShieldCurrentTank()) {
          this.hudDirty = true;
        }
        break;
      case 'KeyT':
        e.preventDefault();
        if (this.engine.fireTracerCurrentTank()) {
          this.hudDirty = true;
        }
        break;
      default:
        break;
    }
  };

  private triggerFire(): void {
    if (this.engine.phase !== 'aiming') return;
    const player = this.engine.getCurrentPlayer();
    const weaponDef = WEAPONS[player.selectedWeapon];
    this.replay.startShotRecording(this.engine.ctx, player.name, weaponDef.name);
    this.shotRecordingActive = true;
    this.engine.fireCurrentTank();
    this.hudDirty = true;
  }

  private startReplay(): void {
    if (this.replay.startPlayback()) {
      this.renderReplayBanner();
    }
  }

  private stopReplay(): void {
    this.replay.stopPlayback();
    this.engine.ctx.terrain.dirty = true;
    this.renderReplayBanner();
  }

  private startNewMatch(config: MatchConfig): void {
    this.setupDraft = structuredClone(config);
    this.persistSettings();
    this.engine = new GameEngine(this.setupDraft);
    this.replay.lastKillReplay = null;
    this.replay.stopPlayback();
    this.paused = false;
    this.screen = 'playing';
    this.engine.startNextRound();
    this.hudDirty = true;
    this.renderUI();
  }

  private startQuickEightPlayerMatch(): void {
    const players: PlayerConfig[] = DEFAULT_NAMES.map((name, idx) => ({
      id: idx,
      name,
      color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
      type: idx === 0 ? 'human' : 'cpu',
      cpu: { ...CPU_PRESETS[idx % CPU_PRESETS.length] },
    }));
    this.startNewMatch({
      players,
      rounds: 10,
      terrain: 'random',
      walls: 'random',
      turnTimer: 0,
      seed: this.setupDraft.seed || '2027',
    });
  }

  private proceedAfterRoundSummary(): void {
    if (this.engine.isMatchComplete()) {
      this.screen = 'match_over';
      this.renderUI();
      return;
    }
    const humanWaiting = this.engine.beginShop();
    if (humanWaiting) {
      this.screen = 'shop';
      this.renderUI();
    } else {
      // All CPU match: show brief shop log or jump directly to next round
      this.screen = 'shop';
      this.renderUI();
    }
  }

  private finishShopperTurn(): void {
    const moreHumans = this.engine.finishCurrentShopper();
    if (moreHumans) {
      this.renderUI();
    } else {
      this.engine.startNextRound();
      this.screen = 'playing';
      this.hudDirty = true;
      this.renderUI();
    }
  }

  private pollContinuousInputs(dt: number): void {
    const gp = this.gamepad.poll(dt);
    if (gp.connected !== this.gamepadConnected) {
      this.gamepadConnected = gp.connected;
      this.hudDirty = true;
    }

    if (gp.helpPressed) {
      this.showHelp = !this.showHelp;
      this.renderUI();
      return;
    }
    if (gp.pausePressed && this.screen === 'playing') {
      this.paused = !this.paused;
      this.renderUI();
      return;
    }
    if (this.replay.playing && (gp.firePressed || gp.cancelPressed || gp.replayPressed)) {
      this.stopReplay();
      return;
    }
    if (this.screen !== 'playing' && gp.confirmPressed && !this.showHelp && !this.showSettings) {
      if (this.screen === 'title') {
        this.screen = 'setup';
        this.renderUI();
      } else if (this.screen === 'round_summary') {
        this.proceedAfterRoundSummary();
      } else if (this.screen === 'shop') {
        this.finishShopperTurn();
      }
      return;
    }

    if (this.screen !== 'playing' || this.paused || this.showHelp || this.showSettings || this.replay.playing) {
      return;
    }

    if (gp.replayPressed && this.replay.lastKillReplay) {
      this.startReplay();
      return;
    }

    if (this.engine.phase !== 'aiming' || this.engine.getCurrentPlayer().type !== 'human') return;

    const fine = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight');
    const rate = fine ? 14 : 58;

    if (this.keysHeld.has('ArrowLeft')) {
      this.engine.adjustAngle(rate * dt);
      this.hudDirty = true;
    }
    if (this.keysHeld.has('ArrowRight')) {
      this.engine.adjustAngle(-rate * dt);
      this.hudDirty = true;
    }
    if (this.keysHeld.has('ArrowUp')) {
      this.engine.adjustPower(rate * dt);
      this.hudDirty = true;
    }
    if (this.keysHeld.has('ArrowDown')) {
      this.engine.adjustPower(-rate * dt);
      this.hudDirty = true;
    }

    this.moveRepeat = Math.max(0, this.moveRepeat - dt);
    if (this.moveRepeat <= 0) {
      if (this.keysHeld.has('KeyA')) {
        this.engine.moveCurrentTank(-1);
        this.moveRepeat = 0.06;
        this.hudDirty = true;
      } else if (this.keysHeld.has('KeyD')) {
        this.engine.moveCurrentTank(1);
        this.moveRepeat = 0.06;
        this.hudDirty = true;
      }
    }

    // Apply Gamepad aiming & actions
    if (gp.angleDelta !== 0) {
      this.engine.adjustAngle(gp.angleDelta);
      this.hudDirty = true;
    }
    if (gp.powerDelta !== 0) {
      this.engine.adjustPower(gp.powerDelta);
      this.hudDirty = true;
    }
    if (gp.moveDir !== 0) {
      this.engine.moveCurrentTank(gp.moveDir);
      this.hudDirty = true;
    }
    if (gp.weaponPrevPressed) {
      this.engine.cycleWeapon(-1);
      this.hudDirty = true;
    }
    if (gp.weaponNextPressed) {
      this.engine.cycleWeapon(1);
      this.hudDirty = true;
    }
    if (gp.shieldPressed) {
      this.engine.raiseShieldCurrentTank();
      this.hudDirty = true;
    }
    if (gp.tracerPressed) {
      this.engine.fireTracerCurrentTank();
      this.hudDirty = true;
    }
    if (gp.firePressed) {
      this.triggerFire();
    }
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.pollContinuousInputs(dt);

    const activeEngine = this.screen === 'title' || this.screen === 'setup' ? this.attractEngine : this.engine;

    if (this.screen === 'title' || this.screen === 'setup') {
      // Keep live 3D attract-mode skirmish running behind menu
      this.simAccum += dt;
      while (this.simAccum >= FIXED_DT) {
        this.simAccum -= FIXED_DT;
        const ended = this.attractEngine.update(FIXED_DT, false);
        this.attractEngine.drainSounds();
        this.attractEngine.drainKillEvents();
        if (ended) {
          this.attractEngine.startNextRound();
        }
      }
    } else if (this.screen === 'playing' && !this.paused && !this.showHelp && !this.showSettings) {
      if (this.replay.playing) {
        const frame = this.replay.stepPlayback(dt);
        if (!frame) {
          this.stopReplay();
        }
      } else {
        this.simAccum += dt;
        while (this.simAccum >= FIXED_DT) {
          this.simAccum -= FIXED_DT;
          const prevPhase = this.engine.phase;
          const prevPlayer = this.engine.getCurrentPlayer();

          // Start shot recording right before CPU fires
          if (prevPhase === 'aiming' && prevPlayer.type === 'cpu' && this.engine.cpuThinkTimer <= FIXED_DT) {
            this.replay.startShotRecording(
              this.engine.ctx,
              prevPlayer.name,
              WEAPONS[prevPlayer.selectedWeapon].name,
            );
            this.shotRecordingActive = true;
          }

          const terrainWasDirty = this.engine.ctx.terrain.dirty;
          const roundEnded = this.engine.update(FIXED_DT, false);

          // Drain spatial sounds
          this.sound.setListenerX(this.renderer.getCameraFocusSimX());
          for (const ev of this.engine.drainSounds()) {
            this.sound.play(ev);
          }

          // Track kills for Kill-Shot Replay
          const kills = this.engine.drainKillEvents();
          for (const k of kills) {
            const victim = this.engine.players[k.victimId];
            this.replay.noteKill(victim?.name ?? 'Tank', k.x, k.y);
          }

          if (this.shotRecordingActive) {
            const terrainChanged = !terrainWasDirty && this.engine.ctx.terrain.dirty;
            this.replay.captureFrame(this.engine.ctx, terrainChanged);
            if (this.engine.phase === 'aiming' || this.engine.phase === 'round_over') {
              const savedKill = this.replay.finishShotRecording();
              this.shotRecordingActive = false;
              if (savedKill && this.settings.autoKillReplay && !roundEnded) {
                this.startReplay();
                break;
              }
            }
          }

          if (roundEnded) {
            this.screen = 'round_summary';
            this.renderUI();
            break;
          }
        }
      }
    }

    // Render 3D Scene
    const replayFrame = this.replay.playing ? this.replay.getCurrentReplayFrame() : null;
    const ctx = activeEngine.ctx;
    this.renderer.render(
      dt,
      ctx.terrain,
      ctx.wallMode,
      ctx.wind,
      activeEngine.players,
      ctx.tanks,
      ctx.projectiles,
      ctx.explosions,
      ctx.beams,
      ctx.napalm,
      ctx.tracerArcs,
      ctx.screenShake,
      {
        colorblindMode: this.settings.colorblindMode,
        reducedMotion: this.settings.reducedMotion,
        activePlayerId: this.screen === 'playing' ? activeEngine.getCurrentPlayer().id : null,
        phase: activeEngine.phase,
        isReplay: this.replay.playing,
        replayFrame,
        replayKillPos: this.replay.lastKillReplay
          ? { x: this.replay.lastKillReplay.killX, y: this.replay.lastKillReplay.killY }
          : undefined,
      },
    );

    // Nuke screen flash (respecting Reduced Motion)
    const flashVal = replayFrame ? replayFrame.screenFlash : ctx.screenFlash;
    this.flashOverlay.style.opacity =
      this.settings.reducedMotion || flashVal <= 0 ? '0' : String(Math.min(0.85, flashVal * 1.4));

    // Update 3D-projected Retina HTML tank plates & floating text
    if (this.screen === 'playing') {
      this.renderWorldOverlay();
      const curP = this.engine.getCurrentPlayer();
      const curT = this.engine.getCurrentTank();
      const hudKey = [
        curP.id,
        curP.money,
        curP.selectedWeapon,
        curP.weapons[curP.selectedWeapon],
        this.engine.phase,
        this.engine.roundNumber,
        this.engine.ctx.wind,
        Math.ceil(this.engine.turnTimerRemaining),
        curT.angle.toFixed(1),
        curT.power.toFixed(1),
        curT.fuel,
        curT.shield ? curT.shield.hp : -1,
        this.replay.lastKillReplay ? 1 : 0,
        this.replay.playing ? 1 : 0,
        this.paused ? 1 : 0,
        this.gamepadConnected ? 1 : 0,
        this.settings.muted ? 1 : 0,
        this.settings.graphicsQuality,
        this.settings.legendCollapsed ? 1 : 0,
      ].join('|');
      if (this.hudDirty || hudKey !== this.lastHudKey) {
        this.renderPlayingHud();
        this.hudDirty = false;
        this.lastHudKey = hudKey;
      }
    } else {
      this.worldOverlay.innerHTML = '';
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private renderWorldOverlay(): void {
    const ctx = this.engine.ctx;
    const replayFrame = this.replay.playing ? this.replay.getCurrentReplayFrame() : null;
    const activeId = this.engine.getCurrentPlayer().id;
    const tanks = replayFrame ? replayFrame.tanks : ctx.tanks;

    let html = '';
    for (const t of tanks) {
      if (!t.alive) continue;
      const p = this.engine.players[t.playerId];
      if (!p) continue;
      const pos = this.renderer.projectToScreen(t.x, t.y - 22, 0);
      if (!pos.visible) continue;
      const color = getPlayerDisplayColor(p.id, p.color, this.settings.colorblindMode);
      const hpPct = Math.max(0, Math.min(100, (t.hp / t.maxHp) * 100));
      const shieldHp = 'shieldHp' in t ? t.shieldHp : t.shield ? t.shield.hp : 0;
      const shieldType = 'shieldType' in t ? t.shieldType : t.shield ? t.shield.type : null;
      const isTurn = !this.replay.playing && this.engine.phase === 'aiming' && t.playerId === activeId;

      html += `
        <div class="tank-plate ${isTurn ? 'active' : ''}" style="left:${pos.x.toFixed(1)}px;top:${pos.y.toFixed(1)}px">
          <div class="tank-plate-name">
            <span class="tank-plate-dot" style="background:${color}"></span>
            <span>P${p.id + 1} ${escapeHtml(p.name)}</span>
          </div>
          <div class="tank-hp-track">
            <div class="tank-hp-fill" style="width:${hpPct}%;background:${hpPct > 40 ? '#4ade80' : hpPct > 20 ? '#facc15' : '#f43f5e'}"></div>
          </div>
          ${shieldType ? `<div class="tank-shield-tag">${shieldType === 'shield_deflector' ? 'DEFLECTOR' : `SHD ${shieldHp}`}</div>` : ''}
        </div>
      `;
    }

    if (!this.replay.playing) {
      for (const ft of ctx.floatingTexts) {
        const pos = this.renderer.projectToScreen(ft.x, ft.y, 1.5);
        if (!pos.visible) continue;
        const alpha = Math.max(0, 1 - ft.age / ft.duration);
        html += `<div class="float-dmg" style="left:${pos.x.toFixed(1)}px;top:${pos.y.toFixed(1)}px;color:${ft.color};opacity:${alpha.toFixed(2)}">${escapeHtml(ft.text)}</div>`;
      }
    }

    this.worldOverlay.innerHTML = html;
  }

  private renderReplayBanner(): void {
    if (!this.replay.playing || !this.replay.lastKillReplay) {
      this.replayBannerSlot.innerHTML = '';
      return;
    }
    const r = this.replay.lastKillReplay;
    this.replayBannerSlot.innerHTML = `
      <div class="replay-banner">
        <span class="replay-dot"></span>
        <span><strong>KILL-SHOT REPLAY</strong> · ${escapeHtml(r.shooterName)} eliminated ${escapeHtml(r.victimName)} (${escapeHtml(r.weaponName)})</span>
        <button class="btn btn-sm" id="btn-skip-replay">Skip (Space)</button>
      </div>
    `;
    this.replayBannerSlot.querySelector('#btn-skip-replay')?.addEventListener('click', () => this.stopReplay());
  }

  private renderPlayingHud(): void {
    const p = this.engine.getCurrentPlayer();
    const t = this.engine.getCurrentTank();
    const ctx = this.engine.ctx;
    const playerColor = getPlayerDisplayColor(p.id, p.color, this.settings.colorblindMode);
    const windDir = ctx.wind > 1 ? '→' : ctx.wind < -1 ? '←' : '•';
    const isHumanAiming =
      this.engine.phase === 'aiming' && p.type === 'human' && !this.paused && !this.replay.playing;

    const ownedWeapons = WEAPON_ORDER.filter((w) => w === 'shell' || p.weapons[w] > 0);
    const weaponOptions = ownedWeapons
      .map((w) => {
        const def = WEAPONS[w];
        const qty = w === 'shell' ? '∞' : `x${p.weapons[w]}`;
        return `<option value="${w}" ${w === p.selectedWeapon ? 'selected' : ''}>${def.name} (${qty})</option>`;
      })
      .join('');

    const totalShields =
      p.items.shield_light + p.items.shield_medium + p.items.shield_heavy + p.items.shield_deflector;

    this.hudLayer.innerHTML = `
      <div class="hud-top">
        <div class="glass-bar hud-pill-group">
          <div class="player-turn-badge">
            <span class="player-swatch" style="background:${playerColor}"></span>
            <span>${escapeHtml(p.name)}</span>
            <span class="badge">${p.type === 'cpu' ? `CPU ${p.cpu.presetName}` : 'HUMAN'}</span>
          </div>
          <div class="hud-stat">
            <span class="hud-label">Cash</span>
            <span class="hud-value" style="color:#fcd34d">$${p.money}</span>
          </div>
          <div class="hud-stat">
            <span class="hud-label">Round</span>
            <span class="hud-value">${this.engine.roundNumber}/${this.engine.config.rounds}</span>
          </div>
          <div class="wind-box" title="Wind strength and direction">
            <span class="hud-label">Wind</span>
            <span class="wind-arrow">${windDir} ${Math.abs(ctx.wind)}</span>
          </div>
          <span class="badge">${TERRAIN_LABELS[ctx.terrain.type]}</span>
          <span class="badge badge-warn">Walls: ${WALL_LABELS[ctx.wallMode]}</span>
          ${
            this.engine.config.turnTimer > 0 && p.type === 'human'
              ? `<div class="hud-stat"><span class="hud-label">Timer</span><span class="hud-value" style="color:${this.engine.turnTimerRemaining < 6 ? '#f43f5e' : '#38bdf8'}">${Math.ceil(this.engine.turnTimerRemaining)}s</span></div>`
              : ''
          }
          ${this.gamepadConnected ? `<span class="badge">Gamepad Ready</span>` : ''}
        </div>

        <div class="glass-bar hud-pill-group">
          ${
            this.replay.lastKillReplay
              ? `<button class="btn btn-sm" id="hud-replay">Replay Kill (R)</button>`
              : ''
          }
          <button class="btn btn-sm" id="hud-mute">${this.settings.muted ? 'Audio: Off' : 'Audio: On'}</button>
          <button class="btn btn-sm" id="hud-settings">Settings (${this.settings.graphicsQuality.toUpperCase()})</button>
          <button class="btn btn-sm" id="hud-help">Help (H)</button>
          <button class="btn btn-sm" id="hud-pause">${this.paused ? 'Resume' : 'Pause (P)'}</button>
        </div>
      </div>

      <div>
        <div class="hud-bottom glass-bar">
          <div class="hud-controls">
            <div class="slider-control">
              <span class="hud-label">Angle</span>
              <input id="hud-angle" type="range" min="0" max="180" step="0.5" value="${t.angle}" ${isHumanAiming ? '' : 'disabled'} />
              <span class="hud-value">${t.angle.toFixed(1)}°</span>
            </div>
            <div class="slider-control">
              <span class="hud-label">Power</span>
              <input id="hud-power" type="range" min="0" max="100" step="0.5" value="${t.power}" ${isHumanAiming ? '' : 'disabled'} />
              <span class="hud-value">${t.power.toFixed(1)}</span>
            </div>
            <div class="weapon-strip">
              <button class="btn btn-sm" id="hud-w-prev" ${isHumanAiming ? '' : 'disabled'}>◀</button>
              <select class="weapon-select" id="hud-weapon" ${isHumanAiming ? '' : 'disabled'}>${weaponOptions}</select>
              <button class="btn btn-sm" id="hud-w-next" ${isHumanAiming ? '' : 'disabled'}>▶</button>
            </div>
            <div class="hud-pill-group">
              <button class="btn btn-sm" id="hud-move-l" ${isHumanAiming && t.fuel > 0 ? '' : 'disabled'}>◀ Move</button>
              <span class="mono" style="font-size:0.78rem;color:var(--text-secondary)">Fuel ${t.fuel}</span>
              <button class="btn btn-sm" id="hud-move-r" ${isHumanAiming && t.fuel > 0 ? '' : 'disabled'}>Move ▶</button>
              <button class="btn btn-sm" id="hud-shield" ${isHumanAiming && !t.shield && totalShields > 0 ? '' : 'disabled'}>Shield (${totalShields})</button>
              <button class="btn btn-sm" id="hud-tracer" ${isHumanAiming && p.items.tracer > 0 ? '' : 'disabled'}>Tracer (${p.items.tracer})</button>
            </div>
          </div>
          <button class="btn btn-fire" id="hud-fire" ${isHumanAiming ? '' : 'disabled'}>FIRE (Space)</button>
        </div>

        <div class="key-legend">
          ${
            this.settings.legendCollapsed
              ? `<span>Controls hidden</span>`
              : `<span><span class="kbd">←/→</span> Angle · <span class="kbd">↑/↓</span> Power (<span class="kbd">Shift</span> fine) · <span class="kbd">Space</span> Fire · <span class="kbd">Q/E</span> Weapon · <span class="kbd">A/D</span> Move · <span class="kbd">S</span> Shield · <span class="kbd">T</span> Tracer · <span class="kbd">R</span> Kill Replay · <span class="kbd">H</span> Help · Drag canvas to aim</span>`
          }
          <button class="btn btn-sm" id="hud-toggle-legend">${this.settings.legendCollapsed ? 'Show Keys' : 'Hide Keys'}</button>
        </div>
      </div>
    `;

    this.hudLayer.querySelector('#hud-angle')?.addEventListener('input', (e) => {
      t.angle = parseFloat((e.target as HTMLInputElement).value);
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-power')?.addEventListener('input', (e) => {
      t.power = parseFloat((e.target as HTMLInputElement).value);
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-weapon')?.addEventListener('change', (e) => {
      this.engine.selectWeapon((e.target as HTMLSelectElement).value as WeaponId);
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-w-prev')?.addEventListener('click', () => {
      this.engine.cycleWeapon(-1);
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-w-next')?.addEventListener('click', () => {
      this.engine.cycleWeapon(1);
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-move-l')?.addEventListener('click', () => {
      this.engine.moveCurrentTank(-1);
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-move-r')?.addEventListener('click', () => {
      this.engine.moveCurrentTank(1);
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-shield')?.addEventListener('click', () => {
      this.engine.raiseShieldCurrentTank();
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-tracer')?.addEventListener('click', () => {
      this.engine.fireTracerCurrentTank();
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-fire')?.addEventListener('click', () => this.triggerFire());
    this.hudLayer.querySelector('#hud-replay')?.addEventListener('click', () => this.startReplay());
    this.hudLayer.querySelector('#hud-mute')?.addEventListener('click', () => {
      this.settings.muted = !this.settings.muted;
      this.persistSettings();
      this.hudDirty = true;
    });
    this.hudLayer.querySelector('#hud-settings')?.addEventListener('click', () => {
      this.showSettings = true;
      this.renderUI();
    });
    this.hudLayer.querySelector('#hud-help')?.addEventListener('click', () => {
      this.showHelp = true;
      this.renderUI();
    });
    this.hudLayer.querySelector('#hud-pause')?.addEventListener('click', () => {
      this.paused = !this.paused;
      this.renderUI();
    });
    this.hudLayer.querySelector('#hud-toggle-legend')?.addEventListener('click', () => {
      this.settings.legendCollapsed = !this.settings.legendCollapsed;
      this.persistSettings();
      this.hudDirty = true;
    });
  }

  private renderUI(): void {
    this.renderReplayBanner();

    if (this.screen === 'playing') {
      this.renderPlayingHud();
    } else {
      this.hudLayer.innerHTML = '';
    }

    if (this.showHelp) {
      this.renderHelpModal();
      return;
    }
    if (this.showSettings) {
      this.renderSettingsModal();
      return;
    }
    if (this.screen === 'playing' && this.paused) {
      this.renderPauseModal();
      return;
    }

    switch (this.screen) {
      case 'title':
        this.renderTitleScreen();
        break;
      case 'setup':
        this.renderSetupScreen();
        break;
      case 'playing':
        this.modalLayer.innerHTML = '';
        break;
      case 'round_summary':
        this.renderRoundSummaryScreen();
        break;
      case 'shop':
        this.renderShopScreen();
        break;
      case 'match_over':
        this.renderMatchOverScreen();
        break;
      default: {
        const _exhaustive: never = this.screen;
        throw new Error(`Unhandled screen: ${String(_exhaustive)}`);
      }
    }
  }

  private renderTitleScreen(): void {
    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card title-card">
          <div class="title-eyebrow">STAGE 2027 · MODERN 3D EDITION</div>
          <h1 class="title-heading">Tank Wars Evolution</h1>
          <p class="title-sub">
            GPU-accelerated 3D turn-based artillery with destructible terrain, PBR lighting,
            spatial procedural audio, kill-shot replays, and gamepad support.
          </p>
          <div class="title-actions">
            <button class="btn btn-primary" id="btn-setup">Configure New Match (Enter)</button>
            <button class="btn btn-fire" id="btn-quick-8">Quick 8-Player Battle (1 Human + 7 CPUs)</button>
            <div class="grid-2">
              <button class="btn" id="btn-settings">Graphics & Accessibility</button>
              <button class="btn" id="btn-help">Controls & Help (H)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.querySelector('#btn-setup')?.addEventListener('click', () => {
      this.screen = 'setup';
      this.renderUI();
    });
    this.modalLayer.querySelector('#btn-quick-8')?.addEventListener('click', () => {
      this.startQuickEightPlayerMatch();
    });
    this.modalLayer.querySelector('#btn-settings')?.addEventListener('click', () => {
      this.showSettings = true;
      this.renderUI();
    });
    this.modalLayer.querySelector('#btn-help')?.addEventListener('click', () => {
      this.showHelp = true;
      this.renderUI();
    });
  }

  private renderSetupScreen(): void {
    const cfg = this.setupDraft;

    const playerRows = cfg.players
      .map((p, idx) => {
        const displayColor = getPlayerDisplayColor(idx, p.color, this.settings.colorblindMode);
        const presetOptions = [
          ...CPU_PRESETS.map(
            (pr) => `<option value="${pr.presetName}" ${p.cpu.presetName === pr.presetName ? 'selected' : ''}>${pr.presetName} (${pr.intelligence}/${pr.skill}/${pr.aggression})</option>`,
          ),
          `<option value="Custom" ${p.cpu.presetName === 'Custom' ? 'selected' : ''}>Custom</option>`,
        ].join('');

        const ratingSelect = (field: 'intelligence' | 'skill' | 'aggression', label: string, val: CpuRating) => `
          <label>${label}
            <select data-pidx="${idx}" data-cpu-field="${field}">
              ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${val === n ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </label>
        `;

        return `
          <div class="player-row">
            <span class="player-swatch" style="background:${displayColor};width:18px;height:18px;cursor:pointer" data-pidx="${idx}" data-action="cycle-color" title="Cycle Color"></span>
            <input type="text" maxlength="16" value="${escapeHtml(p.name)}" data-pidx="${idx}" data-field="name" />
            <select data-pidx="${idx}" data-field="type">
              <option value="human" ${p.type === 'human' ? 'selected' : ''}>Human</option>
              <option value="cpu" ${p.type === 'cpu' ? 'selected' : ''}>CPU</option>
            </select>
            ${
              p.type === 'cpu'
                ? `<select data-pidx="${idx}" data-field="preset">${presetOptions}</select>
                   <div class="cpu-sliders">
                     ${ratingSelect('intelligence', 'I', p.cpu.intelligence)}
                     ${ratingSelect('skill', 'S', p.cpu.skill)}
                     ${ratingSelect('aggression', 'A', p.cpu.aggression)}
                   </div>`
                : `<span style="color:var(--text-secondary);font-size:0.8rem">Hot-Seat Keyboard / Mouse / Gamepad</span><div></div>`
            }
            <button class="btn btn-sm" data-pidx="${idx}" data-action="remove-player" ${cfg.players.length <= 2 ? 'disabled' : ''}>✕</button>
          </div>
        `;
      })
      .join('');

    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card">
          <div class="section-header">
            <h2>Match Setup</h2>
            <div class="hud-pill-group">
              <button class="btn btn-sm" id="setup-add-player" ${cfg.players.length >= 8 ? 'disabled' : ''}>+ Add Player (${cfg.players.length}/8)</button>
              <button class="btn btn-sm" id="setup-settings">Settings</button>
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>Rounds (1–20)</label>
              <input id="setup-rounds" type="number" min="1" max="20" value="${cfg.rounds}" />
            </div>
            <div class="field">
              <label>Terrain</label>
              <select id="setup-terrain">
                ${(Object.keys(TERRAIN_LABELS) as TerrainSetting[])
                  .map((k) => `<option value="${k}" ${cfg.terrain === k ? 'selected' : ''}>${TERRAIN_LABELS[k]}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label>Walls</label>
              <select id="setup-walls">
                ${(Object.keys(WALL_LABELS) as WallModeSetting[])
                  .map((k) => `<option value="${k}" ${cfg.walls === k ? 'selected' : ''}>${WALL_LABELS[k]}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label>Turn Timer</label>
              <select id="setup-timer">
                ${([0, 15, 30, 60] as TurnTimerSetting[])
                  .map((t) => `<option value="${t}" ${cfg.turnTimer === t ? 'selected' : ''}>${t === 0 ? 'Off' : `${t} seconds`}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label>Deterministic Seed</label>
              <div style="display:flex;gap:6px">
                <input id="setup-seed" type="text" value="${escapeHtml(cfg.seed)}" style="flex:1" />
                <button class="btn btn-sm" id="setup-rand-seed">Random</button>
              </div>
            </div>
          </div>

          <div class="players-list">${playerRows}</div>

          <div class="modal-footer">
            <button class="btn" id="setup-back">Back</button>
            <button class="btn btn-primary" id="setup-start">Launch Match</button>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.querySelector('#setup-rounds')?.addEventListener('change', (e) => {
      cfg.rounds = Math.max(1, Math.min(20, parseInt((e.target as HTMLInputElement).value, 10) || 10));
    });
    this.modalLayer.querySelector('#setup-terrain')?.addEventListener('change', (e) => {
      cfg.terrain = (e.target as HTMLSelectElement).value as TerrainSetting;
    });
    this.modalLayer.querySelector('#setup-walls')?.addEventListener('change', (e) => {
      cfg.walls = (e.target as HTMLSelectElement).value as WallModeSetting;
    });
    this.modalLayer.querySelector('#setup-timer')?.addEventListener('change', (e) => {
      cfg.turnTimer = parseInt((e.target as HTMLSelectElement).value, 10) as TurnTimerSetting;
    });
    this.modalLayer.querySelector('#setup-seed')?.addEventListener('input', (e) => {
      cfg.seed = (e.target as HTMLInputElement).value;
    });
    this.modalLayer.querySelector('#setup-rand-seed')?.addEventListener('click', () => {
      cfg.seed = String(Math.floor(1000 + Math.random() * 9000));
      this.renderUI();
    });
    this.modalLayer.querySelector('#setup-add-player')?.addEventListener('click', () => {
      if (cfg.players.length >= 8) return;
      const idx = cfg.players.length;
      cfg.players.push({
        id: idx,
        name: DEFAULT_NAMES[idx] ?? `Tank ${idx + 1}`,
        color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
        type: 'cpu',
        cpu: { ...CPU_PRESETS[idx % CPU_PRESETS.length] },
      });
      this.renderUI();
    });
    this.modalLayer.querySelector('#setup-settings')?.addEventListener('click', () => {
      this.showSettings = true;
      this.renderUI();
    });
    this.modalLayer.querySelector('#setup-back')?.addEventListener('click', () => {
      this.screen = 'title';
      this.renderUI();
    });
    this.modalLayer.querySelector('#setup-start')?.addEventListener('click', () => {
      this.startNewMatch(cfg);
    });

    this.modalLayer.querySelectorAll('[data-pidx]').forEach((el) => {
      const idx = parseInt(el.getAttribute('data-pidx') ?? '0', 10);
      const field = el.getAttribute('data-field');
      const action = el.getAttribute('data-action');
      const cpuField = el.getAttribute('data-cpu-field') as 'intelligence' | 'skill' | 'aggression' | null;

      if (action === 'remove-player') {
        el.addEventListener('click', () => {
          if (cfg.players.length <= 2) return;
          cfg.players.splice(idx, 1);
          this.renderUI();
        });
      } else if (action === 'cycle-color') {
        el.addEventListener('click', () => {
          const cur = PLAYER_COLORS.indexOf(cfg.players[idx].color as (typeof PLAYER_COLORS)[number]);
          cfg.players[idx].color = PLAYER_COLORS[(cur + 1) % PLAYER_COLORS.length];
          this.renderUI();
        });
      } else if (field === 'name') {
        el.addEventListener('input', (e) => {
          cfg.players[idx].name = (e.target as HTMLInputElement).value;
        });
      } else if (field === 'type') {
        el.addEventListener('change', (e) => {
          cfg.players[idx].type = (e.target as HTMLSelectElement).value as 'human' | 'cpu';
          this.renderUI();
        });
      } else if (field === 'preset') {
        el.addEventListener('change', (e) => {
          const val = (e.target as HTMLSelectElement).value;
          const found = CPU_PRESETS.find((pr) => pr.presetName === val);
          if (found) {
            cfg.players[idx].cpu = { ...found };
          } else {
            cfg.players[idx].cpu.presetName = 'Custom';
          }
          this.renderUI();
        });
      } else if (cpuField) {
        el.addEventListener('change', (e) => {
          cfg.players[idx].cpu[cpuField] = parseInt((e.target as HTMLSelectElement).value, 10) as CpuRating;
          cfg.players[idx].cpu.presetName = 'Custom';
          this.renderUI();
        });
      }
    });
  }

  private renderRoundSummaryScreen(): void {
    const winner =
      this.engine.roundWinnerId !== null ? this.engine.players[this.engine.roundWinnerId] : null;
    const rows = this.engine.roundSummary
      .map((entry) => {
        const color = getPlayerDisplayColor(entry.playerId, entry.color, this.settings.colorblindMode);
        return `
          <tr>
            <td><span class="player-swatch" style="background:${color};display:inline-block;margin-right:8px"></span>${escapeHtml(entry.name)}</td>
            <td>${entry.survived ? '<span class="badge">SURVIVED</span>' : '<span style="color:var(--text-secondary)">Destroyed</span>'}</td>
            <td class="mono">${entry.kills}</td>
            <td class="mono">${entry.damage}</td>
            <td class="mono" style="color:${entry.earned >= 0 ? '#4ade80' : '#f43f5e'}">${entry.earned >= 0 ? '+' : ''}$${entry.earned}</td>
            <td class="mono" style="color:#7dd3fc">+$${entry.interest}</td>
            <td class="mono" style="color:#fcd34d;font-weight:700">$${entry.newBalance}</td>
          </tr>
        `;
      })
      .join('');

    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card">
          <div class="section-header">
            <h2>Round ${this.engine.roundNumber} Complete — ${winner ? `${escapeHtml(winner.name)} Wins!` : 'Draw'}</h2>
            ${this.replay.lastKillReplay ? `<button class="btn btn-sm" id="sum-replay">Watch Kill-Shot Replay</button>` : ''}
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Status</th>
                <th>Kills</th>
                <th>Damage</th>
                <th>Round Cash</th>
                <th>Interest</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="modal-footer">
            <button class="btn btn-primary" id="sum-next">
              ${this.engine.isMatchComplete() ? 'Final Scoreboard (Enter)' : 'Open Armory Shop (Enter)'}
            </button>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.querySelector('#sum-next')?.addEventListener('click', () => {
      this.proceedAfterRoundSummary();
    });
    this.modalLayer.querySelector('#sum-replay')?.addEventListener('click', () => {
      this.screen = 'playing';
      this.renderUI();
      this.startReplay();
    });
  }

  private renderShopScreen(): void {
    const shopper = this.engine.getCurrentShopper();
    const feedHtml = this.engine.shopLogs
      .slice(-10)
      .map((l) => `<div><strong>${escapeHtml(l.playerName)}:</strong> ${escapeHtml(l.text)}</div>`)
      .join('');

    if (!shopper) {
      this.modalLayer.innerHTML = `
        <div class="screen-backdrop">
          <div class="panel-card">
            <div class="section-header">
              <h2>Armory Shop — CPU Purchases Complete</h2>
            </div>
            <div class="shop-feed">${feedHtml || 'All commanders saved their funds.'}</div>
            <div class="modal-footer">
              <button class="btn btn-primary" id="shop-next-round">Start Round ${this.engine.roundNumber + 1} (Enter)</button>
            </div>
          </div>
        </div>
      `;
      this.modalLayer.querySelector('#shop-next-round')?.addEventListener('click', () => {
        this.engine.startNextRound();
        this.screen = 'playing';
        this.hudDirty = true;
        this.renderUI();
      });
      return;
    }

    const shopperColor = getPlayerDisplayColor(shopper.id, shopper.color, this.settings.colorblindMode);
    const cardsHtml =
      this.shopTab === 'weapons'
        ? WEAPON_ORDER.filter((w) => w !== 'shell')
            .map((wid) => {
              const def = WEAPONS[wid];
              const canAfford = shopper.money >= def.cost;
              return `
                <div class="shop-card">
                  <div class="shop-card-top">
                    <span class="shop-card-name">${def.name}</span>
                    <span class="shop-card-cost">$${def.cost}</span>
                  </div>
                  <div class="shop-card-desc">${def.description}</div>
                  <div class="shop-card-foot">
                    <span>Owned: ${shopper.weapons[wid]} (+${def.packSize})</span>
                    <button class="btn btn-sm btn-primary" data-buy-weapon="${wid}" ${canAfford ? '' : 'disabled'}>Buy</button>
                  </div>
                </div>
              `;
            })
            .join('')
        : ITEM_ORDER.map((iid) => {
            const def = ITEMS[iid];
            const canAfford = shopper.money >= def.cost;
            return `
              <div class="shop-card">
                <div class="shop-card-top">
                  <span class="shop-card-name">${def.name}</span>
                  <span class="shop-card-cost">$${def.cost}</span>
                </div>
                <div class="shop-card-desc">${def.description}</div>
                <div class="shop-card-foot">
                  <span>Owned: ${shopper.items[iid]} (+${def.packSize})</span>
                  <button class="btn btn-sm btn-primary" data-buy-item="${iid}" ${canAfford ? '' : 'disabled'}>Buy</button>
                </div>
              </div>
            `;
          }).join('');

    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card">
          <div class="section-header">
            <div class="hud-pill-group">
              <span class="player-swatch" style="background:${shopperColor};width:14px;height:14px"></span>
              <h2>Armory Shop — ${escapeHtml(shopper.name)}</h2>
              <span class="badge badge-warn">Cash: $${shopper.money}</span>
            </div>
            <div class="hud-pill-group">
              <button class="btn btn-sm ${this.shopTab === 'weapons' ? 'btn-primary' : ''}" id="tab-weapons">Weapons (13)</button>
              <button class="btn btn-sm ${this.shopTab === 'items' ? 'btn-primary' : ''}" id="tab-items">Defense & Utility (9)</button>
            </div>
          </div>

          ${feedHtml ? `<div class="shop-feed">${feedHtml}</div>` : ''}
          <div class="shop-grid">${cardsHtml}</div>

          <div class="modal-footer">
            <button class="btn btn-primary" id="shop-done">Done Shopping (Enter)</button>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.querySelector('#tab-weapons')?.addEventListener('click', () => {
      this.shopTab = 'weapons';
      this.renderUI();
    });
    this.modalLayer.querySelector('#tab-items')?.addEventListener('click', () => {
      this.shopTab = 'items';
      this.renderUI();
    });
    this.modalLayer.querySelectorAll('[data-buy-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wid = btn.getAttribute('data-buy-weapon') as WeaponId;
        if (this.engine.buyWeapon(shopper.id, wid)) {
          this.sound.play({ type: 'ui_click' });
          this.renderUI();
        }
      });
    });
    this.modalLayer.querySelectorAll('[data-buy-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const iid = btn.getAttribute('data-buy-item') as ItemId;
        if (this.engine.buyItem(shopper.id, iid)) {
          this.sound.play({ type: 'ui_click' });
          this.renderUI();
        }
      });
    });
    this.modalLayer.querySelector('#shop-done')?.addEventListener('click', () => {
      this.finishShopperTurn();
    });
  }

  private renderMatchOverScreen(): void {
    const standings = this.engine.getMatchStandings();
    const champion = standings[0];
    const rows = standings
      .map((p, idx) => {
        const color = getPlayerDisplayColor(p.id, p.color, this.settings.colorblindMode);
        return `
          <tr>
            <td class="mono" style="font-weight:700">#${idx + 1}</td>
            <td><span class="player-swatch" style="background:${color};display:inline-block;margin-right:8px"></span>${escapeHtml(p.name)}</td>
            <td class="mono" style="font-weight:700;color:#4ade80">${p.roundWins}</td>
            <td class="mono" style="color:#fcd34d">$${p.totalEarnings}</td>
            <td class="mono">${p.totalKills}</td>
            <td class="mono">${p.totalDamage}</td>
          </tr>
        `;
      })
      .join('');

    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card">
          <div class="section-header">
            <h2>Match Complete — Champion: ${escapeHtml(champion.name)}</h2>
            <span class="badge">Seed: ${escapeHtml(this.engine.config.seed)}</span>
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Commander</th>
                <th>Round Wins</th>
                <th>Total Earnings</th>
                <th>Kills</th>
                <th>Total Damage</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="modal-footer">
            <button class="btn" id="over-title">Main Menu</button>
            <button class="btn btn-primary" id="over-rematch">Configure Rematch (Enter)</button>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.querySelector('#over-title')?.addEventListener('click', () => {
      this.screen = 'title';
      this.renderUI();
    });
    this.modalLayer.querySelector('#over-rematch')?.addEventListener('click', () => {
      this.screen = 'setup';
      this.renderUI();
    });
  }

  private renderPauseModal(): void {
    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card title-card">
          <h2 style="margin-top:0">Game Paused</h2>
          <div class="title-actions">
            <button class="btn btn-primary" id="pause-resume">Resume Battle (P / Esc)</button>
            <button class="btn" id="pause-settings">Graphics, Audio & Accessibility</button>
            <button class="btn" id="pause-help">Controls & Help (H)</button>
            <button class="btn" id="pause-setup">Abandon Match to Setup</button>
          </div>
        </div>
      </div>
    `;
    this.modalLayer.querySelector('#pause-resume')?.addEventListener('click', () => {
      this.paused = false;
      this.renderUI();
    });
    this.modalLayer.querySelector('#pause-settings')?.addEventListener('click', () => {
      this.showSettings = true;
      this.renderUI();
    });
    this.modalLayer.querySelector('#pause-help')?.addEventListener('click', () => {
      this.showHelp = true;
      this.renderUI();
    });
    this.modalLayer.querySelector('#pause-setup')?.addEventListener('click', () => {
      this.paused = false;
      this.screen = 'setup';
      this.renderUI();
    });
  }

  private renderSettingsModal(): void {
    const s = this.settings;
    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card" style="width:min(640px,95vw)">
          <div class="section-header">
            <h2>Settings — Graphics, Audio & Accessibility</h2>
            <button class="btn btn-sm" id="set-close">Close</button>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <strong>Graphics Quality</strong>
              <span>Default Medium locks 60 fps on Apple M4 with shadows, bloom & 850 particles.</span>
            </div>
            <select id="set-quality" class="weapon-select">
              ${(['low', 'medium', 'high'] as GraphicsQuality[])
                .map((q) => `<option value="${q}" ${s.graphicsQuality === q ? 'selected' : ''}>${q.toUpperCase()}</option>`)
                .join('')}
            </select>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <strong>Colorblind-Safe Player Colors</strong>
              <span>Switches tanks and HUD indicators to the Okabe-Ito high-contrast palette.</span>
            </div>
            <input type="checkbox" id="set-cb" ${s.colorblindMode ? 'checked' : ''} />
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <strong>UI Scale</strong>
              <span>Scales HUD and menu typography cleanly for Retina displays.</span>
            </div>
            <select id="set-scale" class="weapon-select">
              ${([0.85, 1, 1.15, 1.3] as UiScale[])
                .map((sc) => `<option value="${sc}" ${s.uiScale === sc ? 'selected' : ''}>${Math.round(sc * 100)}%</option>`)
                .join('')}
            </select>
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <strong>Reduced Motion</strong>
              <span>Disables camera shake, nuke screen flash, camera swoops, and UI animations.</span>
            </div>
            <input type="checkbox" id="set-motion" ${s.reducedMotion ? 'checked' : ''} />
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <strong>Auto Kill-Shot Replay</strong>
              <span>Automatically plays a slow-motion replay when a shot destroys a tank.</span>
            </div>
            <input type="checkbox" id="set-replay" ${s.autoKillReplay ? 'checked' : ''} />
          </div>

          <div class="settings-row">
            <div class="settings-row-info">
              <strong>Spatial Audio Volume</strong>
              <span>Procedural Web Audio synthesis with stereo panning and canyon reverb.</span>
            </div>
            <div class="hud-pill-group">
              <label><input type="checkbox" id="set-mute" ${s.muted ? 'checked' : ''} /> Mute</label>
              <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${s.volume}" />
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn btn-primary" id="set-done">Done</button>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.querySelector('#set-quality')?.addEventListener('change', (e) => {
      this.settings.graphicsQuality = (e.target as HTMLSelectElement).value as GraphicsQuality;
      this.persistSettings();
    });
    this.modalLayer.querySelector('#set-cb')?.addEventListener('change', (e) => {
      this.settings.colorblindMode = (e.target as HTMLInputElement).checked;
      this.persistSettings();
    });
    this.modalLayer.querySelector('#set-scale')?.addEventListener('change', (e) => {
      this.settings.uiScale = parseFloat((e.target as HTMLSelectElement).value) as UiScale;
      this.persistSettings();
    });
    this.modalLayer.querySelector('#set-motion')?.addEventListener('change', (e) => {
      this.settings.reducedMotion = (e.target as HTMLInputElement).checked;
      this.persistSettings();
    });
    this.modalLayer.querySelector('#set-replay')?.addEventListener('change', (e) => {
      this.settings.autoKillReplay = (e.target as HTMLInputElement).checked;
      this.persistSettings();
    });
    this.modalLayer.querySelector('#set-mute')?.addEventListener('change', (e) => {
      this.settings.muted = (e.target as HTMLInputElement).checked;
      this.persistSettings();
    });
    this.modalLayer.querySelector('#set-vol')?.addEventListener('input', (e) => {
      this.settings.volume = parseFloat((e.target as HTMLInputElement).value);
      this.persistSettings();
    });
    const close = () => {
      this.showSettings = false;
      this.hudDirty = true;
      this.renderUI();
    };
    this.modalLayer.querySelector('#set-close')?.addEventListener('click', close);
    this.modalLayer.querySelector('#set-done')?.addEventListener('click', close);
  }

  private renderHelpModal(): void {
    this.modalLayer.innerHTML = `
      <div class="screen-backdrop">
        <div class="panel-card">
          <div class="section-header">
            <h2>Controls & Tactical Reference</h2>
            <button class="btn btn-sm" id="help-close">Close (H / Esc)</button>
          </div>
          <div class="grid-2">
            <div>
              <h3>Keyboard & Mouse</h3>
              <ul>
                <li><strong>← / →</strong>: Barrel angle (hold <strong>Shift</strong> for fine steps)</li>
                <li><strong>↑ / ↓</strong>: Firing power (hold <strong>Shift</strong> for fine steps)</li>
                <li><strong>Space</strong>: Fire weapon</li>
                <li><strong>Tab</strong> or <strong>Q / E</strong>: Switch weapon</li>
                <li><strong>A / D</strong>: Move tank (burns fuel)</li>
                <li><strong>S</strong>: Raise best owned shield (free action before firing)</li>
                <li><strong>T</strong>: Fire Tracer preview arc (free action)</li>
                <li><strong>R</strong>: Watch Last Kill-Shot Replay</li>
                <li><strong>P</strong>: Pause · <strong>Esc</strong>: Menu · <strong>H</strong>: Help · <strong>F</strong>: Fullscreen · <strong>Cmd+Q</strong>: Quit</li>
                <li><strong>Mouse</strong>: Drag directly on the 3D battlefield to aim, or click HUD controls</li>
              </ul>
            </div>
            <div>
              <h3>Gamepad (Controller API)</h3>
              <ul>
                <li><strong>Left Stick / D-Pad</strong>: Aim angle & power (hold <strong>LT / L2</strong> for fine steps)</li>
                <li><strong>Right Stick Left/Right</strong>: Move tank</li>
                <li><strong>A / RT</strong>: Fire / Confirm</li>
                <li><strong>LB / RB</strong>: Cycle weapons</li>
                <li><strong>Y</strong>: Raise Shield · <strong>X</strong>: Fire Tracer</li>
                <li><strong>R3</strong>: Kill-Shot Replay · <strong>Start</strong>: Pause · <strong>Back</strong>: Help</li>
              </ul>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-primary" id="help-ok">Back to Battle</button>
          </div>
        </div>
      </div>
    `;
    const close = () => {
      this.showHelp = false;
      this.renderUI();
    };
    this.modalLayer.querySelector('#help-close')?.addEventListener('click', close);
    this.modalLayer.querySelector('#help-ok')?.addEventListener('click', close);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    this.renderer.dispose();
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
