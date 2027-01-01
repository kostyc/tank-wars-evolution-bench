import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  HUD_BOTTOM_HEIGHT,
  HUD_TOP_HEIGHT,
  MAX_WIND,
  PLAYFIELD_HEIGHT,
  PLAYFIELD_WIDTH,
  SHIELD_RADIUS,
  WEAPONS,
} from '../engine/catalog';
import { GameEngine } from '../engine/game';
import { getBarrelMuzzle } from '../engine/physics';
import {
  CELL_ADDED_DIRT,
  CELL_DIRT_DARK,
  CELL_DIRT_LIGHT,
  CELL_DIRT_MID,
  CELL_EMPTY,
  CELL_ROCK,
  CELL_SURFACE,
  Terrain,
} from '../engine/terrain';
import type { TankState } from '../engine/types';
import { drawBitmapText } from './bitmapFont';
import { DOS_UI, TERRAIN_PALETTES } from './palette';

export interface HudButtonRect {
  id: 'fire' | 'shield' | 'tracer' | 'weap_prev' | 'weap_next' | 'move_left' | 'move_right' | 'help' | 'menu' | 'toggle_legend';
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export class DosCanvasRenderer {
  private readonly terrainCanvas: HTMLCanvasElement;
  private readonly terrainCtx: CanvasRenderingContext2D;
  private readonly terrainImg: ImageData;
  private frameCount = 0;

  readonly hudButtons: HudButtonRect[] = [
    { id: 'fire', x: 6, y: 437, w: 62, h: 16, label: 'FIRE' },
    { id: 'shield', x: 72, y: 437, w: 62, h: 16, label: 'SHIELD' },
    { id: 'tracer', x: 138, y: 437, w: 62, h: 16, label: 'TRACER' },
    { id: 'weap_prev', x: 204, y: 437, w: 32, h: 16, label: '<W' },
    { id: 'weap_next', x: 238, y: 437, w: 32, h: 16, label: 'W>' },
    { id: 'move_left', x: 274, y: 437, w: 38, h: 16, label: '<MV' },
    { id: 'move_right', x: 314, y: 437, w: 38, h: 16, label: 'MV>' },
    { id: 'help', x: 360, y: 437, w: 68, h: 16, label: 'H:HELP' },
    { id: 'menu', x: 432, y: 437, w: 78, h: 16, label: 'ESC:MENU' },
    { id: 'toggle_legend', x: 516, y: 437, w: 118, h: 16, label: 'KEYS: HIDE' },
  ];

  constructor() {
    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = PLAYFIELD_WIDTH;
    this.terrainCanvas.height = PLAYFIELD_HEIGHT;
    const tctx = this.terrainCanvas.getContext('2d');
    if (!tctx) throw new Error('Failed to create offscreen terrain 2D context');
    this.terrainCtx = tctx;
    this.terrainImg = this.terrainCtx.createImageData(PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT);
  }

  private rebuildTerrainBitmap(terrain: Terrain): void {
    const pal = TERRAIN_PALETTES[terrain.type];
    const data = this.terrainImg.data;
    const cells = terrain.cells;
    const len = cells.length;

    for (let i = 0; i < len; i++) {
      const c = cells[i];
      const off = i * 4;
      if (c === CELL_EMPTY) {
        data[off + 3] = 0;
        continue;
      }
      let rgb = pal.dirtMid;
      if (c === CELL_SURFACE) rgb = pal.surface;
      else if (c === CELL_DIRT_LIGHT) rgb = pal.dirtLight;
      else if (c === CELL_DIRT_MID) rgb = pal.dirtMid;
      else if (c === CELL_DIRT_DARK) rgb = pal.dirtDark;
      else if (c === CELL_ROCK) rgb = pal.rock;
      else if (c === CELL_ADDED_DIRT) rgb = pal.addedDirt;

      data[off] = rgb.r;
      data[off + 1] = rgb.g;
      data[off + 2] = rgb.b;
      data[off + 3] = 255;
    }

    this.terrainCtx.putImageData(this.terrainImg, 0, 0);
    terrain.dirty = false;
  }

  render(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    legendCollapsed: boolean,
    dragAim: { active: boolean; x: number; y: number } | null,
  ): void {
    this.frameCount++;
    ctx.imageSmoothingEnabled = false;

    const sim = engine.ctx;
    if (!sim) return;

    if (sim.terrain.dirty) {
      this.rebuildTerrainBitmap(sim.terrain);
    }

    // Apply screen shake only to playfield
    let shakeX = 0;
    let shakeY = 0;
    if (sim.screenShake > 0.2) {
      shakeX = Math.round(Math.sin(this.frameCount * 2.1) * sim.screenShake * 0.5);
      shakeY = Math.round(Math.cos(this.frameCount * 2.7) * sim.screenShake * 0.5);
    }

    // 1. Playfield
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HUD_TOP_HEIGHT, PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT);
    ctx.clip();
    ctx.translate(shakeX, HUD_TOP_HEIGHT + shakeY);

    this.drawSky(ctx, sim.terrain);
    if (sim.terrain.hasWater) {
      this.drawWater(ctx, sim.terrain);
    }
    ctx.drawImage(this.terrainCanvas, 0, 0);

    // Wall mode visual borders on left/right edges
    if (sim.wallMode === 'concrete') {
      ctx.fillStyle = '#AAAAAA';
      ctx.fillRect(0, 0, 3, PLAYFIELD_HEIGHT);
      ctx.fillRect(PLAYFIELD_WIDTH - 3, 0, 3, PLAYFIELD_HEIGHT);
    } else if (sim.wallMode === 'bounce') {
      ctx.fillStyle = '#55FFFF';
      for (let y = 0; y < PLAYFIELD_HEIGHT; y += 8) {
        ctx.fillRect(0, y, 2, 4);
        ctx.fillRect(PLAYFIELD_WIDTH - 2, y, 2, 4);
      }
    } else if (sim.wallMode === 'wrap') {
      ctx.fillStyle = '#FF55FF';
      for (let y = 0; y < PLAYFIELD_HEIGHT; y += 12) {
        ctx.fillRect(0, y, 2, 5);
        ctx.fillRect(PLAYFIELD_WIDTH - 2, y, 2, 5);
      }
    }

    // Tracer preview arcs
    for (const tr of sim.tracerArcs) {
      ctx.fillStyle = '#FFFF55';
      for (let i = 0; i < tr.points.length; i += 2) {
        const pt = tr.points[i];
        ctx.fillRect(Math.floor(pt.x), Math.floor(pt.y), 2, 2);
      }
    }

    // Tanks
    const currentTank = engine.getCurrentTank();
    for (const tank of sim.tanks) {
      if (!tank.alive) continue;
      const player = engine.players[tank.playerId];
      const isActive =
        engine.phase === 'aiming' && tank.playerId === currentTank.playerId;
      this.drawTank(ctx, tank, player.color, player.name, isActive);
    }

    // Mouse drag-to-aim sightline
    if (dragAim && dragAim.active && engine.phase === 'aiming') {
      const muzzle = getBarrelMuzzle(currentTank);
      ctx.strokeStyle = '#FFFF55';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.floor(muzzle.x), Math.floor(muzzle.y));
      ctx.lineTo(Math.floor(dragAim.x), Math.floor(dragAim.y));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Railgun beams
    for (const beam of sim.beams) {
      ctx.strokeStyle = beam.age < 0.12 ? '#FFFFFF' : beam.color;
      ctx.lineWidth = beam.age < 0.12 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(Math.floor(beam.x1), Math.floor(beam.y1));
      ctx.lineTo(Math.floor(beam.x2), Math.floor(beam.y2));
      ctx.stroke();
    }

    // Napalm particles
    for (const n of sim.napalm) {
      ctx.fillStyle = (this.frameCount + n.id) % 2 === 0 ? '#FFFF55' : '#FF5500';
      ctx.fillRect(Math.floor(n.x) - 1, Math.floor(n.y) - 1, 3, 3);
    }

    // Projectiles & pixel trails
    for (const p of sim.projectiles) {
      const wDef = WEAPONS[p.weaponId];
      ctx.fillStyle = '#AAAAAA';
      for (let i = 0; i < p.trail.length; i += 2) {
        const pt = p.trail[i];
        ctx.fillRect(Math.floor(pt.x), Math.floor(pt.y), 1, 1);
      }
      ctx.fillStyle = wDef.color;
      ctx.fillRect(Math.floor(p.x) - 2, Math.floor(p.y) - 2, 4, 4);
    }

    // Explosions
    for (const e of sim.explosions) {
      const t = e.age / e.duration;
      const r = Math.max(2, Math.floor(e.maxRadius * Math.sin(t * Math.PI * 0.85)));
      if (e.isDirt) {
        this.drawPixelCircle(ctx, e.x, e.y, r, '#CC9955');
      } else {
        this.drawPixelCircle(ctx, e.x, e.y, r, e.color);
        if (r > 6) {
          this.drawPixelCircle(ctx, e.x, e.y, Math.floor(r * 0.65), '#FFFF55');
        }
        if (r > 12) {
          this.drawPixelCircle(ctx, e.x, e.y, Math.floor(r * 0.35), '#FFFFFF');
        }
      }
    }

    // Floating bitmap texts
    for (const ft of sim.floatingTexts) {
      drawBitmapText(ctx, ft.text, ft.x, ft.y, '#000000', 1, 'center');
      drawBitmapText(ctx, ft.text, ft.x - 1, ft.y - 1, ft.color, 1, 'center');
    }

    // Nuke screen flash
    if (sim.screenFlash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, sim.screenFlash * 1.4)})`;
      ctx.fillRect(0, 0, PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT);
    }

    ctx.restore();

    // 2. Top DOS HUD Bar
    this.drawTopHud(ctx, engine);

    // 3. Bottom DOS Control & Collapsible Legend Bar
    this.drawBottomHud(ctx, engine, legendCollapsed);
  }

  private drawSky(ctx: CanvasRenderingContext2D, terrain: Terrain): void {
    const bands = TERRAIN_PALETTES[terrain.type].skyBands;
    const bandH = Math.ceil(PLAYFIELD_HEIGHT / bands.length);
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bandH, PLAYFIELD_WIDTH, bandH + 1);
      // Classic 1990s Bayer-style horizontal dither seam between sky bands
      if (i > 0) {
        ctx.fillStyle = bands[i - 1];
        for (let x = 0; x < PLAYFIELD_WIDTH; x += 4) {
          ctx.fillRect(x, i * bandH, 2, 2);
          ctx.fillRect(x + 2, i * bandH + 2, 2, 2);
        }
      }
    }
    // Crisp deterministic pixel stars in top band for night/mountain feel
    if (terrain.type === 'mountains' || terrain.type === 'rolling_hills') {
      ctx.fillStyle = '#AAAAFF';
      for (let i = 0; i < 24; i++) {
        const sx = (i * 97 + 23) % PLAYFIELD_WIDTH;
        const sy = (i * 43 + 7) % 85;
        ctx.fillRect(sx, sy, 1, 1);
      }
    }
  }

  private drawWater(ctx: CanvasRenderingContext2D, terrain: Terrain): void {
    const wy = terrain.waterLevel;
    ctx.fillStyle = DOS_UI.waterBody;
    ctx.fillRect(0, wy, PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT - wy);
    ctx.fillStyle = DOS_UI.waterDeep;
    ctx.fillRect(0, wy + 8, PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT - wy - 8);
    // Animated pixel wave crests
    ctx.fillStyle = DOS_UI.waterTop;
    const offset = Math.floor(this.frameCount / 10) % 16;
    for (let x = -offset; x < PLAYFIELD_WIDTH; x += 16) {
      ctx.fillRect(x, wy, 8, 2);
    }
  }

  private drawTank(
    ctx: CanvasRenderingContext2D,
    tank: TankState,
    color: string,
    name: string,
    isActive: boolean,
  ): void {
    const tx = Math.floor(tank.x);
    const ty = Math.floor(tank.y);

    // Parachute canopy if deployed
    if (tank.falling && tank.parachuteDeployed) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(tx - 8, ty - 22, 16, 4);
      ctx.fillRect(tx - 6, ty - 24, 12, 2);
      ctx.strokeStyle = '#AAAAAA';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx - 7, ty - 18);
      ctx.lineTo(tx - 3, ty - 8);
      ctx.moveTo(tx + 7, ty - 18);
      ctx.lineTo(tx + 3, ty - 8);
      ctx.stroke();
    }

    // Pixel barrel
    const muzzle = getBarrelMuzzle(tank);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 5);
    ctx.lineTo(Math.floor(muzzle.x), Math.floor(muzzle.y));
    ctx.stroke();

    // Treads
    ctx.fillStyle = '#222222';
    ctx.fillRect(tx - 8, ty - 3, 16, 3);
    ctx.fillStyle = '#888888';
    for (let x = tx - 7; x <= tx + 6; x += 3) {
      ctx.fillRect(x, ty - 2, 1, 1);
    }

    // Hull & turret dome
    ctx.fillStyle = color;
    ctx.fillRect(tx - 7, ty - 6, 14, 3);
    ctx.fillRect(tx - 4, ty - 9, 8, 3);
    // Highlight pixel
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(tx - 3, ty - 8, 2, 1);

    // Shield bubble
    if (tank.shield) {
      const shieldColor =
        tank.shield.type === 'shield_deflector'
          ? '#FF55FF'
          : tank.shield.type === 'shield_heavy'
            ? '#FFFF55'
            : tank.shield.type === 'shield_medium'
              ? '#55FF55'
              : '#55FFFF';
      ctx.strokeStyle = shieldColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(tx, ty - 5, SHIELD_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Mini HP bar below treads or above turret
    const hpW = 16;
    const filled = Math.max(1, Math.round((tank.hp / tank.maxHp) * hpW));
    ctx.fillStyle = '#000000';
    ctx.fillRect(tx - 8, ty + 2, hpW, 3);
    ctx.fillStyle = tank.hp > 50 ? '#55FF55' : tank.hp > 25 ? '#FFFF55' : '#FF5555';
    ctx.fillRect(tx - 8, ty + 2, filled, 2);

    // Active turn blinking pointer
    if (isActive) {
      const bob = (Math.floor(this.frameCount / 14) % 2) * 2;
      ctx.fillStyle = '#FFFF55';
      ctx.fillRect(tx - 3, ty - 25 - bob, 7, 2);
      ctx.fillRect(tx - 2, ty - 23 - bob, 5, 2);
      ctx.fillRect(tx - 1, ty - 21 - bob, 3, 2);
      ctx.fillRect(tx, ty - 19 - bob, 1, 2);
      drawBitmapText(ctx, name.slice(0, 8), tx, ty - 34 - bob, '#FFFF55', 1, 'center');
    }
  }

  private drawPixelCircle(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    color: string,
  ): void {
    ctx.fillStyle = color;
    const r2 = r * r;
    const icx = Math.floor(cx);
    const icy = Math.floor(cy);
    for (let dy = -r; dy <= r; dy += 2) {
      const span = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
      ctx.fillRect(icx - span, icy + dy, span * 2, 2);
    }
  }

  private drawTopHud(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.fillStyle = DOS_UI.bgDeep;
    ctx.fillRect(0, 0, CANVAS_WIDTH, HUD_TOP_HEIGHT);
    ctx.fillStyle = DOS_UI.border;
    ctx.fillRect(0, HUD_TOP_HEIGHT - 2, CANVAS_WIDTH, 2);

    const player = engine.getCurrentPlayer();
    const tank = engine.getCurrentTank();
    const wDef = WEAPONS[player.selectedWeapon];
    const ammo =
      player.selectedWeapon === 'shell' ? 'INF' : String(player.weapons[player.selectedWeapon]);

    // Row 1: Player swatch + Name + Cash + Weapon + Round + Wall
    ctx.fillStyle = player.color;
    ctx.fillRect(6, 6, 8, 8);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(6.5, 6.5, 7, 7);

    const tag = player.type === 'cpu' ? `${player.name.slice(0, 9)}[CPU]` : player.name.slice(0, 12);
    drawBitmapText(ctx, tag, 18, 6, player.color, 1);
    drawBitmapText(ctx, `$${player.money}`, 124, 6, DOS_UI.accent, 1);
    drawBitmapText(ctx, `WEAP:${wDef.shortName} (${ammo})`, 190, 6, '#FFFFFF', 1);
    drawBitmapText(
      ctx,
      `RND ${engine.roundNumber}/${engine.config.rounds}`,
      366,
      6,
      DOS_UI.border,
      1,
    );
    drawBitmapText(
      ctx,
      `WALL:${engine.ctx.wallMode.slice(0, 4).toUpperCase()}`,
      452,
      6,
      '#AAAAAA',
      1,
    );
    if (engine.config.turnTimer > 0) {
      const secs = Math.ceil(engine.turnTimerRemaining);
      const tColor = secs <= 5 ? DOS_UI.danger : DOS_UI.accent;
      drawBitmapText(ctx, `TMR:${secs}S`, 554, 6, tColor, 1);
    } else {
      drawBitmapText(ctx, `SEED:${engine.config.seed.slice(0, 6)}`, 546, 6, '#AAAAAA', 1);
    }

    // Row 2: Angle, Power, HP, Fuel, Shield, Wind Indicator
    drawBitmapText(ctx, `ANG:${tank.angle.toFixed(0)}°`, 6, 24, '#FFFFFF', 1);
    drawBitmapText(ctx, `PWR:${tank.power.toFixed(0)}`, 68, 24, '#FFFFFF', 1);
    drawBitmapText(
      ctx,
      `HP:${tank.hp}`,
      128,
      24,
      tank.hp > 50 ? DOS_UI.success : tank.hp > 25 ? DOS_UI.accent : DOS_UI.danger,
      1,
    );
    drawBitmapText(ctx, `FUEL:${tank.fuel}`, 182, 24, '#AAAAFF', 1);

    const shText = tank.shield
      ? `SHLD:${tank.shield.type === 'shield_deflector' ? 'DEFL' : tank.shield.hp}`
      : 'SHLD:OFF';
    drawBitmapText(ctx, shText, 250, 24, tank.shield ? '#55FFFF' : '#777777', 1);

    // Wind strength & direction meter (always visible!)
    const wind = engine.ctx.wind;
    drawBitmapText(ctx, 'WIND:', 348, 24, '#FFFFFF', 1);
    const meterX = 386;
    const meterY = 23;
    const meterW = 110;
    const centerX = meterX + meterW / 2;

    ctx.fillStyle = DOS_UI.bgDark;
    ctx.fillRect(meterX, meterY, meterW, 9);
    ctx.strokeStyle = DOS_UI.borderDim;
    ctx.strokeRect(meterX + 0.5, meterY + 0.5, meterW - 1, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(centerX, meterY, 1, 9);

    if (wind !== 0) {
      const barW = Math.max(2, Math.round((Math.abs(wind) / MAX_WIND) * (meterW / 2 - 2)));
      ctx.fillStyle = Math.abs(wind) > 30 ? '#FF5555' : '#55FFFF';
      if (wind > 0) {
        ctx.fillRect(centerX + 1, meterY + 2, barW, 5);
      } else {
        ctx.fillRect(centerX - barW, meterY + 2, barW, 5);
      }
    }

    const windLabel =
      wind === 0 ? 'CALM' : wind > 0 ? `${wind} >>>` : `<<< ${Math.abs(wind)}`;
    drawBitmapText(ctx, windLabel, 504, 24, wind === 0 ? '#AAAAAA' : '#55FFFF', 1);
  }

  private drawBottomHud(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    legendCollapsed: boolean,
  ): void {
    const topY = CANVAS_HEIGHT - HUD_BOTTOM_HEIGHT;
    ctx.fillStyle = DOS_UI.bgDeep;
    ctx.fillRect(0, topY, CANVAS_WIDTH, HUD_BOTTOM_HEIGHT);
    ctx.fillStyle = DOS_UI.border;
    ctx.fillRect(0, topY, CANVAS_WIDTH, 2);

    const isHumanAiming =
      engine.phase === 'aiming' && engine.getCurrentPlayer().type === 'human';

    for (const btn of this.hudButtons) {
      const label =
        btn.id === 'toggle_legend'
          ? legendCollapsed
            ? 'KEYS: SHOW'
            : 'KEYS: HIDE'
          : btn.label;
      const isActionBtn =
        btn.id !== 'help' && btn.id !== 'menu' && btn.id !== 'toggle_legend';
      const active = !isActionBtn || isHumanAiming;

      ctx.fillStyle = btn.id === 'fire' && active ? '#AA0000' : DOS_UI.bgPanel;
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeStyle = active ? DOS_UI.border : '#444477';
      ctx.strokeRect(btn.x + 0.5, btn.y + 0.5, btn.w - 1, btn.h - 1);
      drawBitmapText(
        ctx,
        label,
        btn.x + btn.w / 2,
        btn.y + 5,
        active ? '#FFFFFF' : '#777799',
        1,
        'center',
      );
    }

    if (!legendCollapsed) {
      drawBitmapText(
        ctx,
        'L/R:ANG U/D:PWR SHIFT:FINE SPC:FIRE TAB/Q/E:WEAP A/D:MV S:SHLD T:TRCR P:PAUSE',
        CANVAS_WIDTH / 2,
        463,
        DOS_UI.accent,
        1,
        'center',
      );
    } else {
      drawBitmapText(
        ctx,
        'PRESS H FOR FULL HELP  |  DRAG ON SCREEN TO AIM  |  F: FULLSCREEN',
        CANVAS_WIDTH / 2,
        463,
        '#AAAAAA',
        1,
        'center',
      );
    }
  }
}
