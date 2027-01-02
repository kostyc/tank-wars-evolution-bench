import './ui/style.css';
import { Match } from './core/game.js';
import { planTurn, computeAim, cpuShop, playCpuTurn } from './core/ai.js';
import { WORLD, WEAPON, TERRAIN_NAMES, WALL_NAMES, defaultPlayer } from './core/config.js';
import { clamp } from './core/rng.js';
import { runSim, formatSim } from './core/sim.js';
import { GameRenderer } from './render/renderer.js';
import { GameAudio } from './audio/audio.js';
import { loadData, saveData, sanitizeSetup, toggleFullscreen, quitApp, native } from './storage.js';
import { Gamepad } from './input.js';
import { Hud } from './ui/hud.js';
import { h, moveFocus, focusables } from './ui/dom.js';
import { setUiSound } from './ui/widgets.js';
import * as S from './ui/screens.js';

const params = new URLSearchParams(location.search);

class App {
  constructor() {
    this.data = loadData();
    this.settings = this.data.settings;
    this.dev = { autoplay: params.has('autoplay'), speed: Number(params.get('speed')) || 1 };
    if (params.get('quality')) this.settings.quality = params.get('quality');
    this.keys = new Set();
    this.overlays = [];
    this.paused = false;
    this.acc = 0;
    this.stats = { rounds: 0, shops: 0, humanShops: 0, buys: 0, turns: 0, replays: 0, frames: 0 };

    this.audio = new GameAudio();
    setUiSound((n) => this.audio.play(n));
    const canvas = document.getElementById('scene');
    this.renderer = new GameRenderer(canvas, this.settings);
    this.hud = new Hud(this);
    this.screenRoot = h('div', { id: 'screens' });
    this.overlayRoot = h('div', { id: 'overlays' });
    document.getElementById('ui').append(this.hud.root, this.screenRoot, this.overlayRoot);
    this.applySettings();
    this.bindInput(canvas);
    this.pad = new Gamepad({ onPress: (b, rep) => this.onPad(b, rep), onConnect: (on) => this.toast(on ? 'Controller connected' : 'Controller disconnected') });

    this.startAttract();
    this.show('title');
    if (params.has('autostart')) this.startMatch(this.devSetup());
    this.last = performance.now();
    this.perf = { t: 0, n: 0, slow: 0 };
    requestAnimationFrame((t) => this.loop(t));
  }

  devSetup() {
    const n = clamp(Number(params.get('players')) || 4, 2, 8), humans = Number(params.get('humans') ?? 1);
    return { seed: params.get('seed') || '2027', rounds: Number(params.get('rounds')) || 10, terrain: params.get('terrain') || 'random', walls: params.get('walls') || 'random', timer: 0,
      players: Array.from({ length: n }, (_, i) => ({ ...defaultPlayer(i), type: i < humans ? 'human' : 'cpu' })) };
  }

  // ---------- settings ----------
  save() { if (!params.has('autostart')) saveData(this.data); }
  setSetting(k, v) {
    this.settings[k] = v; this.applySettings(); this.save();
    if (k === 'quality') this.renderer.applyQuality();
    if (k === 'palette' || k === 'markers') {
      if (this.renderer.match) this.renderer.load(this.renderer.match);
      if (this.match) this.hud.bind(this.match);
      if (this.screen === 'setup') this.show('setup', true);
    }
  }
  applySettings() {
    const s = this.settings;
    document.documentElement.style.setProperty('--ui', s.uiScale);
    document.body.classList.toggle('reduced', s.reducedMotion);
    this.fitLayout();
    this.audio.setVolume(s.volume, s.music);
    if (!s.adaptive && this.renderer.dynScale !== 1) { this.renderer.dynScale = 1; this.renderer.resize(); }
  }
  /** Switch to compact layouts when the scaled UI runs out of width. */
  fitLayout() {
    const rems = window.innerWidth / parseFloat(getComputedStyle(document.documentElement).fontSize);
    document.body.classList.toggle('compact', rems < 88);
    document.body.classList.toggle('narrow-ui', rems < 76);
  }
  quit() { quitApp(); }
  toast(msg) {
    const el = h('div', { class: 'toast glass' }, msg);
    document.getElementById('ui').append(el); setTimeout(() => el.remove(), 2500);
  }

  // ---------- screens ----------
  show(name, keepOverlay = false) {
    if (!keepOverlay) { this.overlays = []; this.overlayRoot.replaceChildren(); }
    this.screen = name;
    const make = { title: S.titleScreen, setup: S.setupScreen, roundEnd: S.roundEndScreen, shop: S.shopScreen, matchEnd: S.matchEndScreen }[name];
    this.screenRoot.replaceChildren(...(make ? [make(this)] : []));
    this.hud.show(!!this.match && name !== 'shop' && name !== 'matchEnd');
    if (!keepOverlay) this.focusDefault();
  }
  focusDefault() {
    const root = this.activeRoot();
    if (!root) { document.activeElement?.blur?.(); return; }
    const el = root.querySelector('[data-autofocus]:not([disabled])') || focusables(root)[0];
    el?.focus({ preventScroll: true });
  }
  activeRoot() { return this.overlays.length ? this.overlayRoot.lastElementChild : this.screenRoot.firstElementChild; }
  openOverlay(name) {
    const el = { pause: S.pauseScreen, settings: S.settingsScreen, help: S.helpScreen }[name](this);
    if (this.overlayRoot.lastElementChild) this.overlayRoot.lastElementChild.style.display = 'none';
    this.overlays.push({ name, prev: document.activeElement });
    this.overlayRoot.append(el); this.keys.clear();
    this.focusDefault();
  }
  closeOverlay() {
    const o = this.overlays.pop(); if (!o) return;
    this.overlayRoot.lastElementChild.remove();
    if (this.overlayRoot.lastElementChild) this.overlayRoot.lastElementChild.style.display = '';
    if (o.prev?.isConnected && this.activeRoot()?.contains(o.prev)) o.prev.focus(); else this.focusDefault();
  }
  back() {
    if (this.overlays.length) { this.audio.play('uiBack'); this.closeOverlay(); }
    else if (this.screen === 'setup') { this.audio.play('uiBack'); this.show('title'); }
    else if (this.screen === 'shop') this.doneShopping();
    else if (this.match && this.screen === 'game') this.openOverlay('pause');
    else if (this.match && this.screen === 'roundEnd') this.openOverlay('pause');
  }

  // ---------- attract mode ----------
  startAttract(terrain) {
    const types = ['hills', 'canyons', 'islands'];
    this.attract = new Match({ seed: 'attract' + Math.floor(Math.random() * 1000), rounds: 1, walls: 'open', terrain: terrain || types[Math.floor(Math.random() * types.length)],
      players: [0, 1, 2, 3].map((i) => ({ ...defaultPlayer(i), type: 'cpu', int: 3 })) });
    for (const p of this.attract.players) Object.assign(p.inv, { heavy: 5, cluster: 3, splitter: 3, napalm: 2 });
    this.attract.wait = 2;
    this.renderer.mode = 'menu';
    this.renderer.load(this.attract); this.renderer.snapCamera();
  }
  previewTerrain(t) { if (t !== 'random' && !this.match) this.startAttract(t); }

  // ---------- match flow ----------
  startMatch(setup) {
    const cfg = sanitizeSetup(structuredClone(setup));
    cfg.players.forEach((p, i) => { p.name = p.name.trim() || `Player ${i + 1}`; });
    this.data.setup = structuredClone(cfg); this.save();
    this.applySettings();
    this.attract = null; this.replay = null; this.lastKill = null; this.cpu = null; this.wait = 0; this.paused = false; this.pending = null;
    this.match = new Match(cfg);
    this.renderer.mode = 'play'; this.renderer.zoom = 1;
    this.hud.bind(this.match);
    this.show('game');
    this.processEvents();
  }
  toMenu() {
    this.match = null; this.replay = null; this.paused = false; this.cpu = null; this.lastKill = null; this.pending = null;
    this.keys.clear();
    this.startAttract(); this.show('title');
  }
  continueFromRound() {
    if (this.match?.phase !== 'roundEnd' || this.replay) return;
    this.match.openShop(); this.advanceShop();
  }
  advanceShop() {
    const m = this.match;
    this.stats.shops++;
    this.nextShopper();
    if (m.phase === 'shop') this.show('shop');
  }
  nextShopper() {
    const m = this.match;
    while (m.phase === 'shop' && m.shopper.type === 'cpu') { this.stats.buys += cpuShop(m, m.shopper).length; m.finishShopping(); }
    if (m.phase === 'shop') { this.stats.humanShops++; this.shopWait = 0.3; return; }
    this.afterShop();
  }
  buy(id) {
    const m = this.match;
    const ok = m.phase === 'shop' && m.buy(m.shopper, id);
    this.audio.play(ok ? 'buy' : 'error');
    if (ok) this.stats.buys++;
    return ok;
  }
  doneShopping() {
    const m = this.match;
    if (m?.phase !== 'shop') return;
    m.finishShopping(); this.nextShopper();
    if (m.phase === 'shop') this.show('shop');
  }
  afterShop() {
    const m = this.match;
    if (m.phase === 'matchEnd') { m.drainEvents(); this.audio.play('win'); this.show('matchEnd'); return; }
    this.lastKill = null;
    this.show('game'); this.processEvents();
  }

  canControl() {
    const m = this.match;
    return !!m && m.phase === 'aim' && m.player.type === 'human' && !this.replay && !this.paused && !this.overlays.length && this.screen === 'game' && this.introT <= 0;
  }
  canReplay() { return !!this.lastKill && !!this.match && !this.replay && (this.match.phase === 'aim' || this.match.phase === 'roundEnd'); }

  fire() {
    const m = this.match;
    this.snap = m.snapshot();
    m.fire(); this.stats.turns++;
    this.processEvents();
  }
  selectWeapon(id) { if (this.canControl() && this.match.selectWeapon(id)) this.audio.play('ui'); }

  action(a) {
    const m = this.match;
    if (a === 'help') return this.openOverlay('help');
    if (!m) return;
    if (a === 'menu') return this.openOverlay('pause');
    if (a === 'pause') { this.paused = !this.paused; this.keys.clear(); this.audio.play('ui'); return; }
    if (a === 'legend') return this.setSetting('legend', !this.settings.legend);
    if (this.replay) { if (a === 'fire' || a === 'replay') this.endReplay(); return; }
    if (a === 'replay') { if (this.canReplay()) this.playReplay(); else this.toast(this.lastKill ? 'Wait for the shot to finish' : 'No kill to replay yet'); return; }
    if (a === 'cam') { this.renderer.mode = this.renderer.mode === 'overview' ? 'play' : 'overview'; return; }
    if (!this.canControl()) return;
    switch (a) {
      case 'fire': this.fire(); break;
      case 'next': m.cycleWeapon(1); this.audio.play('ui'); break;
      case 'prev': m.cycleWeapon(-1); this.audio.play('ui'); break;
      case 'shield': if (!m.raiseShield()) { this.audio.play('error'); this.toast(m.shieldsRaised ? 'Shield already raised this turn' : 'No shields. Buy them in the armory.'); } break;
      case 'tracer': if (!m.fireTracer()) { this.audio.play('error'); this.toast('No tracers. Buy them in the armory.'); } break;
      default: break;
    }
    this.processEvents();
  }

  // ---------- replay ----------
  playReplay(then = null) {
    if (!this.lastKill) { then?.(); return; }
    const k = this.lastKill;
    const m = Match.fromSnapshot(this.match, k.snap);
    this.replay = { m, t: 0, fired: false, end: 0, then, prevMode: this.renderer.mode, kill: k };
    this.stats.replays++;
    this.renderer.swap(m); this.renderer.mode = 'replay'; this.renderer.snapCamera();
    this.screenRoot.style.visibility = 'hidden';
    const killer = m.players[k.owner].name;
    this.hud.replayText.textContent = `${killer} · ${WEAPON[k.weapon].name} → ${k.kills.map((i) => m.players[i].name).join(', ')}`;
    this.audio.play('replay');
  }
  stepReplay(dt) {
    const r = this.replay, m = r.m;
    r.t += dt;
    if (!r.fired) { if (r.t > 0.8) { r.fired = true; m.fire(); } return dt; }
    // Slow motion around the kill.
    const near = m.projectiles.some((p) => r.kill.kills.some((i) => Math.hypot(m.tanks[i].x - p.x, m.tanks[i].y - p.y) < 140));
    const scale = this.settings.reducedMotion ? 1 : near || (r.killT !== undefined && r.t - r.killT < 1.2) ? 0.3 : r.t > 6 ? 2 : 1;
    this.acc += dt * scale * this.dev.speed;
    while (this.acc >= WORLD.dt && m.phase === 'flight') {
      m.step(); this.acc -= WORLD.dt;
      for (const e of m.drainEvents()) { if (e.type === 'kill' && r.killT === undefined) r.killT = r.t; if (e.type !== 'turn' && e.type !== 'roundEnd') this.present(e, m, true); }
    }
    if (m.phase !== 'flight') { this.acc = 0; r.end += dt * this.dev.speed; }
    if (r.end > 1.3 || r.t > 25) this.endReplay();
    return dt * scale;
  }
  endReplay() {
    const r = this.replay; if (!r) return;
    this.replay = null; this.acc = 0;
    this.renderer.swap(this.match); this.renderer.mode = r.prevMode === 'replay' ? 'play' : r.prevMode; this.renderer.quake = null;
    this.screenRoot.style.visibility = '';
    if (r.then) r.then(); else this.focusDefault();
  }

  // ---------- events ----------
  processEvents() {
    const m = this.match; if (!m) return;
    for (const e of m.drainEvents()) {
      if (e.type === 'roundStart') {
        this.renderer.load(m); this.renderer.quake = null;
        this.renderer.cam.dist = this.renderer.overviewDist() * (this.settings.reducedMotion ? 1 : 1.5);
        this.renderer.cam.yaw = this.settings.reducedMotion ? 0 : 0.5;
        this.introT = this.dev.autoplay ? 0 : 1.2;
        this.hud.announce(`Round ${m.round}`, `${TERRAIN_NAMES[e.terrain]} · ${WALL_NAMES[e.walls]} walls`);
        continue;
      }
      if (e.type === 'turn') {
        this.cpu = null;
        const p = m.players[e.id];
        if (p.type === 'human') {
          this.audio.play('turn');
          if (m.roundTurns > 1) this.hud.announce(p.name, 'Your turn', S.playerColor(this, p));
          else setTimeout(() => { if (this.match === m && m.player === p && m.phase === 'aim') this.hud.announce(p.name, 'Your turn', S.playerColor(this, p)); }, 1300);
        }
        continue;
      }
      if (e.type === 'shotDone') {
        if (e.shot.kills.length && this.snap) this.lastKill = { snap: this.snap, owner: e.shot.owner, weapon: e.shot.weapon, kills: [...e.shot.kills] };
        this.finalKill = e.shot.kills.length > 0;
        continue;
      }
      if (e.type === 'roundEnd') {
        this.stats.rounds++;
        const w = m.players[e.winner];
        this.hud.announce(w ? `${w.name} wins!` : 'Draw', `Round ${e.round} complete`, w ? S.playerColor(this, w) : '#fff');
        this.audio.play('win');
        const showEnd = () => { this.show('roundEnd'); this.endWait = 0.4; };
        const cam = this.finalKill && this.lastKill;
        this.later(1.8, () => {
          if (this.settings.autoReplay && cam) this.playReplay(showEnd); else showEnd();
        });
        this.finalKill = false;
        continue;
      }
      this.present(e, m, false);
    }
  }
  later(t, fn) { this.pending = { t, fn }; }

  present(e, m, isReplay) {
    this.renderer.handle(e);
    const A = (n, o) => this.audio.play(n, e.x, e.y, o);
    const hud = this.hud;
    switch (e.type) {
      case 'fire': A(e.weapon === 'railgun' ? 'railgun' : e.weapon === 'tracer' ? 'tracer' : 'fire', { intensity: e.weapon === 'nuke' ? 1 : 0.5 }); break;
      case 'explode':
        if (e.kind === 'nuke') A('nuke', { size: e.radius, intensity: 1 });
        else if (e.kind !== 'rail') A('explode', { size: e.radius, intensity: clamp(e.radius / 100, 0.15, 1) });
        break;
      case 'split': case 'bounce': case 'dig': case 'dirt': case 'napalm': case 'quake': case 'deflect': case 'parachute': case 'land': case 'repair':
        A(e.type); if (e.type === 'repair') hud.float(e.x, e.y, `+${Math.round(e.amount)}`, 'heal'); break;
      case 'wallBounce': A('bounce', { intensity: 0.3 }); break;
      case 'lock': A('homing'); break;
      case 'splash': A('splash', { intensity: e.big ? 1 : 0.4 }); break;
      case 'shieldUp': A('shield'); break;
      case 'shieldBreak': A('shieldBreak'); break;
      case 'autoDefense': if (!isReplay) hud.log(hud.name(e.id), ' auto-defense triggered'); break;
      case 'damage':
        if (e.amount >= 1) hud.float(e.x, e.y, `-${Math.round(e.amount)}`, e.cause === 'fire' ? 'burn' : e.amount > 40 ? 'big' : '');
        else if (e.absorbed >= 1) hud.float(e.x, e.y, `${Math.round(e.absorbed)}`, 'absorb');
        break;
      case 'kill':
        A('kill');
        if (!isReplay) {
          if (e.by >= 0 && e.by !== e.id) hud.log(hud.name(e.by), e.cause === 'water' ? ' sank ' : ' destroyed ', hud.name(e.id));
          else hud.log(hud.name(e.id), e.cause === 'water' ? ' sank' : ' was destroyed');
        }
        break;
      case 'timeout': hud.log(hud.name(e.id), ' ran out of time'); break;
      default: break;
    }
  }

  // ---------- per-frame simulation ----------
  updateCpu(dt) {
    const m = this.match;
    const auto = m.player.type === 'cpu' || this.dev.autoplay;
    if (!auto || m.phase !== 'aim' || this.introT > 0) return;
    if (this.dev.autoplay && this.dev.turbo) {
      this.snap = null;
      const plan = planTurn(m);
      if (plan.shield) m.raiseShield(plan.shield);
      m.selectWeapon(plan.weapon); m.setAim(plan.angle, plan.power);
      this.fire();
      return;
    }
    const sp = this.settings.cpuSpeed * this.dev.speed;
    if (!this.cpu) this.cpu = { plan: planTurn(m), t: 0, moved: 0, stage: 0 };
    const c = this.cpu, p = m.player;
    c.t += dt * sp;
    if (c.t < 0.45) return;
    if (c.stage === 0) { if (c.plan.shield) m.raiseShield(c.plan.shield); m.selectWeapon(c.plan.weapon); c.stage = 1; }
    if (c.stage === 1) {
      const want = Math.abs(c.plan.move);
      if (want > 0) {
        // Fixed 2-unit steps, as in the headless sim, keep CPU play independent of frame rate.
        c.budget = (c.budget || 0) + WORLD.moveSpeed * dt * sp;
        let moving = true;
        while (moving && c.budget >= 2) {
          c.budget -= 2;
          moving = m.move(Math.sign(c.plan.move), 2) > 0;
          c.moved += 2;
          if (c.moved >= want) moving = false;
        }
        if (moving) { this.engineSound(dt); return; }
        if (c.plan.target >= 0) Object.assign(c.plan, computeAim(m, m.tank, m.tanks[c.plan.target], c.plan.weapon));
      }
      c.stage = 2; c.from = [p.angle, p.power]; c.k = 0;
    }
    if (c.stage === 2) {
      c.k = Math.min(1, c.k + dt * sp * 1.8);
      const e = c.k * c.k * (3 - 2 * c.k);
      m.setAim(c.from[0] + (c.plan.angle - c.from[0]) * e, c.from[1] + (c.plan.power - c.from[1]) * e);
      if (c.k >= 1) { m.setAim(c.plan.angle, c.plan.power); c.stage = 3; c.t = 0; }
      return;
    }
    if (c.stage === 3 && c.t > 0.25) { this.cpu = null; this.fire(); }
  }

  engineSound(dt) {
    this.engT = (this.engT || 0) - dt;
    if (this.engT <= 0) { this.engT = 0.25; const t = this.match.tank; this.audio.play('move', t.x, t.y); }
  }

  updateHuman(dt) {
    if (!this.canControl()) { this.holdT = 0; return; }
    const m = this.match, p = m.player, K = this.keys, pad = this.pad;
    const fine = K.has('ShiftLeft') || K.has('ShiftRight') || pad.isHeld('lt');
    let da = (K.has('ArrowLeft') ? 1 : 0) - (K.has('ArrowRight') ? 1 : 0);
    let dp = (K.has('ArrowUp') ? 1 : 0) - (K.has('ArrowDown') ? 1 : 0);
    if (da || dp) {
      this.holdT = (this.holdT || 0) + dt;
      if (this.holdT > 0.28) {
        const rate = fine ? 3 : 25 + Math.min(50, (this.holdT - 0.28) * 40);
        this.aimAcc = (this.aimAcc || 0) + rate * dt;
        const unit = fine ? 0.1 : 1;
        const n = Math.floor(this.aimAcc / unit);
        if (n) { this.aimAcc -= n * unit; m.setAim(p.angle + da * n * unit, p.power + dp * n * unit); }
      }
    } else { this.holdT = 0; this.aimAcc = 0; }
    const ax = pad.axes;
    if (ax.lx || ax.ly) {
      const rate = (fine ? 4 : 40) * dt;
      this.padA = (this.padA || 0) - ax.lx * rate; this.padP = (this.padP || 0) - ax.ly * rate;
      const qa = Math.trunc(this.padA * 10) / 10, qp = Math.trunc(this.padP * 10) / 10;
      this.padA -= qa; this.padP -= qp;
      if (qa || qp) m.setAim(p.angle + qa, p.power + qp);
    }
    const mv = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0) || (Math.abs(ax.rx) > 0.4 ? Math.sign(ax.rx) : 0);
    if (mv && m.move(mv, WORLD.moveSpeed * dt)) this.engineSound(dt);
  }

  tick(dt) {
    const zoom = (this.keys.has('KeyX') ? 1 : 0) - (this.keys.has('KeyZ') ? 1 : 0) + (this.match && !this.activeRoot() ? this.pad.axes.ry : 0);
    if (zoom && this.match) this.renderer.zoom = clamp(this.renderer.zoom + zoom * dt * 0.8, 0.45, 1.3);

    if (this.attract) {
      const a = this.attract;
      a.wait -= dt;
      if (a.phase === 'aim' && a.wait <= 0) { playCpuTurn(a); a.wait = 2.5; }
      this.acc += dt;
      while (this.acc >= WORLD.dt) { a.step(); this.acc -= WORLD.dt; }
      for (const e of a.drainEvents()) this.renderer.handle(e);
      if (a.phase === 'roundEnd' || a.roundTurns > 30) this.startAttract(this.screen === 'setup' && this.data.setup.terrain !== 'random' ? this.data.setup.terrain : undefined);
      return dt;
    }
    const m = this.match;
    if (!m) return dt;
    if (this.paused || this.overlays.length) return 0;
    if (this.replay) return this.stepReplay(dt);

    this.introT -= dt;
    if (this.pending) { this.pending.t -= dt * this.dev.speed; if (this.pending.t <= 0) { const f = this.pending.fn; this.pending = null; f(); } return dt; }

    if (this.dev.autoplay && !this.dev.holdMenus) {
      if (this.screen === 'roundEnd' && (this.endWait -= dt * this.dev.speed) <= 0) this.continueFromRound();
      else if (this.screen === 'shop' && (this.shopWait -= dt * this.dev.speed) <= 0) {
        const before = m.shopper.money;
        const card = [...this.screenRoot.querySelectorAll('.card:not(.poor)')][this.stats.humanShops % 5];
        card?.click();
        if (m.shopper.money === before) this.screenRoot.querySelector('.card:not(.poor)')?.click();
        this.screenRoot.querySelector('[data-key="done"]').click();
      }
    }

    this.updateHuman(dt);
    this.updateCpu(dt);
    const cpuTurn = m.phase === 'flight' && m.players[m.shot.owner].type === 'cpu';
    const scale = this.dev.speed * (cpuTurn ? this.settings.cpuSpeed : 1);
    if (this.dev.turbo && m.phase === 'flight') {
      for (let i = 0; i < 400 && m.phase === 'flight'; i++) m.step();
    } else {
      this.acc += dt * scale;
      let n = 0;
      while (this.acc >= WORLD.dt && n++ < 600) { if (this.introT <= 0 || m.phase !== 'aim') m.step(); this.acc -= WORLD.dt; if (m.events.length) this.processEvents(); }
      if (n >= 600) this.acc = 0;
    }
    if (m.setup.timer && m.phase === 'aim' && m.player.type === 'human') {
      const s = Math.ceil(m.turnClock);
      if (s !== this.lastSec && s <= 5) this.audio.play('tick');
      this.lastSec = s;
    }
    this.processEvents();
    return dt * Math.min(scale, 3);
  }

  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const raw = (now - this.last) / 1000; this.last = now;
    const dt = Math.min(0.05, Math.max(0, raw));
    this.stats.frames++;
    this.pad.stickNav = !!this.activeRoot() && !this.replay;
    this.pad.poll(dt);
    const sdt = this.tick(dt);
    const view = this.replay ? this.replay.m : this.match;
    if (!(this.dev.turbo && this.stats.frames % 20)) this.renderer.frame(this.dev.turbo ? 0.05 : sdt, { showGuide: !!this.match && !this.replay });
    if (view) this.hud.update(sdt, view);
    const c = this.renderer.cam;
    this.audio.setListener(c.x, c.y, c.dist);
    this.audio.setWind((this.renderer.match?.wind || 0) / WORLD.windMax);
    this.adapt(raw);
  }

  /** Lower internal resolution if frames run long. */
  adapt(raw) {
    if (!this.settings.adaptive || raw > 0.25 || document.hidden) return;
    const P = this.perf; P.t += raw; P.n++;
    if (P.t < 2) return;
    const fps = P.n / P.t; this.fps = fps; P.t = 0; P.n = 0;
    const r = this.renderer;
    if (fps < 50 && r.dynScale > 0.6) { r.dynScale = Math.max(0.6, r.dynScale - 0.1); r.resize(); P.good = 0; }
    else if (fps > 58 && r.dynScale < 1 && ++P.good > 5) { r.dynScale = Math.min(1, r.dynScale + 0.05); r.resize(); P.good = 0; }
  }

  // ---------- input ----------
  bindInput(canvas) {
    const unlock = () => { this.audio.unlock(); this.audio.setVolume(this.settings.volume, this.settings.music); this.audio.setMusic(true); };
    for (const ev of ['pointerdown', 'pointerup', 'keyup']) window.addEventListener(ev, unlock);
    window.addEventListener('keydown', (e) => { unlock(); this.onKey(e); });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); if (!e.shiftKey) { this.keys.delete('ShiftLeft'); this.keys.delete('ShiftRight'); } });
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('resize', () => this.fitLayout());
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    let drag = false;
    const aim = (e) => {
      if (!this.canControl()) return;
      const t = this.match.tank, w = this.renderer.unproject(e.clientX, e.clientY);
      const dx = w.x - t.x, dy = w.y - (t.y + 10);
      let a = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (a < 0) a = a < -90 ? 180 : 0;
      this.match.setAim(Math.round(a), Math.round(clamp(Math.hypot(dx, dy) / 3, 0, 100)));
    };
    canvas.addEventListener('pointerdown', (e) => { if (e.button === 0 && this.canControl()) { drag = true; canvas.setPointerCapture(e.pointerId); aim(e); } });
    canvas.addEventListener('pointermove', (e) => drag && aim(e));
    canvas.addEventListener('pointerup', () => { drag = false; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.renderer.zoom = clamp(this.renderer.zoom * (1 + Math.sign(e.deltaY) * 0.08), 0.45, 1.3); }, { passive: false });
  }

  onKey(e) {
    const k = e.key, code = e.code;
    if ((e.metaKey && e.ctrlKey && code === 'KeyF')) { e.preventDefault(); if (!native) toggleFullscreen(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return; // Cmd+Q is handled by the native menu
    const typing = e.target instanceof HTMLInputElement;
    const root = this.replay && !this.overlays.length ? null : this.activeRoot();

    if (k === 'Escape') {
      e.preventDefault();
      if (typing) { e.target.blur(); this.focusDefault(); return; }
      if (this.replay && !this.overlays.length) return this.endReplay();
      if (this.paused && !this.overlays.length) { this.paused = false; }
      return this.back();
    }
    if (root) {
      if (typing) {
        if (k === 'Enter') { e.preventDefault(); this.focusDefault(); }
        else if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); moveFocus(root, k === 'ArrowDown' ? 'down' : 'up'); }
        return;
      }
      const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[k];
      if (dir) {
        if (e.target.classList?.contains('help-body') && (dir === 'up' || dir === 'down')) return;
        e.preventDefault(); moveFocus(root, dir); this.audio.play('ui'); return;
      }
      if (k === 'Enter' && !root.contains(document.activeElement)) { e.preventDefault(); root.querySelector('[data-autofocus]')?.click(); return; }
      if (e.repeat) return;
      if (code === 'KeyF') toggleFullscreen();
      else if (code === 'KeyH') { if (this.overlays.at(-1)?.name === 'help') this.closeOverlay(); else this.openOverlay('help'); }
      else if (code === 'KeyP' && this.overlays.at(-1)?.name === 'pause') this.closeOverlay();
      else if (code === 'KeyN' && this.screen === 'shop' && !this.overlays.length) this.doneShopping();
      else if (code === 'KeyR' && this.screen === 'roundEnd' && !this.overlays.length && this.canReplay()) this.playReplay();
      return;
    }
    if (!this.match) return;
    if (['Space', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) e.preventDefault();
    this.keys.add(code);
    const adj = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[code];
    if (adj) { if (!e.repeat) this.nudge(...adj, e.shiftKey); return; }
    if (e.repeat && !['KeyQ', 'KeyE', 'Tab'].includes(code)) return;
    const map = { Space: 'fire', KeyE: 'next', KeyQ: 'prev', Tab: e.shiftKey ? 'prev' : 'next', KeyS: 'shield', KeyT: 'tracer', KeyP: 'pause', KeyH: 'help', KeyR: 'replay', KeyL: 'legend', KeyC: 'cam', Enter: this.replay ? 'fire' : null };
    if (code === 'KeyF') toggleFullscreen();
    else if (map[code]) this.action(map[code]);
  }

  nudge(da, dp, fine) {
    if (!this.canControl()) return;
    const u = fine ? 0.1 : 1, p = this.match.player;
    this.match.setAim(p.angle + da * u, p.power + dp * u);
  }

  onPad(b, rep) {
    this.audio.unlock(); this.audio.setMusic(true);
    const root = this.replay && !this.overlays.length ? null : this.activeRoot();
    if (root) {
      const el = document.activeElement;
      if (['up', 'down', 'left', 'right'].includes(b)) {
        if (el?.adjust && (b === 'left' || b === 'right')) el.adjust(b === 'left' ? -1 : 1);
        else if (el?.classList.contains('help-body') && (b === 'up' || b === 'down') && !(b === 'up' && el.scrollTop <= 0)) el.scrollBy(0, b === 'up' ? -80 : 80);
        else { moveFocus(root, b); this.audio.play('ui'); }
      } else if (b === 'a') { if (el?.adjust) el.adjust(1); else if (root.contains(el)) el.click(); else this.focusDefault(); }
      else if (b === 'b') this.back();
      else if (b === 'start') { if (this.screen === 'shop' && !this.overlays.length) this.doneShopping(); else if (this.screen === 'setup' && !this.overlays.length) this.startMatch(this.data.setup); else this.back(); }
      else if (b === 'back') { if (this.overlays.at(-1)?.name === 'help') this.closeOverlay(); else this.openOverlay('help'); }
      return;
    }
    const fine = this.pad.isHeld('lt');
    const adj = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] }[b];
    if (adj) { const n = rep && !fine ? 2 : 1; this.nudge(adj[0] * n, adj[1] * n, fine); return; }
    const map = { a: 'fire', rb: 'next', lb: 'prev', x: 'shield', y: 'tracer', rt: 'replay', start: 'menu', back: 'help', rs: 'cam', b: this.replay ? 'fire' : null };
    if (map[b]) this.action(map[b]);
  }
}

function boot() {
  if (params.has('sim')) {
    const pre = h('pre', { class: 'simout' }, 'Running simulation…');
    document.body.append(pre);
    setTimeout(() => {
      try { pre.textContent = formatSim(runSim({ seed: params.get('seed') || '2027', rounds: Number(params.get('rounds')) || 50 })); }
      catch (err) { pre.textContent = `SIM FAILED: ${err.stack}`; }
    }, 30);
    return;
  }
  try {
    const app = new App();
    app.dev.turbo = params.has('turbo');
    window.__tw = app;
  } catch (err) {
    console.error(err);
    document.body.append(h('div', { class: 'fatal' }, h('h2', {}, 'Tank Wars Evolution could not start'), h('p', {}, 'WebGL 2 is required. ' + err.message)));
  }
}
boot();
