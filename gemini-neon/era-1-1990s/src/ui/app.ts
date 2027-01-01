import { DosSoundEngine } from '../audio/sound';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CPU_PRESETS,
  ECONOMY,
  HUD_TOP_HEIGHT,
  ITEM_ORDER,
  ITEMS,
  PLAYER_COLORS,
  PLAYFIELD_HEIGHT,
  WEAPON_ORDER,
  WEAPONS,
} from '../engine/catalog';
import { GameEngine } from '../engine/game';
import { FIXED_DT } from '../engine/physics';
import type {
  CpuRating,
  GameScreen,
  ItemId,
  MatchConfig,
  TerrainSetting,
  TurnTimerSetting,
  WallModeSetting,
  WeaponId,
} from '../engine/types';
import { DosCanvasRenderer } from '../render/canvasRenderer';
import { runHeadlessSimulation } from '../sim/headless';
import {
  loadSettings,
  quitApp,
  saveSettings,
  toggleFullscreen,
} from '../storage';
import type { SavedSettings } from '../storage';

const ASCII_BANNER = [
  '╔══════════════════════════════════════════════════════════════╗',
  '║  _____  _   _  _ _   __  _    _  _   ___  ___    ___  ___   ║',
  '║ |_   _|/ \\ | \\| | | / / | |  | |/ \\ | _ \\/ __|  / _ \\/ __|  ║',
  '║   | | / _ \\| .` | |/ /  | |/\\| / _ \\|   /\\__ \\ | (_) \\__ \\  ║',
  '║   |_|/_/ \\_\\_|\\_|_|\\_\\  |__/\\__/_/ \\_\\_|_\\|___/  \\___/|___/ ║',
  '║           T A N K   W A R S   E V O L U T I O N             ║',
  '║                ERA 1 : 1990s DOS EDITION                    ║',
  '╚══════════════════════════════════════════════════════════════╝',
].join('\n');

export class TankWarsApp {
  private readonly root: HTMLElement;
  private readonly stage: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly overlay: HTMLDivElement;
  private readonly renderer = new DosCanvasRenderer();
  private readonly sound = new DosSoundEngine();

  private settings: SavedSettings;
  private matchConfig: MatchConfig;
  private engine: GameEngine | null = null;
  private screen: GameScreen = 'title';
  private paused = false;
  private showMenu = false;
  private showHelp = false;

  private lastFrameTime = 0;
  private accumulator = 0;
  private readonly simSpeed: number;
  private dragAim: { active: boolean; x: number; y: number } | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    const params = new URLSearchParams(window.location.search);
    this.simSpeed = Math.max(1, Math.min(50, Number(params.get('speed')) || 1));
    this.settings = loadSettings();
    this.matchConfig = structuredClone(this.settings.lastMatchConfig);
    this.sound.muted = this.settings.muted;
    this.sound.volume = this.settings.volume;

    // Build DOM skeleton
    const viewport = document.createElement('div');
    viewport.className = 'dos-viewport';
    this.stage = document.createElement('div');
    this.stage.className = 'dos-stage';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'game-canvas';
    this.canvas.width = CANVAS_WIDTH;
    this.canvas.height = CANVAS_HEIGHT;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to initialize 2D canvas context');
    this.ctx = ctx;

    this.overlay = document.createElement('div');
    this.overlay.style.display = 'none';

    this.stage.appendChild(this.canvas);
    this.stage.appendChild(this.overlay);
    viewport.appendChild(this.stage);
    this.root.appendChild(viewport);

    // Check for ?sim=1 browser headless simulation mode
    if (params.get('sim') === '1') {
      const seed = params.get('seed') || '1990';
      const rounds = Math.max(1, parseInt(params.get('rounds') || '50', 10) || 50);
      this.renderBrowserSimMode(seed, rounds);
      return;
    }

    this.bindEvents();
    this.renderOverlay();
    this.lastFrameTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  private renderBrowserSimMode(seed: string, rounds: number): void {
    const res = runHeadlessSimulation(seed, rounds);
    console.log('[SIM RESULT]', res);
    this.overlay.style.display = 'flex';
    this.overlay.className = 'dos-overlay';
    const rows = res.standings
      .map(
        (s, i) =>
          `<tr><td>${i + 1}</td><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.preset)}</td><td>${s.wins}</td><td>$${s.earnings}</td><td>${s.kills}</td><td>${s.damage}</td></tr>`,
      )
      .join('');
    this.overlay.innerHTML = `
      <div class="dos-box">
        <h2 class="dos-title">HEADLESS SIMULATION COMPLETE</h2>
        <p class="dos-subtitle">SEED: ${escapeHtml(res.seed)} | ROUNDS: ${res.rounds} | TURNS: ${res.totalTurns} | AVG TURN: ${res.avgTurnTimeMs.toFixed(3)} ms | WALL: ${res.totalElapsedMs.toFixed(1)} ms</p>
        <table class="dos-table">
          <thead><tr><th>#</th><th>PLAYER</th><th>CPU PRESET</th><th>WINS</th><th>EARNINGS</th><th>KILLS</th><th>DMG</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  private persistSettings(): void {
    this.settings.muted = this.sound.muted;
    this.settings.volume = this.sound.volume;
    this.settings.lastMatchConfig = structuredClone(this.matchConfig);
    saveSettings(this.settings);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    this.canvas.addEventListener('mousedown', this.handleCanvasMouseDown);
    window.addEventListener('mousemove', this.handleCanvasMouseMove);
    window.addEventListener('mouseup', this.handleCanvasMouseUp);
  }

  private toCanvasCoords(e: MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  }

  private handleCanvasMouseDown = (e: MouseEvent): void => {
    if (this.screen !== 'playing' || !this.engine || this.paused || this.showHelp || this.showMenu) {
      return;
    }
    const pt = this.toCanvasCoords(e);

    // Check bottom HUD buttons
    for (const btn of this.renderer.hudButtons) {
      if (pt.x >= btn.x && pt.x <= btn.x + btn.w && pt.y >= btn.y && pt.y <= btn.y + btn.h) {
        this.handleHudButton(btn.id);
        return;
      }
    }

    // Drag-to-aim in playfield for human player
    if (
      pt.y >= HUD_TOP_HEIGHT &&
      pt.y <= HUD_TOP_HEIGHT + PLAYFIELD_HEIGHT &&
      this.engine.phase === 'aiming' &&
      this.engine.getCurrentPlayer().type === 'human'
    ) {
      this.dragAim = { active: true, x: pt.x, y: pt.y - HUD_TOP_HEIGHT };
      this.applyDragAim(this.dragAim.x, this.dragAim.y);
    }
  };

  private handleCanvasMouseMove = (e: MouseEvent): void => {
    if (!this.dragAim || !this.dragAim.active || !this.engine) return;
    const pt = this.toCanvasCoords(e);
    this.dragAim.x = pt.x;
    this.dragAim.y = pt.y - HUD_TOP_HEIGHT;
    this.applyDragAim(this.dragAim.x, this.dragAim.y);
  };

  private handleCanvasMouseUp = (): void => {
    if (this.dragAim) {
      this.dragAim = null;
    }
  };

  private applyDragAim(playX: number, playY: number): void {
    if (!this.engine || this.engine.phase !== 'aiming') return;
    const tank = this.engine.getCurrentTank();
    const dx = playX - tank.x;
    const dy = tank.y - 5 - playY;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg = dx >= 0 ? 0 : 180;
    tank.angle = Math.round(Math.max(0, Math.min(180, deg)) * 10) / 10;
    const dist = Math.hypot(dx, dy);
    tank.power = Math.round(Math.max(5, Math.min(100, (dist / 160) * 100)) * 10) / 10;
  }

  private handleHudButton(id: string): void {
    if (!this.engine) return;
    const isHuman =
      this.engine.phase === 'aiming' && this.engine.getCurrentPlayer().type === 'human';

    if (id === 'help') {
      this.showHelp = !this.showHelp;
      this.renderOverlay();
      return;
    }
    if (id === 'menu') {
      this.showMenu = !this.showMenu;
      this.renderOverlay();
      return;
    }
    if (id === 'toggle_legend') {
      this.settings.legendCollapsed = !this.settings.legendCollapsed;
      this.persistSettings();
      return;
    }
    if (!isHuman) return;

    if (id === 'fire') this.engine.fireCurrentTank();
    else if (id === 'shield') this.engine.raiseShieldCurrentTank();
    else if (id === 'tracer') this.engine.fireTracerCurrentTank();
    else if (id === 'weap_prev') this.engine.cycleWeapon(-1);
    else if (id === 'weap_next') this.engine.cycleWeapon(1);
    else if (id === 'move_left') this.engine.moveCurrentTank(-1);
    else if (id === 'move_right') this.engine.moveCurrentTank(1);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';

    // Global Fullscreen toggle: F (when not typing) or Cmd+Ctrl+F
    if ((e.key === 'f' || e.key === 'F') && !isTyping && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleFullscreen();
      return;
    }
    if (e.metaKey && e.ctrlKey && (e.key === 'f' || e.key === 'F')) {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    // Help toggle (H) when not typing
    if ((e.key === 'h' || e.key === 'H') && !isTyping) {
      e.preventDefault();
      this.showHelp = !this.showHelp;
      this.sound.play({ type: 'ui_click' });
      this.renderOverlay();
      return;
    }

    if (this.showHelp) {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        this.showHelp = false;
        this.renderOverlay();
      }
      return;
    }

    if (this.showMenu) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.showMenu = false;
        this.renderOverlay();
      }
      return;
    }

    if (this.screen === 'title') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.screen = 'setup';
        this.sound.play({ type: 'ui_click' });
        this.renderOverlay();
      } else if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        this.startNewMatch();
      } else if (e.key === 'm' || e.key === 'M') {
        this.sound.muted = !this.sound.muted;
        this.persistSettings();
        this.renderOverlay();
      }
      return;
    }

    if (this.screen === 'setup') {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.screen = 'title';
        this.renderOverlay();
      } else if (e.key === 'Enter' && !isTyping) {
        e.preventDefault();
        this.startNewMatch();
      }
      return;
    }

    if (this.screen === 'round_summary') {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.proceedFromRoundSummary();
      }
      return;
    }

    if (this.screen === 'shop') {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.finishShopperTurn();
      } else if (e.key === 'Enter' && this.engine && !this.engine.getCurrentShopper()) {
        e.preventDefault();
        this.engine.startNextRound();
        this.screen = 'playing';
        this.renderOverlay();
      }
      return;
    }

    if (this.screen === 'match_over') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.startNewMatch();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.screen = 'title';
        this.renderOverlay();
      }
      return;
    }

    // Playing screen controls
    if (this.screen === 'playing' && this.engine) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.showMenu = true;
        this.renderOverlay();
        return;
      }
      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        this.paused = !this.paused;
        this.sound.play({ type: 'ui_click' });
        this.renderOverlay();
        return;
      }
      if (this.paused) return;

      const isHumanTurn =
        this.engine.phase === 'aiming' && this.engine.getCurrentPlayer().type === 'human';
      if (!isHumanTurn) return;

      const step = e.shiftKey ? 0.5 : 2;
      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          this.engine.adjustAngle(step);
          break;
        case 'ArrowRight':
          e.preventDefault();
          this.engine.adjustAngle(-step);
          break;
        case 'ArrowUp':
          e.preventDefault();
          this.engine.adjustPower(step);
          break;
        case 'ArrowDown':
          e.preventDefault();
          this.engine.adjustPower(-step);
          break;
        case ' ':
          e.preventDefault();
          this.engine.fireCurrentTank();
          break;
        case 'Tab':
        case 'e':
        case 'E':
          e.preventDefault();
          this.engine.cycleWeapon(1);
          break;
        case 'q':
        case 'Q':
          e.preventDefault();
          this.engine.cycleWeapon(-1);
          break;
        case 'a':
        case 'A':
          e.preventDefault();
          this.engine.moveCurrentTank(-1);
          break;
        case 'd':
        case 'D':
          e.preventDefault();
          this.engine.moveCurrentTank(1);
          break;
        case 's':
        case 'S':
          e.preventDefault();
          this.engine.raiseShieldCurrentTank();
          break;
        case 't':
        case 'T':
          e.preventDefault();
          this.engine.fireTracerCurrentTank();
          break;
      }
    }
  };

  private startNewMatch(): void {
    this.persistSettings();
    this.engine = new GameEngine(this.matchConfig);
    this.engine.startNextRound();
    this.screen = 'playing';
    this.paused = false;
    this.showMenu = false;
    this.showHelp = false;
    this.renderOverlay();
  }

  private proceedFromRoundSummary(): void {
    if (!this.engine) return;
    if (this.engine.isMatchComplete()) {
      this.screen = 'match_over';
      this.renderOverlay();
      return;
    }
    const hasHumanShopper = this.engine.beginShop();
    if (hasHumanShopper) {
      this.screen = 'shop';
      this.renderOverlay();
    } else {
      // All-CPU match: show shop summary briefly or go straight to next round
      this.screen = 'shop';
      this.renderOverlay();
    }
  }

  private finishShopperTurn(): void {
    if (!this.engine) return;
    const moreHumans = this.engine.finishCurrentShopper();
    if (moreHumans) {
      this.renderOverlay();
    } else {
      this.engine.startNextRound();
      this.screen = 'playing';
      this.renderOverlay();
    }
  }

  private loop = (now: number): void => {
    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.screen === 'playing' && this.engine) {
      if (!this.paused && !this.showMenu && !this.showHelp) {
        this.accumulator += rawDt * this.simSpeed;
        let steps = 0;
        const maxSteps = this.simSpeed * 4;
        while (this.accumulator >= FIXED_DT && steps < maxSteps) {
          const roundEnded = this.engine.update(FIXED_DT, this.simSpeed > 1);
          this.accumulator -= FIXED_DT;
          steps++;
          const sounds = this.engine.drainSounds();
          for (const s of sounds) this.sound.play(s);
          if (roundEnded) {
            this.accumulator = 0;
            this.screen = 'round_summary';
            this.renderOverlay();
            break;
          }
        }
      }
      this.renderer.render(this.ctx, this.engine, this.settings.legendCollapsed, this.dragAim);
    }

    requestAnimationFrame(this.loop);
  };

  private renderOverlay(): void {
    if (this.showHelp) {
      this.renderHelpOverlay();
      return;
    }
    if (this.showMenu) {
      this.renderMenuOverlay();
      return;
    }
    if (this.screen === 'playing' && this.paused) {
      this.overlay.style.display = 'flex';
      this.overlay.className = 'dos-overlay modal';
      this.overlay.innerHTML = `
        <div class="dos-box narrow" style="text-align:center;">
          <h2 class="dos-title">*** PAUSED ***</h2>
          <p class="dos-muted">Press P to resume battle.</p>
          <button class="dos-btn primary" id="btn-resume">RESUME (P)</button>
        </div>
      `;
      this.overlay.querySelector('#btn-resume')?.addEventListener('click', () => {
        this.paused = false;
        this.renderOverlay();
      });
      return;
    }

    if (this.screen === 'playing') {
      this.overlay.style.display = 'none';
      return;
    }

    this.overlay.style.display = 'flex';
    this.overlay.className = 'dos-overlay';

    switch (this.screen) {
      case 'title':
        this.renderTitleScreen();
        break;
      case 'setup':
        this.renderSetupScreen();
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
    this.overlay.innerHTML = `
      <div class="dos-box" style="margin:auto; max-width: 580px;">
        <pre class="dos-banner">${ASCII_BANNER}</pre>
        <p class="dos-subtitle">TURN-BASED DESTRUCTIBLE ARTILLERY  |  2-8 PLAYERS  |  14 WEAPONS</p>
        <div style="display:flex; flex-direction:column; gap:8px; max-width:300px; margin:12px auto;">
          <button class="dos-btn primary" id="btn-setup">[ENTER] NEW MATCH SETUP</button>
          <button class="dos-btn" id="btn-quick">[Q] QUICK START (${this.matchConfig.players.length}P / ${this.matchConfig.rounds} RND)</button>
          <button class="dos-btn" id="btn-help">[H] CONTROLS &amp; WEAPONS MANUAL</button>
          <button class="dos-btn" id="btn-sound">[M] SOUND: ${this.sound.muted ? 'OFF' : 'ON'}</button>
          <button class="dos-btn" id="btn-fs">[F] TOGGLE FULLSCREEN</button>
          ${window.tankWarsStorage ? '<button class="dos-btn danger" id="btn-quit">[CMD+Q] QUIT TO MACOS</button>' : ''}
        </div>
        <p class="dos-muted" style="text-align:center; font-size:11px; margin-top:12px;">
          100% OFFLINE  |  SEED: ${escapeHtml(this.matchConfig.seed)}  |  640x480 VGA PIXEL ENGINE
        </p>
      </div>
    `;
    this.overlay.querySelector('#btn-setup')?.addEventListener('click', () => {
      this.sound.play({ type: 'ui_click' });
      this.screen = 'setup';
      this.renderOverlay();
    });
    this.overlay.querySelector('#btn-quick')?.addEventListener('click', () => {
      this.sound.play({ type: 'ui_click' });
      this.startNewMatch();
    });
    this.overlay.querySelector('#btn-help')?.addEventListener('click', () => {
      this.sound.play({ type: 'ui_click' });
      this.showHelp = true;
      this.renderOverlay();
    });
    this.overlay.querySelector('#btn-sound')?.addEventListener('click', () => {
      this.sound.muted = !this.sound.muted;
      this.persistSettings();
      this.renderOverlay();
    });
    this.overlay.querySelector('#btn-fs')?.addEventListener('click', () => toggleFullscreen());
    this.overlay.querySelector('#btn-quit')?.addEventListener('click', () => quitApp());
  }

  private renderSetupScreen(): void {
    const cfg = this.matchConfig;
    const playerRows = cfg.players
      .map((p, idx) => {
        const presetOptions = [
          ...CPU_PRESETS.map(
            (pr) =>
              `<option value="${pr.presetName}" ${p.cpu.presetName === pr.presetName ? 'selected' : ''}>${pr.presetName} (${pr.intelligence}/${pr.skill}/${pr.aggression})</option>`,
          ),
          `<option value="Custom" ${p.cpu.presetName === 'Custom' ? 'selected' : ''}>Custom</option>`,
        ].join('');

        const makeRating = (field: 'intelligence' | 'skill' | 'aggression', val: CpuRating) =>
          `<select class="dos-select p-cpu-stat" data-idx="${idx}" data-field="${field}" ${p.type === 'human' ? 'disabled' : ''}>
            ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === val ? 'selected' : ''}>${n}</option>`).join('')}
          </select>`;

        return `
          <tr>
            <td>${idx + 1}</td>
            <td><input class="dos-input p-name" data-idx="${idx}" value="${escapeHtml(p.name)}" maxlength="12" style="width:92px" /></td>
            <td><span class="dos-swatch p-color" data-idx="${idx}" style="background:${p.color}" title="Click to change color"></span></td>
            <td>
              <button class="dos-btn p-type" data-idx="${idx}" style="padding:2px 6px;">${p.type.toUpperCase()}</button>
            </td>
            <td>
              <select class="dos-select p-preset" data-idx="${idx}" ${p.type === 'human' ? 'disabled' : ''}>${presetOptions}</select>
            </td>
            <td>
              I:${makeRating('intelligence', p.cpu.intelligence)}
              S:${makeRating('skill', p.cpu.skill)}
              A:${makeRating('aggression', p.cpu.aggression)}
            </td>
          </tr>
        `;
      })
      .join('');

    this.overlay.innerHTML = `
      <div class="dos-box" style="display:flex; flex-direction:column; height:100%;">
        <h2 class="dos-title">MATCH SETUP — TANK WARS EVOLUTION (1990s)</h2>
        <div class="dos-row">
          <label>ROUNDS:
            <input id="cfg-rounds" class="dos-input" type="number" min="1" max="20" value="${cfg.rounds}" style="width:48px" />
          </label>
          <label>TERRAIN:
            <select id="cfg-terrain" class="dos-select">
              ${(['random', 'rolling_hills', 'mountains', 'canyons', 'islands'] as TerrainSetting[])
                .map((t) => `<option value="${t}" ${cfg.terrain === t ? 'selected' : ''}>${t.replace('_', ' ').toUpperCase()}</option>`)
                .join('')}
            </select>
          </label>
          <label>WALLS:
            <select id="cfg-walls" class="dos-select">
              ${(['random', 'open', 'wrap', 'bounce', 'concrete'] as WallModeSetting[])
                .map((w) => `<option value="${w}" ${cfg.walls === w ? 'selected' : ''}>${w.toUpperCase()}</option>`)
                .join('')}
            </select>
          </label>
          <label>TIMER:
            <select id="cfg-timer" class="dos-select">
              ${([0, 15, 30, 60] as TurnTimerSetting[])
                .map((s) => `<option value="${s}" ${cfg.turnTimer === s ? 'selected' : ''}>${s === 0 ? 'OFF' : `${s}s`}</option>`)
                .join('')}
            </select>
          </label>
          <label>SEED:
            <input id="cfg-seed" class="dos-input" value="${escapeHtml(cfg.seed)}" maxlength="16" style="width:78px" />
            <button class="dos-btn" id="btn-rnd-seed" style="padding:2px 6px;">RND</button>
          </label>
        </div>

        <div class="dos-row">
          <span class="dos-cyan">PLAYERS (${cfg.players.length}/8):</span>
          <button class="dos-btn" id="btn-add-p" ${cfg.players.length >= 8 ? 'disabled' : ''}>+ ADD PLAYER</button>
          <button class="dos-btn" id="btn-rem-p" ${cfg.players.length <= 2 ? 'disabled' : ''}>- REMOVE</button>
        </div>

        <div style="overflow-y:auto; flex:1;">
          <table class="dos-table">
            <thead>
              <tr><th>#</th><th>NAME</th><th>CLR</th><th>TYPE</th><th>CPU PRESET</th><th>INT / SKL / AGG</th></tr>
            </thead>
            <tbody>${playerRows}</tbody>
          </table>
        </div>

        <div class="dos-footer-bar">
          <button class="dos-btn" id="btn-back">[ESC] BACK</button>
          <span class="dos-muted">Same seed = identical terrain, wind &amp; CPU decisions</span>
          <button class="dos-btn primary" id="btn-start">[ENTER] START MATCH</button>
        </div>
      </div>
    `;

    this.overlay.querySelector('#cfg-rounds')?.addEventListener('change', (e) => {
      const val = parseInt((e.target as HTMLInputElement).value, 10) || 10;
      cfg.rounds = Math.max(1, Math.min(20, val));
      this.persistSettings();
    });
    this.overlay.querySelector('#cfg-terrain')?.addEventListener('change', (e) => {
      cfg.terrain = (e.target as HTMLSelectElement).value as TerrainSetting;
      this.persistSettings();
    });
    this.overlay.querySelector('#cfg-walls')?.addEventListener('change', (e) => {
      cfg.walls = (e.target as HTMLSelectElement).value as WallModeSetting;
      this.persistSettings();
    });
    this.overlay.querySelector('#cfg-timer')?.addEventListener('change', (e) => {
      cfg.turnTimer = parseInt((e.target as HTMLSelectElement).value, 10) as TurnTimerSetting;
      this.persistSettings();
    });
    this.overlay.querySelector('#cfg-seed')?.addEventListener('input', (e) => {
      cfg.seed = (e.target as HTMLInputElement).value;
      this.persistSettings();
    });
    this.overlay.querySelector('#btn-rnd-seed')?.addEventListener('click', () => {
      cfg.seed = String(Math.floor(1000 + Math.random() * 90000));
      this.persistSettings();
      this.renderOverlay();
    });

    this.overlay.querySelector('#btn-add-p')?.addEventListener('click', () => {
      if (cfg.players.length >= 8) return;
      const idx = cfg.players.length;
      cfg.players.push({
        id: idx,
        name: `Tank-${idx + 1}`,
        color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
        type: 'cpu',
        cpu: { ...CPU_PRESETS[idx % CPU_PRESETS.length] },
      });
      this.persistSettings();
      this.renderOverlay();
    });
    this.overlay.querySelector('#btn-rem-p')?.addEventListener('click', () => {
      if (cfg.players.length <= 2) return;
      cfg.players.pop();
      this.persistSettings();
      this.renderOverlay();
    });

    this.overlay.querySelectorAll('.p-name').forEach((el) => {
      el.addEventListener('input', (e) => {
        const inp = e.target as HTMLInputElement;
        const idx = Number(inp.dataset.idx);
        cfg.players[idx].name = inp.value;
        this.persistSettings();
      });
    });
    this.overlay.querySelectorAll('.p-color').forEach((el) => {
      el.addEventListener('click', (e) => {
        const idx = Number((e.target as HTMLElement).dataset.idx);
        const cur = PLAYER_COLORS.indexOf(cfg.players[idx].color as (typeof PLAYER_COLORS)[number]);
        cfg.players[idx].color = PLAYER_COLORS[(cur + 1) % PLAYER_COLORS.length];
        this.persistSettings();
        this.renderOverlay();
      });
    });
    this.overlay.querySelectorAll('.p-type').forEach((el) => {
      el.addEventListener('click', (e) => {
        const idx = Number((e.target as HTMLElement).dataset.idx);
        cfg.players[idx].type = cfg.players[idx].type === 'human' ? 'cpu' : 'human';
        this.persistSettings();
        this.renderOverlay();
      });
    });
    this.overlay.querySelectorAll('.p-preset').forEach((el) => {
      el.addEventListener('change', (e) => {
        const sel = e.target as HTMLSelectElement;
        const idx = Number(sel.dataset.idx);
        const found = CPU_PRESETS.find((pr) => pr.presetName === sel.value);
        if (found) {
          cfg.players[idx].cpu = { ...found };
        } else {
          cfg.players[idx].cpu.presetName = 'Custom';
        }
        this.persistSettings();
        this.renderOverlay();
      });
    });
    this.overlay.querySelectorAll('.p-cpu-stat').forEach((el) => {
      el.addEventListener('change', (e) => {
        const sel = e.target as HTMLSelectElement;
        const idx = Number(sel.dataset.idx);
        const field = sel.dataset.field as 'intelligence' | 'skill' | 'aggression';
        cfg.players[idx].cpu[field] = Number(sel.value) as CpuRating;
        const matched = CPU_PRESETS.find(
          (pr) =>
            pr.intelligence === cfg.players[idx].cpu.intelligence &&
            pr.skill === cfg.players[idx].cpu.skill &&
            pr.aggression === cfg.players[idx].cpu.aggression,
        );
        cfg.players[idx].cpu.presetName = matched ? matched.presetName : 'Custom';
        this.persistSettings();
        this.renderOverlay();
      });
    });

    this.overlay.querySelector('#btn-back')?.addEventListener('click', () => {
      this.screen = 'title';
      this.renderOverlay();
    });
    this.overlay.querySelector('#btn-start')?.addEventListener('click', () => {
      this.startNewMatch();
    });
  }

  private renderRoundSummaryScreen(): void {
    if (!this.engine) return;
    const winner =
      this.engine.roundWinnerId !== null ? this.engine.players[this.engine.roundWinnerId] : null;
    const rows = this.engine.roundSummary
      .map(
        (r) => `
      <tr>
        <td><span class="dos-swatch" style="background:${r.color}"></span> ${escapeHtml(r.name)}</td>
        <td>${r.survived ? '<span class="dos-green">WINNER</span>' : '<span class="dos-muted">KO</span>'}</td>
        <td>${r.kills}</td>
        <td>${r.damage}</td>
        <td>${r.earned >= 0 ? `+$${r.earned}` : `-$${Math.abs(r.earned)}`}</td>
        <td>+$${r.interest}</td>
        <td class="dos-accent">$${r.newBalance}</td>
      </tr>
    `,
      )
      .join('');

    const isLast = this.engine.isMatchComplete();
    this.overlay.innerHTML = `
      <div class="dos-box" style="display:flex; flex-direction:column; height:100%;">
        <h2 class="dos-title">ROUND ${this.engine.roundNumber} OF ${this.engine.config.rounds} COMPLETE</h2>
        <p class="dos-subtitle">${winner ? `VICTORY: ${escapeHtml(winner.name)} (+$${ECONOMY.roundWinBonus} BONUS)` : 'ROUND ENDED IN A DRAW'}</p>
        <div style="overflow-y:auto; flex:1;">
          <table class="dos-table">
            <thead>
              <tr><th>PLAYER</th><th>STATUS</th><th>KILLS</th><th>DMG</th><th>EARNED</th><th>INT (10%)</th><th>CASH</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="dos-footer-bar">
          <span class="dos-muted">Shop order: Round winner buys first.</span>
          <button class="dos-btn primary" id="btn-next-phase">
            ${isLast ? '[ENTER] FINAL SCOREBOARD' : '[ENTER] OPEN ARMORY SHOP'}
          </button>
        </div>
      </div>
    `;
    this.overlay.querySelector('#btn-next-phase')?.addEventListener('click', () => {
      this.sound.play({ type: 'ui_click' });
      this.proceedFromRoundSummary();
    });
  }

  private renderShopScreen(): void {
    if (!this.engine) return;
    const shopper = this.engine.getCurrentShopper();

    if (!shopper) {
      // All shoppers (e.g. all-CPU match) finished shopping
      const logHtml = this.engine.shopLogs
        .map((l) => `<div><span class="dos-cyan">${escapeHtml(l.playerName)}:</span> ${escapeHtml(l.text)}</div>`)
        .join('');
      this.overlay.innerHTML = `
        <div class="dos-box" style="display:flex; flex-direction:column; height:100%;">
          <h2 class="dos-title">ARMORY SHOP — CPU PURCHASES COMPLETE</h2>
          <div class="dos-log" style="flex:1; max-height:none;">${logHtml || 'No purchases.'}</div>
          <div class="dos-footer-bar">
            <span class="dos-muted">Ready for Round ${this.engine.roundNumber + 1}.</span>
            <button class="dos-btn primary" id="btn-next-round">[ENTER] START ROUND ${this.engine.roundNumber + 1}</button>
          </div>
        </div>
      `;
      this.overlay.querySelector('#btn-next-round')?.addEventListener('click', () => {
        this.engine!.startNextRound();
        this.screen = 'playing';
        this.renderOverlay();
      });
      return;
    }

    const weaponRows = WEAPON_ORDER.filter((w) => WEAPONS[w].cost > 0)
      .map((w) => {
        const def = WEAPONS[w];
        const canBuy = shopper.money >= def.cost;
        return `
          <tr>
            <td title="${escapeHtml(def.description)}">${escapeHtml(def.name)}</td>
            <td>x${def.packSize}</td>
            <td class="dos-accent">$${def.cost}</td>
            <td>${shopper.weapons[w]}</td>
            <td><button class="dos-btn buy-w" data-id="${w}" ${canBuy ? '' : 'disabled'} style="padding:1px 6px;">BUY</button></td>
          </tr>
        `;
      })
      .join('');

    const itemRows = ITEM_ORDER.map((id) => {
      const def = ITEMS[id];
      const canBuy = shopper.money >= def.cost;
      return `
        <tr>
          <td title="${escapeHtml(def.description)}">${escapeHtml(def.name)}</td>
          <td>x${def.packSize}</td>
          <td class="dos-accent">$${def.cost}</td>
          <td>${shopper.items[id]}</td>
          <td><button class="dos-btn buy-i" data-id="${id}" ${canBuy ? '' : 'disabled'} style="padding:1px 6px;">BUY</button></td>
        </tr>
      `;
    }).join('');

    const recentLogs = this.engine.shopLogs
      .slice(-6)
      .map((l) => `<div><span class="dos-cyan">${escapeHtml(l.playerName)}:</span> ${escapeHtml(l.text)}</div>`)
      .join('');

    this.overlay.innerHTML = `
      <div class="dos-box" style="display:flex; flex-direction:column; height:100%;">
        <div class="dos-row" style="justify-content:space-between; margin-bottom:4px;">
          <span class="dos-title" style="margin:0;">ARMORY SHOP — <span style="color:${shopper.color}">${escapeHtml(shopper.name)}</span></span>
          <span class="dos-accent" style="font-size:15px; font-weight:bold;">CASH: $${shopper.money}</span>
        </div>

        <div class="dos-grid-2" style="flex:1; overflow-y:auto;">
          <div>
            <div class="dos-cyan" style="font-weight:bold; margin-bottom:2px;">WEAPONS (Hover for details)</div>
            <table class="dos-table">
              <thead><tr><th>WEAPON</th><th>PK</th><th>COST</th><th>OWN</th><th></th></tr></thead>
              <tbody>${weaponRows}</tbody>
            </table>
          </div>
          <div>
            <div class="dos-cyan" style="font-weight:bold; margin-bottom:2px;">DEFENSE &amp; UTILITY</div>
            <table class="dos-table">
              <thead><tr><th>ITEM</th><th>PK</th><th>COST</th><th>OWN</th><th></th></tr></thead>
              <tbody>${itemRows}</tbody>
            </table>
            <div class="dos-log">${recentLogs || '<span class="dos-muted">Select weapons or defense items to buy.</span>'}</div>
          </div>
        </div>

        <div class="dos-footer-bar">
          <span class="dos-muted">Items carry over until used.</span>
          <button class="dos-btn primary" id="btn-shop-done">[ESC] DONE SHOPPING</button>
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.buy-w').forEach((el) => {
      el.addEventListener('click', (e) => {
        const w = (e.target as HTMLElement).dataset.id as WeaponId;
        if (this.engine?.buyWeapon(shopper.id, w)) {
          this.sound.play({ type: 'ui_click' });
          this.renderOverlay();
        }
      });
    });
    this.overlay.querySelectorAll('.buy-i').forEach((el) => {
      el.addEventListener('click', (e) => {
        const id = (e.target as HTMLElement).dataset.id as ItemId;
        if (this.engine?.buyItem(shopper.id, id)) {
          this.sound.play({ type: 'ui_click' });
          this.renderOverlay();
        }
      });
    });
    this.overlay.querySelector('#btn-shop-done')?.addEventListener('click', () => {
      this.sound.play({ type: 'ui_click' });
      this.finishShopperTurn();
    });
  }

  private renderMatchOverScreen(): void {
    if (!this.engine) return;
    const standings = this.engine.getMatchStandings();
    const champ = standings[0];
    const rows = standings
      .map(
        (p, idx) => `
      <tr class="${idx === 0 ? 'selected-row' : ''}">
        <td>${idx + 1}</td>
        <td><span class="dos-swatch" style="background:${p.color}"></span> ${escapeHtml(p.name)}</td>
        <td>${p.type === 'cpu' ? `CPU ${p.cpu.presetName}` : 'HUMAN'}</td>
        <td class="dos-green">${p.roundWins}</td>
        <td class="dos-accent">$${p.totalEarnings}</td>
        <td>${p.totalKills}</td>
        <td>${p.totalDamage}</td>
      </tr>
    `,
      )
      .join('');

    this.overlay.innerHTML = `
      <div class="dos-box" style="display:flex; flex-direction:column; height:100%;">
        <h2 class="dos-title">*** MATCH COMPLETE — FINAL SCOREBOARD ***</h2>
        <p class="dos-subtitle">CHAMPION: <span style="color:${champ.color}">${escapeHtml(champ.name)}</span> (${champ.roundWins} WINS | $${champ.totalEarnings} TOTAL EARNINGS)</p>
        <div style="overflow-y:auto; flex:1;">
          <table class="dos-table">
            <thead><tr><th>#</th><th>PLAYER</th><th>TYPE</th><th>WINS</th><th>EARNINGS</th><th>KILLS</th><th>DAMAGE</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="dos-footer-bar">
          <button class="dos-btn" id="btn-to-title">[ESC] TITLE</button>
          <button class="dos-btn" id="btn-to-setup">NEW SETUP</button>
          <button class="dos-btn primary" id="btn-rematch">[ENTER] REMATCH</button>
        </div>
      </div>
    `;
    this.overlay.querySelector('#btn-to-title')?.addEventListener('click', () => {
      this.screen = 'title';
      this.renderOverlay();
    });
    this.overlay.querySelector('#btn-to-setup')?.addEventListener('click', () => {
      this.screen = 'setup';
      this.renderOverlay();
    });
    this.overlay.querySelector('#btn-rematch')?.addEventListener('click', () => {
      this.startNewMatch();
    });
  }

  private renderMenuOverlay(): void {
    this.overlay.style.display = 'flex';
    this.overlay.className = 'dos-overlay modal';
    this.overlay.innerHTML = `
      <div class="dos-box narrow" style="text-align:center;">
        <h2 class="dos-title">SYSTEM MENU</h2>
        <div style="display:flex; flex-direction:column; gap:8px; max-width:260px; margin:10px auto;">
          <button class="dos-btn primary" id="m-resume">[ESC] RESUME BATTLE</button>
          <button class="dos-btn" id="m-sound">SOUND: ${this.sound.muted ? 'OFF' : 'ON'}</button>
          <button class="dos-btn" id="m-fs">TOGGLE FULLSCREEN (F)</button>
          <button class="dos-btn" id="m-help">HELP &amp; MANUAL (H)</button>
          <button class="dos-btn" id="m-restart">RESTART MATCH</button>
          <button class="dos-btn" id="m-setup">MATCH SETUP</button>
          <button class="dos-btn danger" id="m-title">EXIT TO TITLE</button>
        </div>
      </div>
    `;
    this.overlay.querySelector('#m-resume')?.addEventListener('click', () => {
      this.showMenu = false;
      this.renderOverlay();
    });
    this.overlay.querySelector('#m-sound')?.addEventListener('click', () => {
      this.sound.muted = !this.sound.muted;
      this.persistSettings();
      this.renderOverlay();
    });
    this.overlay.querySelector('#m-fs')?.addEventListener('click', () => toggleFullscreen());
    this.overlay.querySelector('#m-help')?.addEventListener('click', () => {
      this.showMenu = false;
      this.showHelp = true;
      this.renderOverlay();
    });
    this.overlay.querySelector('#m-restart')?.addEventListener('click', () => this.startNewMatch());
    this.overlay.querySelector('#m-setup')?.addEventListener('click', () => {
      this.showMenu = false;
      this.screen = 'setup';
      this.renderOverlay();
    });
    this.overlay.querySelector('#m-title')?.addEventListener('click', () => {
      this.showMenu = false;
      this.screen = 'title';
      this.renderOverlay();
    });
  }

  private renderHelpOverlay(): void {
    this.overlay.style.display = 'flex';
    this.overlay.className = 'dos-overlay';
    const wList = WEAPON_ORDER.map(
      (w) => `<tr><td>${escapeHtml(WEAPONS[w].name)}</td><td>$${WEAPONS[w].cost}</td><td>${escapeHtml(WEAPONS[w].description)}</td></tr>`,
    ).join('');
    const iList = ITEM_ORDER.map(
      (id) => `<tr><td>${escapeHtml(ITEMS[id].name)}</td><td>$${ITEMS[id].cost}</td><td>${escapeHtml(ITEMS[id].description)}</td></tr>`,
    ).join('');

    this.overlay.innerHTML = `
      <div class="dos-box" style="display:flex; flex-direction:column; height:100%;">
        <h2 class="dos-title">FIELD MANUAL — CONTROLS, WEAPONS &amp; ITEMS</h2>
        <div style="overflow-y:auto; flex:1; font-size:11px;">
          <div class="dos-cyan" style="font-weight:bold;">CONTROLS (Keyboard-first; Mouse optional)</div>
          <p style="margin:4px 0 8px 0;">
            <b>Left / Right:</b> Barrel Angle (Hold Shift for fine 0.5° steps) |
            <b>Up / Down:</b> Power (Hold Shift for fine 0.5 steps) |
            <b>Space:</b> Fire |
            <b>Tab / Q / E:</b> Switch Weapon |
            <b>A / D:</b> Move Tank (uses Fuel) |
            <b>S:</b> Raise Best Shield (free action before firing) |
            <b>T:</b> Fire Tracer Preview (free action) |
            <b>P:</b> Pause |
            <b>H:</b> Help |
            <b>F / Cmd+Ctrl+F:</b> Fullscreen |
            <b>Esc:</b> Menu |
            <b>Mouse:</b> Click HUD buttons or drag on playfield to aim.
          </p>
          <div class="dos-cyan" style="font-weight:bold;">WEAPONS (14)</div>
          <table class="dos-table"><tbody>${wList}</tbody></table>
          <div class="dos-cyan" style="font-weight:bold;">DEFENSE &amp; UTILITY (9)</div>
          <table class="dos-table"><tbody>${iList}</tbody></table>
        </div>
        <div class="dos-footer-bar">
          <span class="dos-muted">Shield rule: Raising a shield (S) is a free action and does not end your turn.</span>
          <button class="dos-btn primary" id="btn-close-help">[H / ESC] CLOSE HELP</button>
        </div>
      </div>
    `;
    this.overlay.querySelector('#btn-close-help')?.addEventListener('click', () => {
      this.showHelp = false;
      this.renderOverlay();
    });
  }
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
