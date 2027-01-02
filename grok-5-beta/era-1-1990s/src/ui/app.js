// Screen state machine, input handling and all menus.
import { Gfx, C, PCOL, PANEL, PANEL2, SW, SH, FIRE } from './gfx.js';
import { BattleView, TOP } from './view.js';
import { Sound } from './audio.js';
import { HELP } from './help.js';
import { load, save, native } from './storage.js';
import { Match, defaultSetup, normalizeSetup } from '../core/match.js';
import { planTurn, applyPlan, remember } from '../core/ai.js';
import { BY_ID, SHOP, PRESETS, WALLS, TERRAINS, TIMERS, COLORS, TEAMS, PHYS, presetName } from '../core/data.js';
import { clamp } from '../core/rng.js';

const TERRAIN_NAMES = { hills: 'Rolling Hills', mountains: 'Mountains', canyons: 'Canyons', islands: 'Islands', random: 'Random' };
const cycle = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
const money = (n) => (n < 0 ? `-$${-n}` : `$${n}`);
const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

export class App {
  constructor(opts = {}) {
    this.g = new Gfx();
    this.snd = new Sound();
    const saved = opts.fresh ? {} : load();
    this.settings = { volume: 6, music: true, speed: 1, names: true, legend: true, ...(saved.settings || {}) };
    this.setup = normalizeSetup(saved.setup || defaultSetup());
    this.noSave = !!opts.fresh;
    this.applySettings();
    this.screen = 'title';
    this.sel = 0;
    this.overlay = null;
    this.buttons = [];
    this.held = new Map();
    this.time = 0;
    this.turbo = opts.turbo || 0;
    this.stats = { rounds: 0, shops: 0, humanShots: 0, buys: 0 };
    this.backdrop = this.makeBackdrop();
  }

  makeBackdrop() {
    const s = defaultSetup();
    Object.assign(s, { count: 4, terrain: 'hills', seed: 'title' });
    const m = new Match(s);
    const b = m.startRound();
    b.phase = 'idle';
    return new BattleView(b, 0, false);
  }

  applySettings() {
    this.snd.setVolume(this.settings.volume / 10);
    this.snd.music = this.settings.music;
    if (!this.settings.music) this.snd.setMusic(false);
  }
  persist() { if (!this.noSave) save({ settings: this.settings, setup: this.setup }); }

  go(screen, sel = 0) { this.screen = screen; this.sel = sel; this.held.clear(); this.drag = null; }

  // ---------- generic widgets ----------
  button(x, y, w, h, fn, extra = {}) { this.buttons.push({ x, y, w, h, fn, ...extra }); }

  btn(label, x, y, w, fn, { on = false, dis = false, h = 13 } = {}) {
    const g = this.g;
    g.rect(x + 1, y + 1, w, h, C.black);
    g.rect(x, y, w, h, on ? C.green : dis ? C.dgray : C.cyan);
    g.text(label, x + w / 2, y + (h - 7) / 2, dis ? C.gray : on ? C.white : C.black, 1, 'c');
    this.button(x, y, w, h, fn);
  }

  menu(items, x, y, w, key = 'sel', obj = this) {
    const g = this.g;
    obj[key] = clamp(obj[key], 0, items.length - 1);
    items.forEach((it, i) => {
      const yy = y + i * 18, on = obj[key] === i;
      if (on) g.rect(x, yy - 4, w, 15, C.green);
      const col = on ? C.white : C.yellow;
      if (it.val !== undefined) {
        g.text(it.label, x + 8, yy, col);
        g.text(`◄ ${it.val} ►`, x + w - 8, yy, on ? C.white : C.lcyan, 1, 'r');
        this.button(x, yy - 4, w, 15, (mx) => { obj[key] = i; it.adj(mx < x + w - 60 && mx > x + w / 2 ? -1 : 1); this.snd.play('blip'); });
      } else {
        g.text(it.label, x + w / 2, yy, col, 1, 'c');
        this.button(x, yy - 4, w, 15, () => { obj[key] = i; this.snd.play('ok'); it.ok(); });
      }
    });
    this.activeMenu = { items, key, obj };
  }

  menuKey(k) {
    const m = this.activeMenu;
    if (!m) return;
    const { items, key, obj } = m;
    const it = items[obj[key]];
    if (k === 'ArrowUp') { obj[key] = (obj[key] + items.length - 1) % items.length; this.snd.play('blip'); }
    else if (k === 'ArrowDown' || k === 'Tab') { obj[key] = (obj[key] + 1) % items.length; this.snd.play('blip'); }
    else if ((k === 'ArrowLeft' || k === 'ArrowRight') && it.adj) { it.adj(k === 'ArrowLeft' ? -1 : 1); this.snd.play('blip'); }
    else if (k === 'Enter' || k === ' ') { this.snd.play('ok'); if (it.ok) it.ok(); else if (it.adj) it.adj(1); }
  }

  // ---------- match flow ----------
  startMatch() {
    this.setup = normalizeSetup(this.setup);
    this.persist();
    this.match = new Match(this.setup);
    this.stats = { rounds: 0, shops: 0, humanShots: 0, buys: 0 };
    this.startRound(this.match.startRound());
  }

  startRound(b) {
    this.b = b;
    this.view = new BattleView(b, this.match.round);
    this.msgs = [];
    this.banner = { s: `ROUND ${this.match.round}`, sub: `${TERRAIN_NAMES[b.terrain.kind]}  -  ${b.walls} walls`, t: 2 };
    this.cpu = null;
    this.overT = 0;
    this.acc = 0;
    this.go('battle');
    this.handleEvents();
  }

  msg(s, c = C.white) { this.msgs.push({ s, c, t: 4 }); if (this.msgs.length > 4) this.msgs.shift(); }

  handleEvents() {
    const b = this.b;
    for (const e of b.events) {
      this.view.onEvent(e);
      const t = e.tank !== undefined ? b.tanks[e.tank] : null;
      const col = t ? PCOL[t.p.color][0] : C.white;
      if (this.turbo && e.type !== 'turn') continue;
      switch (e.type) {
        case 'turn':
          this.timer = this.match.setup.timer;
          this.cpu = t.p.type === 'cpu' ? { t: 0, plan: null } : null;
          this.held.clear();
          if (!this.cpu) this.snd.play('turn');
          break;
        case 'fire': this.snd.play(e.weapon === 'railgun' ? 'rail' : 'fire'); break;
        case 'explode': if (e.kind !== 'death') this.snd.play('boom', e.r); break;
        case 'death': {
          this.snd.play('death');
          const by = e.by !== null ? b.tanks[e.by] : null;
          this.msg(by && by !== t ? `${by.name} destroyed ${t.name}!` : `${t.name} was destroyed!`, col);
          break;
        }
        case 'repair': this.snd.play('repair'); this.msg(`${t.name} repaired +30`, col); break;
        case 'autodef': this.msg(`${t.name}: auto-defense!`, col); break;
        case 'shieldbreak': this.msg(`${t.name}'s shield broke`, col); break;
        case 'storm': if (!this.stormMsg || this.stormMsg !== this.match.round) { this.stormMsg = this.match.round; this.msg('A deadly storm rolls in!', C.lmag); } break;
        case 'chute': this.snd.play('blip'); break;
        default: this.snd.play(e.type);
      }
    }
    b.events.length = 0;
  }

  finishRound() {
    this.match.endRound();
    this.stats.rounds++;
    this.snd.play('win');
    this.go('roundEnd');
    this.wait = 0;
  }

  openShop() {
    this.stats.shops++;
    this.queue = this.match.shopQueue.slice();
    this.cpuLog = [];
    this.nextShopper();
  }

  nextShopper() {
    while (this.queue.length) {
      const p = this.queue.shift();
      if (p.type === 'cpu') { this.cpuLog.push({ p, bought: this.match.cpuBuy(p) }); continue; }
      this.shopper = p;
      this.shopMsg = '';
      this.go('shop');
      return;
    }
    this.afterShop();
  }

  afterShop() {
    const b = this.match.next();
    if (b) this.startRound(b);
    else { this.go('final'); this.snd.play('end'); }
  }

  get humanTurn() { return this.screen === 'battle' && this.b.phase === 'aim' && this.b.tank.p.type === 'human'; }

  // ---------- update ----------
  update(dt) {
    this.time += dt;
    this.snd.setMusic(['title', 'setup', 'settings'].includes(this.screen) && !this.turbo);
    if (this.overlay) return;
    if (this.screen === 'roundEnd') {
      this.wait += dt;
      if (!this.match.players.some((p) => p.type === 'human') && this.wait > (this.turbo ? 0 : 4 / this.settings.speed)) this.openShop();
      return;
    }
    if (this.screen !== 'battle') return;
    const loops = this.turbo || 1;
    for (let i = 0; i < loops && this.screen === 'battle'; i++) this.updateBattle(this.turbo ? 1 / 60 : dt);
    if (this.turbo && this.screen === 'battle' && this.humanTurn && this.autopilot) this.autopilot(this);
  }

  updateBattle(dt) {
    const b = this.b;
    if (!this.turbo) {
      this.view.update(dt);
      if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
      for (const m of this.msgs) m.t -= dt;
      this.msgs = this.msgs.filter((m) => m.t > 0);
    } else this.banner = null;

    if (b.over) {
      this.overT += dt;
      if (this.overT > (this.turbo ? 0 : 1.5)) this.finishRound();
      return;
    }
    const speed = this.turbo ? 8 : this.settings.speed;
    if (b.phase === 'aim') {
      if (this.cpu) this.updateCpu(this.turbo ? 10 : dt * speed);
      else {
        this.updateHeld(dt);
        if (this.match.setup.timer && b.phase === 'aim') {
          this.timer -= dt;
          if (this.timer <= 0) { this.msg("Time's up! Auto fire.", C.yellow); this.doFire(); }
        }
      }
    } else {
      const mul = b.phase === 'trace' ? 3 : this.cpu || b.tank.p.type === 'cpu' ? speed : Math.min(speed, 2);
      this.acc += dt * (this.turbo ? 20 : mul);
      while (this.acc >= PHYS.dt && (b.phase === 'flight' || b.phase === 'trace')) { b.step(); this.acc -= PHYS.dt; }
      if (b.phase === 'aim' || b.over) {
        this.acc = 0;
        if (this.pending) { remember(b, this.pending.me, this.pending.plan); this.pending = null; }
      }
    }
    this.handleEvents();
  }

  updateCpu(dt) {
    const c = this.cpu, b = this.b;
    c.t += dt;
    if (!c.plan) {
      if (c.t < 0.5) return;
      const me = b.tank;
      c.plan = planTurn(b, this.match.aiRng);
      if (!c.plan) { this.cpu = null; return; }
      c.a0 = me.angle; c.p0 = me.power; c.t = 0;
      b.setWeapon(c.plan.weapon);
      return;
    }
    const k = Math.min(1, c.t / 0.6);
    b.setAngle(c.a0 + (c.plan.a - c.a0) * k);
    b.setPower(c.p0 + (c.plan.p - c.p0) * k);
    if (c.t >= 0.8) {
      this.pending = { me: b.tank, plan: c.plan };
      applyPlan(b, c.plan);
      this.cpu = null;
    }
  }

  updateHeld(dt) {
    for (const [k, h] of this.held) {
      h.t += dt;
      if (k === 'a' || k === 'd') {
        h.acc += dt * 30;
        while (h.acc >= 1) { h.acc--; if (!this.b.move(k === 'a' ? -1 : 1)) break; }
        continue;
      }
      if (h.t < 0.3) continue;
      h.acc += dt * (h.shift ? 20 : 30);
      while (h.acc >= 1) { h.acc--; this.adjust(k, h.shift); }
    }
  }

  adjust(k, fine) {
    const b = this.b, t = b.tank, st = fine ? 0.1 : 1;
    if (k === 'ArrowLeft') b.setAngle(t.angle + st);
    if (k === 'ArrowRight') b.setAngle(t.angle - st);
    if (k === 'ArrowUp') b.setPower(t.power + st);
    if (k === 'ArrowDown') b.setPower(t.power - st);
  }

  doFire() { if (this.humanTurn && this.b.fire()) { this.stats.humanShots++; this.held.clear(); this.drag = null; this.handleEvents(); } }
  doShield() {
    if (!this.humanTurn) return;
    if (!this.b.raiseShield()) { this.snd.play('no'); this.msg(this.b.tank.shield ? 'Shield already at full strength' : 'No shields - buy some in the shop', C.gray); }
    this.handleEvents();
  }
  doTracer() {
    if (!this.humanTurn) return;
    if (!this.b.fireTracer()) { this.snd.play('no'); this.msg('No tracers - buy some in the shop', C.gray); }
    this.handleEvents();
  }
  doCycle(d) { if (this.humanTurn) { this.b.cycleWeapon(d); this.snd.play('blip'); } }

  // ---------- input ----------
  toggleFull() {
    if (native('fullscreen')) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }

  quit() {
    this.persist();
    if (!native('quit')) { this.go('title'); this.overlay = { k: 'bye' }; }
  }

  get typing() {
    if (this.screen !== 'setup' || this.overlay) return false;
    const f = this.setupFocus();
    return f && f.text;
  }

  keyDown(key, { shift = false, repeat = false, meta = false, ctrl = false } = {}) {
    this.snd.unlock();
    let k = key.length === 1 ? key.toLowerCase() : key;
    if (meta && ctrl && k === 'f') { this.toggleFull(); return; }
    if (meta && k === 'q') { this.quit(); return; }
    if (meta || ctrl) return;
    if (k === 'f' && !this.typing && !repeat) { this.toggleFull(); return; }
    this.render(); // make sure menus reflect current state
    const o = this.overlay;
    if (o) {
      if (o.k === 'help') {
        if (k === 'ArrowRight' || k === 'Tab' || k === 'Enter' || k === ' ') this.helpPage(1);
        else if (k === 'ArrowLeft') this.helpPage(-1);
        else if (k === 'h' || k === 'Escape') this.overlay = o.back || null;
      } else if (o.k === 'pause') { if (k === 'p' || k === 'Escape' || k === 'Enter' || k === ' ') this.overlay = null; }
      else if (o.k === 'bye') this.overlay = null;
      else if (k === 'Escape' || (o.k === 'weapons' && k === 'w')) this.overlay = null;
      else this.menuKey(k);
      return;
    }
    if (k === 'h' && !this.typing) { this.openHelp(); return; }
    if (k === 'm' && !this.typing) { this.settings.muted = this.settings.volume || this.settings.muted; this.settings.volume = this.settings.volume ? 0 : this.settings.muted || 6; this.applySettings(); this.persist(); return; }

    switch (this.screen) {
      case 'title': this.menuKey(k); break;
      case 'settings': if (k === 'Escape') this.closeSettings(); else this.menuKey(k); break;
      case 'setup': this.setupKey(k, key, shift); break;
      case 'battle': this.battleKey(k, shift, repeat); break;
      case 'roundEnd': if (k === 'Enter' || k === ' ') { this.snd.play('ok'); this.openShop(); } else if (k === 'Escape') this.openMenu(); break;
      case 'shop': this.shopKey(k); break;
      case 'final': if (k === 'Escape') this.go('title'); else this.menuKey(k); break;
      default: break;
    }
  }

  keyUp(key) { this.held.delete(key.length === 1 ? key.toLowerCase() : key); }

  openHelp() { this.held.clear(); this.overlay = { k: 'help', page: 0, back: this.overlay }; if (this.screen === 'shop') this.overlay.page = 1; this.snd.play('ok'); }
  helpPage(d) { this.overlay.page = (this.overlay.page + d + HELP.length) % HELP.length; this.snd.play('blip'); }
  openMenu() { this.held.clear(); this.drag = null; this.overlay = { k: 'menu', sel: 0 }; this.snd.play('blip'); }

  battleKey(k, shift, repeat) {
    if (k === 'Escape') return this.openMenu();
    if (k === 'p') { this.held.clear(); this.overlay = { k: 'pause' }; return; }
    if (k === 'l') { this.settings.legend = !this.settings.legend; this.persist(); return; }
    if (k === 'n') { this.settings.names = !this.settings.names; this.persist(); return; }
    if ('1234'.includes(k) && k.length === 1) { this.settings.speed = [1, 2, 4, 8][Number(k) - 1]; this.persist(); return; }
    if (!this.humanTurn) return;
    if (k.startsWith('Arrow')) {
      if (!repeat) { this.adjust(k, shift); this.held.set(k, { t: 0, acc: 0, shift }); this.snd.play('tick'); }
      else if (this.held.has(k)) this.held.get(k).shift = shift;
      return;
    }
    if (k === 'a' || k === 'd') {
      if (!repeat) {
        if (!this.b.move(k === 'a' ? -1 : 1)) { this.snd.play('no'); if (this.b.totalFuel(this.b.tank) < 1) this.msg('Out of fuel', C.gray); }
        this.held.set(k, { t: 0, acc: 0 });
        this.handleEvents();
      }
      return;
    }
    if (repeat && k !== 'Tab') return;
    if (k === ' ') this.doFire();
    else if (k === 'Tab') this.doCycle(shift ? -1 : 1);
    else if (k === 'e') this.doCycle(1);
    else if (k === 'q') this.doCycle(-1);
    else if (k === 's') this.doShield();
    else if (k === 't') this.doTracer();
    else if (k === 'w') this.openWeapons();
  }

  openWeapons() {
    if (!this.humanTurn) return;
    this.held.clear();
    this.overlay = { k: 'weapons', sel: Math.max(0, this.b.weaponsOf(this.b.tank).findIndex((w) => w.id === this.b.tank.weapon)) };
  }

  mouseDown(x, y) {
    this.snd.unlock();
    this.render();
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const bt = this.buttons[i];
      if (x >= bt.x && x < bt.x + bt.w && y >= bt.y && y < bt.y + bt.h) { bt.fn(x, y); return; }
    }
    if (!this.overlay && this.humanTurn && y > TOP && y < TOP + 400) { this.drag = {}; this.mouseMove(x, y); }
  }
  mouseMove(x, y) {
    if (!this.drag || !this.humanTurn) return;
    const t = this.b.tank, x0 = t.x, y0 = t.y - 5, x1 = x, y1 = y - TOP;
    let a = (Math.atan2(y0 - y1, x1 - x0) * 180) / Math.PI;
    if (a < 0) a = a < -90 ? 180 : 0;
    this.b.setAngle(Math.round(a));
    this.b.setPower(Math.round(clamp(Math.hypot(x1 - x0, y1 - y0) / 1.5, 0, 100)));
    Object.assign(this.drag, { x0, y0, x1, y1 });
  }
  mouseUp() { this.drag = null; for (const k of ['a', 'd']) this.held.delete(k); }

  // ---------- setup screen ----------
  setupRows() {
    const s = this.setup;
    const rows = [[
      { id: 'count', adj: (d) => { s.count = clamp(s.count + d, 2, 8); } },
      { id: 'rounds', adj: (d) => { s.rounds = clamp(s.rounds + d, 1, 20); } },
      { id: 'terrain', adj: (d) => { s.terrain = cycle(TERRAINS, s.terrain, d); } },
    ], [
      { id: 'walls', adj: (d) => { s.walls = cycle(WALLS, s.walls, d); } },
      { id: 'timer', adj: (d) => { s.timer = cycle(TIMERS, s.timer, d); } },
      { id: 'seed', text: true, get: () => s.seed, set: (v) => { s.seed = v; }, max: 12, adj: () => { s.seed = String(Math.floor(Math.random() * 100000)); } },
    ]];
    for (let i = 0; i < s.count; i++) {
      const p = s.players[i];
      const row = [
        { id: 'name', i, text: true, get: () => p.name, set: (v) => { p.name = v; }, max: 10 },
        { id: 'color', i, adj: (d) => {
          // Swap with whoever holds that colour so colours stay unique.
          const nc = (p.color + d + 8) % 8;
          const o = s.players.find((q) => q.color === nc);
          if (o) o.color = p.color;
          p.color = nc;
        } },
        { id: 'type', i, adj: () => { p.type = p.type === 'cpu' ? 'human' : 'cpu'; } },
        { id: 'team', i, adj: (d) => { p.team = cycle(TEAMS, p.team, d); } },
      ];
      if (p.type === 'cpu') {
        row.push({ id: 'preset', i, adj: (d) => {
          let j = PRESETS.findIndex((q) => q.name === presetName(p));
          j = j < 0 ? 0 : (j + d + PRESETS.length) % PRESETS.length;
          Object.assign(p, { int: PRESETS[j].int, skill: PRESETS[j].skill, agg: PRESETS[j].agg });
        } });
        for (const f of ['int', 'skill', 'agg']) row.push({ id: f, i, adj: (d) => { p[f] = ((p[f] - 1 + d + 5) % 5) + 1; } });
      }
      rows.push(row);
    }
    rows.push([{ id: 'start', ok: () => this.startMatch() }, { id: 'back', ok: () => { this.persist(); this.go('title'); } }]);
    return rows;
  }

  setupFocus() {
    const rows = this.setupRows();
    this.sr = clamp(this.sr ?? rows.length - 1, 0, rows.length - 1);
    this.sc = clamp(this.sc ?? 0, 0, rows[this.sr].length - 1);
    return rows[this.sr][this.sc];
  }

  openSetup() { this.go('setup'); this.sr = 99; this.sc = 0; this.fresh = true; }

  setupKey(k, raw, shift) {
    const f = this.setupFocus();
    const rows = this.setupRows();
    const moveTo = (r, c) => { this.sr = (r + rows.length) % rows.length; this.sc = c; this.fresh = true; this.snd.play('blip'); };
    if (k === 'Escape') { this.persist(); this.go('title'); return; }
    if (k === 'ArrowUp') return moveTo(this.sr - 1, this.sc);
    if (k === 'ArrowDown') return moveTo(this.sr + 1, this.sc);
    if (k === 'Tab') {
      const flat = rows.flatMap((r, ri) => r.map((_, ci) => [ri, ci]));
      const i = flat.findIndex(([r, c]) => r === this.sr && c === this.sc);
      return moveTo(...flat[(i + (shift ? -1 : 1) + flat.length) % flat.length]);
    }
    if (k === 'Enter') { this.snd.play('ok'); if (f.ok) f.ok(); else this.startMatch(); return; }
    if (f.text) {
      if (k === 'Backspace') { f.set(this.fresh ? '' : f.get().slice(0, -1)); this.fresh = false; return; }
      if (raw.length === 1 && /[a-z0-9 _\-.]/i.test(raw) && !(raw === ' ' && f.id === 'seed')) {
        const cur = this.fresh ? '' : f.get();
        if (cur.length < f.max) f.set(cur + raw);
        this.fresh = false;
        return;
      }
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const d = k === 'ArrowLeft' ? -1 : 1;
      return moveTo(this.sr, (this.sc + d + rows[this.sr].length) % rows[this.sr].length);
    }
    if (f.ok && k === ' ') { this.snd.play('ok'); f.ok(); return; }
    if (f.adj && (k === ' ' || k === '+' || k === '=' || k === ']' || k === 'PageUp')) { f.adj(1); this.snd.play('blip'); }
    if (f.adj && (k === '-' || k === '[' || k === 'PageDown')) { f.adj(-1); this.snd.play('blip'); }
  }

  drawSetup() {
    const g = this.g, s = this.setup;
    this.drawBack();
    g.panel(10, 8, 620, 462, C.blue, C.white, 'NEW BATTLE');
    const rows = this.setupRows();
    this.setupFocus();
    const cell = (r, c, x, y, w, label, col = C.white) => {
      const f = rows[r][c], on = r === this.sr && c === this.sc;
      g.rect(x, y - 4, w, 15, on ? C.green : C.black);
      if (on) g.box(x - 1, y - 5, w + 2, 17, C.yellow);
      const focus = () => { this.sr = r; this.sc = c; this.fresh = true; };
      if (f.adj && !f.text) {
        g.text('◄', x + 3, y, on ? C.white : C.gray);
        g.text('►', x + w - 8, y, on ? C.white : C.gray);
        g.text(label, x + w / 2, y, col, 1, 'c');
        this.button(x, y - 4, w, 15, (mx) => { focus(); f.adj(mx < x + w / 3 ? -1 : 1); this.snd.play('blip'); });
      } else {
        const cur = on && Math.floor(this.time * 3) % 2 ? '_' : '';
        g.text(label + cur, x + 5, y, col);
        this.button(x, y - 4, w, 15, () => { focus(); this.snd.play('blip'); });
      }
    };
    const opt = (r, c, x, name, val, w = 130) => { g.text(name, x, 30 + r * 24, C.yellow); cell(r, c, x + 50, 30 + r * 24, w, val); };
    opt(0, 0, 24, 'PLAYERS', s.count); opt(0, 1, 224, 'ROUNDS', s.rounds); opt(0, 2, 424, 'TERRAIN', TERRAIN_NAMES[s.terrain]);
    opt(1, 0, 24, 'WALLS', s.walls); opt(1, 1, 224, 'TIMER', s.timer ? `${s.timer} SEC` : 'OFF'); opt(1, 2, 424, 'SEED', s.seed, 100);
    this.btn('?', 580, 50, 24, () => rows[1][2].adj(), { h: 13 });

    const cols = [[24, 76, 'NAME'], [104, 70, 'COLOR'], [178, 58, 'TYPE'], [240, 36, 'TEAM'], [280, 110, 'CPU PRESET'], [394, 70, 'INTEL'], [468, 70, 'SKILL'], [542, 74, 'AGGRESSION']];
    for (const [x, w, n] of cols) g.text(n, x + w / 2, 84, C.lcyan, 1, 'c');
    g.rect(20, 95, 600, 1, C.lcyan);
    for (let i = 0; i < s.count; i++) {
      const p = s.players[i], y = 108 + i * 26, r = i + 2, pc = PCOL[p.color][0];
      const vals = [p.name, COLORS[p.color], p.type === 'cpu' ? 'CPU' : 'HUMAN', p.team, presetName(p), p.int, p.skill, p.agg];
      rows[r].forEach((_, c) => cell(r, c, cols[c][0], y, cols[c][1], String(vals[c]), c < 2 ? pc : c === 2 && p.type === 'human' ? C.yellow : C.white));
      if (p.type === 'human') g.text('Human player (hot-seat)', 290, y, C.lcyan);
    }
    const f = this.setupFocus();
    const tips = {
      count: 'Number of tanks in the battle (2-8).', rounds: 'Rounds in the match (1-20).', terrain: 'Battlefield shape. Islands have deadly water.',
      walls: 'What happens when a shell reaches the edge.', timer: 'Optional shot clock. Fires automatically at 0.',
      seed: 'Type a seed. Same seed = same maps, wind and CPU moves.', name: 'Type a new name for this player.', color: 'Tank colour.',
      type: 'Human (hot-seat) or computer.', team: 'Optional teams. "-" is free-for-all.', preset: 'Named CPU difficulty, from Tin Rookie to Warlord Prime.',
      int: 'Intelligence: 1 = wild shots, 5 = precise aim.', skill: 'Skill: 1 = random buys, 5 = smart shopping and weapons.',
      agg: 'Aggression: 1 = nearest target, 5 = hunts leaders and grudges.', start: 'Begin the match!', back: 'Return to the title screen.',
    };
    g.rect(20, 322, 600, 1, C.lcyan);
    g.text(tips[f.id], 320, 334, C.white, 1, 'c');
    g.text('ARROWS move   SPACE / + / - change   Type to edit   ENTER start   ESC back', 320, 352, C.lcyan, 1, 'c');
    const last = rows.length - 1;
    [['START BATTLE', 170, 180], ['BACK', 370, 100]].forEach(([label, x, w], c) => {
      const on = this.sr === last && this.sc === c;
      this.btn(label, x, 380, w, () => { this.snd.play('ok'); rows[last][c].ok(); }, { on, h: 24 });
      if (on) g.box(x - 2, 378, w + 4, 28, C.yellow);
    });
    g.text('Press ENTER anywhere on this screen to start', 320, 424, C.white, 1, 'c');
    this.btn('? HELP', 540, 440, 70, () => this.openHelp());
  }

  // ---------- shop ----------
  shopKey(k) {
    const n = SHOP.length + 1;
    if (k === 'ArrowUp') { this.sel = (this.sel + n - 1) % n; this.snd.play('blip'); }
    else if (k === 'ArrowDown') { this.sel = (this.sel + 1) % n; this.snd.play('blip'); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Tab') {
      if (this.sel === n - 1) this.sel = 0;
      else if (this.sel < 13) this.sel = Math.min(n - 2, this.sel + 13);
      else this.sel -= 13;
      this.snd.play('blip');
    } else if (k === 'Enter' || k === ' ' || k === 'b') { if (this.sel === n - 1) this.leaveShop(); else this.shopBuy(); }
    else if (k === 'x' || k === 'Backspace' || k === 'Delete') this.shopSell();
    else if (k === 'Escape' || k === 'n' || k === 'End') { if (k === 'End') this.sel = n - 1; else this.leaveShop(); }
  }
  leaveShop() { this.snd.play('ok'); this.nextShopper(); }
  shopBuy() {
    const it = SHOP[this.sel];
    if (!it) return;
    if (this.match.buy(this.shopper, it.id)) { this.stats.buys++; this.shopMsg = `Bought ${it.qty} x ${it.name}`; this.snd.play('buy'); }
    else { this.shopMsg = this.shopper.money < it.price ? 'Not enough money!' : 'Inventory full!'; this.snd.play('no'); }
  }
  shopSell() {
    const it = SHOP[this.sel];
    if (!it) return;
    if (this.match.sell(this.shopper, it.id)) { this.shopMsg = `Sold ${it.qty} x ${it.name} for ${money(Math.floor(it.price / 2))}`; this.snd.play('buy'); }
    else { this.shopMsg = `Need ${it.qty} to sell a bundle`; this.snd.play('no'); }
  }

  drawShop() {
    const g = this.g, p = this.shopper;
    g.clear(C.dgray);
    for (let y = 0; y < SH; y += 2) for (let x = (y / 2) % 2 ? 0 : 2; x < SW; x += 4) g.px(x, y, C.black);
    g.rect(0, 0, SW, 14, C.gray);
    g.text(`ARMS DEPOT  -  after round ${this.match.round} of ${this.match.rounds}`, 8, 4, C.black);
    g.text(money(p.money), 632, 4, C.red, 1, 'r');
    g.panel(10, 22, 620, 34, C.black, C.gray);
    g.text(`${p.name}, choose your arms`, 24, 35, PCOL[p.color][0]);
    g.text(`CASH ${money(p.money)}`, 616, 32, C.lgreen, 2, 'r');

    const list = (from, to, x, title) => {
      g.panel(x, 66, 306, 236, C.blue, C.white, title);
      g.text('ITEM', x + 14, 80, C.lcyan); g.text('QTY', x + 170, 80, C.lcyan, 1, 'r'); g.text('PRICE', x + 230, 80, C.lcyan, 1, 'r'); g.text('OWN', x + 290, 80, C.lcyan, 1, 'r');
      for (let i = from; i < to; i++) {
        const it = SHOP[i], y = 96 + (i - from) * 15, on = this.sel === i;
        const col = on ? C.white : p.money >= it.price ? C.yellow : C.gray;
        if (on) g.rect(x + 8, y - 4, 290, 14, C.green);
        g.text(it.name, x + 14, y, col);
        g.text(it.qty, x + 170, y, col, 1, 'r');
        g.text(money(it.price), x + 230, y, col, 1, 'r');
        const own = p.inv[it.id] || 0;
        g.text(own || '-', x + 290, y, own ? C.lgreen : col, 1, 'r');
        this.button(x + 8, y - 4, 290, 14, () => { if (this.sel === i) this.shopBuy(); else { this.sel = i; this.snd.play('blip'); } });
      }
    };
    list(0, 13, 10, 'WEAPONS');
    list(13, SHOP.length, 324, 'DEFENSE & UTILITY');
    if (p.shield) g.text(`Active: ${BY_ID[p.shield.id].name}${p.shield.deflect ? '' : ` (${p.shield.hp})`}`, 338, 250, C.lcyan);
    if (this.match.isLastRound) g.text('Final round over - last chance to shop!', 338, 270, C.lmag);
    else g.text(`${this.match.rounds - this.match.round} round(s) left`, 338, 270, C.white);

    g.panel(10, 312, 620, 70, C.black, C.gray, 'INFO');
    const it = SHOP[this.sel];
    if (it) {
      g.text(it.name, 24, 326, C.yellow, 2);
      g.text(it.desc, 24, 348, C.white);
      if (it.kind) g.text(`Blast ${it.radius}   Damage ${it.damage}${it.count && it.kind !== 'napalm' ? ` x${it.count}` : ''}${it.kind === 'napalm' ? '/tick' : ''}`, 24, 362, C.lcyan);
    } else g.text(this.match.isLastRound ? 'On to the final scoreboard' : 'Ready for the next round', 24, 340, C.yellow);
    g.text(this.shopMsg, 616, 362, C.lgreen, 1, 'r');

    this.btn('BUY (ENTER)', 20, 396, 120, () => this.shopBuy(), { h: 22, dis: !it });
    this.btn('SELL 50% (X)', 150, 396, 120, () => this.shopSell(), { h: 22, dis: !it });
    const doneOn = this.sel === SHOP.length;
    this.btn(this.queue.some((q) => q.type === 'human') ? 'DONE - NEXT (N)' : 'DONE (N)', 440, 396, 180, () => this.leaveShop(), { on: doneOn, h: 22 });
    if (doneOn) g.box(438, 394, 184, 26, C.white);
    const logY = 430;
    this.cpuLog.slice(-3).forEach((l, i) => g.text(`${l.p.name} bought ${l.bought.length} item(s)`, 20 + i * 200, logY, C.white));
    g.rect(0, SH - 14, SW, 14, C.gray);
    g.text('ARROWS select  ENTER buy  X sell  N/ESC done  H help  Click twice to buy', 320, SH - 10, C.black, 1, 'c');
  }

  // ---------- drawing ----------
  drawBack() {
    this.backdrop.draw(this.g, { names: false });
    this.g.rect(0, 0, SW, TOP, this.backdrop.sky[0]);
    this.g.rect(0, TOP + 400, SW, SH - TOP - 400, C.black);
  }

  closeSettings() { this.persist(); if (this.settingsBack) { this.screen = this.settingsBack; this.overlay = { k: 'menu', sel: 0 }; this.settingsBack = null; } else this.go('title', 1); }

  render() {
    this.buttons = [];
    this.activeMenu = null;
    switch (this.screen) {
      case 'title': this.drawTitle(); break;
      case 'setup': this.drawSetup(); break;
      case 'settings': this.drawSettings(); break;
      case 'battle': this.drawBattle(); break;
      case 'roundEnd': this.drawRoundEnd(); break;
      case 'shop': this.drawShop(); break;
      case 'final': this.drawFinal(); break;
      default: break;
    }
    if (this.overlay) { this.buttons = []; this.activeMenu = null; this.drawOverlay(); }
  }

  drawTitle() {
    const g = this.g;
    this.drawBack();
    const title = 'TANK WARS';
    for (let i = 6; i > 0; i--) g.text(title, 320 + i, 40 + i, i > 3 ? C.black : C.red, 8, 'c');
    g.text(title, 320, 40, C.yellow, 8, 'c');
    g.stext('E V O L U T I O N', 320, 112, C.white, 3, 'c');
    g.stext('- 1990s EDITION -', 320, 142, C.lcyan, 1, 'c');
    g.panel(210, 170, 220, 100, C.blue, C.white, 'MAIN MENU');
    this.menu([
      { label: 'NEW GAME', ok: () => this.openSetup() },
      { label: 'SETTINGS', ok: () => this.go('settings') },
      { label: 'HOW TO PLAY (H)', ok: () => this.openHelp() },
      { label: 'QUIT', ok: () => this.quit() },
    ], 230, 188, 180);
    g.text('↑↓ choose   ENTER select   F full screen   H help', 320, 458, C.gray, 1, 'c');
  }

  drawSettings() {
    const g = this.g, s = this.settings;
    this.drawBack();
    g.panel(150, 120, 340, 190, C.blue, C.white, 'SETTINGS');
    const tog = (k) => () => { s[k] = !s[k]; this.applySettings(); };
    this.menu([
      { label: 'VOLUME', val: s.volume, adj: (d) => { s.volume = clamp(s.volume + d, 0, 10); this.applySettings(); } },
      { label: 'MENU MUSIC', val: s.music ? 'ON' : 'OFF', adj: tog('music') },
      { label: 'CPU SPEED', val: `${s.speed}X`, adj: (d) => { s.speed = cycle([1, 2, 4, 8], s.speed, d); } },
      { label: 'TANK NAMES', val: s.names ? 'ON' : 'OFF', adj: tog('names') },
      { label: 'KEY LEGEND', val: s.legend ? 'FULL' : 'SMALL', adj: tog('legend') },
      { label: 'FULL SCREEN', val: 'F', adj: () => this.toggleFull() },
      { label: 'RESET SETUP', ok: () => { this.setup = defaultSetup(); this.persist(); } },
      { label: 'DONE', ok: () => this.closeSettings() },
    ], 170, 142, 300);
  }

  drawBattle() {
    const g = this.g, b = this.b, t = b.tank, pc = PCOL[t.p.color][0];
    this.view.draw(g, { names: this.settings.names, drag: this.drag });
    const human = this.humanTurn;

    // HUD
    g.rect(0, 0, SW, TOP, PANEL);
    g.rect(0, TOP - 1, SW, 1, pc);
    g.rect(0, 0, 4, TOP - 1, pc);
    g.text(t.name, 10, 5, pc, 2);
    g.text(t.p.type === 'cpu' ? 'CPU' : 'YOUR TURN', 10, 23, t.p.type === 'cpu' ? C.gray : C.yellow);
    g.text(money(t.p.money), 10, 33, C.lgreen);

    const stat = (x, label, val, dn, up) => {
      g.text(label, x + 30, 4, C.gray, 1, 'c');
      g.text(val, x + 30, 15, C.white, 2, 'c');
      if (human) {
        this.btn('-', x, 31, 28, () => { this.adjust(dn, false); this.snd.play('tick'); }, { h: 10 });
        this.btn('+', x + 32, 31, 28, () => { this.adjust(up, false); this.snd.play('tick'); }, { h: 10 });
      }
    };
    stat(140, 'ANGLE', `${fmt(t.angle)}°`, 'ArrowRight', 'ArrowLeft');
    stat(212, 'POWER', fmt(t.power), 'ArrowDown', 'ArrowUp');

    const w = BY_ID[b.phase === 'flight' && b.lastShot && b.lastShot.tank === t.id ? b.lastShot.weapon : t.weapon];
    const ammo = b.ammo(t, w.id);
    g.text('WEAPON', 290, 4, C.gray);
    g.rect(288, 13, 130, 14, PANEL2);
    g.text(w.name, 353, 17, C.yellow, 1, 'c');
    if (human) { g.text('◄', 291, 17, C.white); g.text('►', 410, 17, C.white); this.button(288, 13, 130, 14, () => this.openWeapons()); }
    g.text(`AMMO ${ammo === Infinity ? '∞' : ammo}`, 290, 32, C.white);
    g.text(`FUEL ${b.totalFuel(t)}`, 416, 32, C.lcyan, 1, 'r');

    g.text(`HP ${t.hp}`, 430, 4, t.hp > 50 ? C.lgreen : t.hp > 25 ? C.yellow : C.lred);
    g.rect(430, 14, 80, 5, C.black); g.rect(430, 14, t.hp * 0.8, 5, t.hp > 50 ? C.lgreen : t.hp > 25 ? C.yellow : C.lred);
    const sh = t.shield ? (t.shield.deflect ? 'DEFLECTOR' : `SHIELD ${t.shield.hp}`) : 'NO SHIELD';
    g.text(sh, 430, 23, t.shield ? C.lcyan : C.dgray);
    g.text(`CHUTE ${b.ammo(t, 'chute')}`, 430, 33, C.gray);

    // Wind
    g.rect(520, 2, 118, 40, C.black);
    const wnd = b.wind;
    g.text(`WIND ${Math.abs(wnd)}`, 579, 5, C.white, 1, 'c');
    if (wnd === 0) g.text('CALM', 579, 17, C.gray, 1, 'c');
    else {
      const len = 8 + Math.abs(wnd) * 4, d = Math.sign(wnd), x0 = 579 - (d * len) / 2, x1 = 579 + (d * len) / 2;
      const wc = Math.abs(wnd) > 6 ? C.lred : Math.abs(wnd) > 3 ? C.yellow : C.lcyan;
      g.rect(Math.min(x0, x1), 19, len, 3, wc);
      for (let i = 0; i < 6; i++) g.rect(x1 - d * i, 20 - i, 1, i * 2 + 1, wc);
    }
    g.text(`${this.match.round}/${this.match.rounds} ${b.walls}`, 579, 32, C.gray, 1, 'c');

    // In-field overlays
    if (this.match.setup.timer && human) g.stext(String(Math.ceil(this.timer)), 320, TOP + 6, this.timer < 5 ? C.lred : C.white, 2, 'c');
    this.msgs.forEach((m, i) => g.stext(m.s, 8, TOP + 8 + i * 11 + (this.match.setup.timer ? 18 : 0), m.c));
    if (this.banner) {
      g.stext(this.banner.s, 320, 150, C.yellow, 4, 'c');
      g.stext(this.banner.sub, 320, 188, C.white, 1, 'c');
    } else if (human && this.b.turn <= b.tanks.length && this.match.round === 1 && !this.stats.humanShots) {
      { g.rect(130, 112, 380, 30, C.black); g.box(130, 112, 380, 30, C.yellow); g.text('←→ aim  ↑↓ power  SPACE fire', 320, 120, C.white, 2, 'c'); }
    }
    if (b.over) g.stext(b.winners.length ? `${b.winners.map((x) => x.name).join(' & ')} WINS!` : 'DRAW!', 320, 160, C.yellow, 3, 'c');

    // Action bar + legend
    const y0 = TOP + 400;
    g.rect(0, y0, SW, SH - y0, PANEL);
    if (human) {
      const items = [
        ['FIRE', 44, () => this.doFire()], ['◄WPN', 36, () => this.doCycle(-1)], ['WPN►', 36, () => this.doCycle(1)],
        ['◄MOVE', 42, () => { b.move(-1); this.held.set('a', { t: 0, acc: 0 }); }], ['MOVE►', 42, () => { b.move(1); this.held.set('d', { t: 0, acc: 0 }); }],
        [`SHIELD ${['shield1', 'shield2', 'shield3', 'deflector'].reduce((n, i) => n + b.ammo(t, i), 0)}`, 62, () => this.doShield()],
        [`TRACER ${b.ammo(t, 'tracer')}`, 62, () => this.doTracer()],
      ];
      let x = 4;
      for (const [l, bw, fn] of items) { this.btn(l, x, y0 + 3, bw, fn, { on: l === 'FIRE', h: 12 }); x += bw + 4; }
    } else {
      g.text(b.phase === 'aim' && t.p.type === 'cpu' ? `${t.name} (${presetName(t.p)}) is aiming...` : '', 8, y0 + 6, pc);
    }
    this.btn(`${this.settings.speed}X`, 470, y0 + 3, 26, () => { this.settings.speed = cycle([1, 2, 4, 8], this.settings.speed, 1); }, { h: 12 });
    this.btn('II', 500, y0 + 3, 20, () => { this.overlay = { k: 'pause' }; }, { h: 12 });
    this.btn('HELP', 524, y0 + 3, 34, () => this.openHelp(), { h: 12 });
    this.btn('MENU', 562, y0 + 3, 34, () => this.openMenu(), { h: 12 });
    this.btn(this.settings.legend ? '▼' : '▲', 600, y0 + 3, 34, () => { this.settings.legend = !this.settings.legend; this.persist(); }, { h: 12 });

    const keys = this.settings.legend
      ? [['←→', 'Aim'], ['↑↓', 'Pow'], ['SHIFT', 'Fine'], ['SPC', 'Fire'], ['TAB/QE', 'Wpn'], ['AD', 'Move'], ['S', 'Shield'], ['T', 'Trace'], ['P', 'Pause'], ['ESC', 'Menu'], ['H', 'Help']]
      : [['H', 'Help'], ['L', 'Keys']];
    let x = 6;
    for (const [k, l] of keys) {
      x += g.text(k, x, y0 + 23, C.yellow) + 3;
      x += g.text(l, x, y0 + 23, C.gray) + 8;
    }
  }

  scoreTable(y, showRound) {
    const g = this.g;
    const cols = [[106, '#'], [124, 'PLAYER'], [330, 'WINS'], [380, 'KILLS'], [455, showRound ? 'ROUND' : 'DAMAGE'], [532, showRound ? 'CASH' : 'EARNED']];
    cols.forEach(([x, l], i) => g.text(l, x, y, C.lcyan, 1, i < 2 ? 'l' : 'r'));
    this.match.standings().forEach((p, i) => {
      const yy = y + 16 + i * 16;
      g.text(i + 1, 106, yy, C.white);
      g.text(p.name + (p.team !== '-' ? ` [${p.team}]` : ''), 124, yy, PCOL[p.color][0]);
      g.text(p.type === 'cpu' ? presetName(p) : 'Human', 212, yy, C.lcyan);
      g.text(p.wins, 330, yy, C.yellow, 1, 'r');
      g.text(p.kills, 380, yy, C.white, 1, 'r');
      g.text(showRound ? `${p.roundEarned >= 0 ? '+' : '-'}$${Math.abs(p.roundEarned)}` : p.damage, 455, yy, C.white, 1, 'r');
      g.text(money(showRound ? p.money : p.earned), 532, yy, C.lgreen, 1, 'r');
    });
  }

  drawRoundEnd() {
    const g = this.g, m = this.match, w = m.lastWinners;
    this.view.draw(g, { names: false });
    g.rect(0, 0, SW, TOP, this.view.sky[0]); g.rect(0, TOP + 400, SW, 40, C.black);
    g.panel(90, 90, 460, 290, C.blue, C.white, `ROUND ${m.round} OF ${m.rounds}`);
    const head = w.length ? (w.length > 1 ? `TEAM ${w[0].team} WINS` : `${w[0].name} WINS!`) : 'NO SURVIVORS';
    g.stext(head, 320, 110, w.length ? PCOL[w[0].color][0] : C.white, 3, 'c');
    g.text('Earnings include interest on savings', 320, 142, C.white, 1, 'c');
    this.scoreTable(162, true);
    this.btn('CONTINUE TO SHOP (ENTER)', 220, 340, 200, () => { this.snd.play('ok'); this.openShop(); }, { on: true, h: 22 });
  }

  drawFinal() {
    const g = this.g, st = this.match.standings(), w = st[0];
    this.drawBack();
    g.panel(90, 50, 460, 380, C.blue, C.white, 'FINAL SCOREBOARD');
    g.stext('CHAMPION', 320, 70, FIRE.at(((this.time * 2) % 1) * 0.5), 2, 'c');
    g.stext(w.name, 320, 94, PCOL[w.color][0], 5, 'c');
    g.text(`${w.wins} round win${w.wins === 1 ? '' : 's'}  -  ${money(w.earned)} earned`, 320, 140, C.white, 1, 'c');
    this.scoreTable(166, false);
    g.text(`Seed: ${this.match.seed}`, 320, 320, C.white, 1, 'c');
    this.menu([
      { label: 'REMATCH', ok: () => this.startMatch() },
      { label: 'NEW SETUP', ok: () => this.openSetup() },
      { label: 'MAIN MENU', ok: () => this.go('title') },
    ], 230, 350, 180);
  }

  drawOverlay() {
    const g = this.g, o = this.overlay;
    g.shade(0, 0, SW, SH);
    if (o.k === 'help') {
      const pg = HELP[o.page];
      g.panel(40, 50, 560, 380, C.blue, C.white, `HELP ${o.page + 1}/${HELP.length}`);
      g.text(pg.title, 320, 68, C.yellow, 2, 'c');
      pg.lines.forEach((l, i) => g.text(l, 64, 98 + i * 14, C.white));
      this.btn('◄ PREV', 60, 398, 80, () => this.helpPage(-1), { h: 18 });
      this.btn('CLOSE (H)', 270, 398, 100, () => { this.overlay = o.back; }, { h: 18, on: true });
      this.btn('NEXT ►', 500, 398, 80, () => this.helpPage(1), { h: 18 });
    } else if (o.k === 'pause') {
      g.panel(220, 190, 200, 80, C.blue, C.white, 'PAUSED');
      g.text('PAUSED', 320, 210, C.yellow, 3, 'c');
      g.text('Press P to resume', 320, 248, C.white, 1, 'c');
      this.button(0, 0, SW, SH, () => { this.overlay = null; });
    } else if (o.k === 'bye') {
      g.clear(C.black);
      g.text('Thanks for playing. You can close this window.', 20, 20, C.gray);
      g.text('C:\\>', 20, 40, C.gray);
      this.button(0, 0, SW, SH, () => { this.overlay = null; });
    } else if (o.k === 'menu') {
      g.panel(210, 150, 220, 130, C.blue, C.white, 'GAME MENU');
      this.menu([
        { label: 'RESUME', ok: () => { this.overlay = null; } },
        { label: 'HELP', ok: () => this.openHelp() },
        { label: 'SETTINGS', ok: () => { this.settingsBack = this.screen; this.overlay = null; this.go('settings'); } },
        { label: 'ABANDON MATCH', ok: () => { this.overlay = null; this.go('title'); } },
        { label: 'QUIT GAME', ok: () => { this.overlay = null; this.quit(); } },
      ], 230, 172, 180, 'sel', o);
    } else if (o.k === 'weapons') {
      const t = this.b.tank, list = this.b.weaponsOf(t);
      const h = list.length * 18 + 50;
      const y = Math.max(50, 240 - h / 2);
      g.panel(170, y, 300, h, C.blue, C.white, 'CHOOSE WEAPON');
      this.menu(list.map((w) => ({ label: `${w.name}  (${w.id === 'shell' ? '∞' : this.b.ammo(t, w.id)})`, ok: () => { this.b.setWeapon(w.id); this.overlay = null; } })), 185, y + 20, 270, 'sel', o);
      g.text(list.length === 1 ? 'Buy more weapons in the shop' : list[o.sel].desc, 320, y + h - 20, C.lcyan, 1, 'c');
    }
  }
}
