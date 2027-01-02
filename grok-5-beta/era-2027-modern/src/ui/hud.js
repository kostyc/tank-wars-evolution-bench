import { h, money, icon, kbd } from './dom.js';
import { WEAPON, ITEM, SHIELD_ORDER, WALL_NAMES, TERRAIN_NAMES, MARKERS, WORLD } from '../core/config.js';
import { playerColor, showMarkers } from './screens.js';

const setText = (el, v) => { v = String(v); if (el._t !== v) { el._t = v; el.textContent = v; } };

export class Hud {
  constructor(app) {
    this.app = app;
    const act = (label, key, fn, cls = '') => h('button', { class: `hbtn ${cls}`, tabindex: '-1', onmousedown: (e) => e.preventDefault(), onclick: fn }, label, key && kbd(key));
    const hold = (label, code) => h('button', {
      class: 'hbtn hold', tabindex: '-1',
      onpointerdown: (e) => { e.preventDefault(); app.keys.add(code); const n = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[code]; if (n) app.nudge(...n, e.shiftKey); }, onpointerup: () => app.keys.delete(code), onpointerleave: () => app.keys.delete(code),
    }, label);

    this.labels = h('div', { class: 'labels' });
    this.floaters = h('div', { class: 'floaters' });
    this.roundEl = h('div', { class: 'round' });
    this.envEl = h('div', { class: 'envinfo' });
    this.windArrow = h('div', { class: 'wind-arrow', html: '<svg viewBox="0 0 60 20"><path d="M4 10h48M42 3l10 7-10 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
    this.windVal = h('div', { class: 'wind-val' });
    this.windBars = h('div', { class: 'wind-bars' }, Array.from({ length: 10 }, () => h('i')));
    this.timerEl = h('div', { class: 'timer' });
    this.board = h('div', { class: 'board glass' });
    this.feed = h('div', { class: 'feed' });
    this.banner = h('div', { class: 'banner' });

    this.who = h('div', { class: 'who-name' });
    this.cash = h('div', { class: 'who-cash' });
    this.hpFill = h('i'); this.hpText = h('span');
    this.shFill = h('i'); this.shText = h('span');
    this.fuelFill = h('i'); this.fuelText = h('span');
    this.wIcon = h('div', { class: 'w-icon' }); this.wName = h('div', { class: 'w-name' }); this.wAmmo = h('div', { class: 'w-ammo' });
    this.angleEl = h('b'); this.powerEl = h('b'); this.powerFill = h('i');
    this.needle = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    const dial = h('div', { class: 'dial', html: '<svg viewBox="0 0 100 56"><path d="M8 52a42 42 0 0 1 84 0" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="4"/></svg>' });
    Object.entries({ x1: 50, y1: 52, x2: 50, y2: 12, stroke: 'currentColor', 'stroke-width': 5, 'stroke-linecap': 'round' }).forEach(([k, v]) => this.needle.setAttribute(k, v));
    dial.firstChild.append(this.needle);

    this.shieldBtn = act(h('span', {}, 'Shield'), 'S', () => app.action('shield'));
    this.tracerBtn = act(h('span', {}, 'Tracer'), 'T', () => app.action('tracer'));
    this.fireBtn = act('FIRE', 'Space', () => app.action('fire'), 'fire');
    this.status = h('div', { class: 'status' });
    this.strip = h('div', { class: 'wstrip' });

    const gauge = (cls, fill, text, label) => h('div', { class: `gauge ${cls}` }, h('label', {}, label), h('div', { class: 'bar' }, fill), text);
    this.console = h('div', { class: 'console glass' },
      h('div', { class: 'c-who' }, this.who, this.cash, gauge('hp', this.hpFill, this.hpText, 'HP'), gauge('sh', this.shFill, this.shText, 'SH'), gauge('fu', this.fuelFill, this.fuelText, 'FUEL')),
      h('div', { class: 'c-weapon' }, act('‹', 'Q', () => app.action('prev'), 'sq'), h('div', { class: 'w-main' }, this.wIcon, h('div', {}, this.wName, this.wAmmo)), act('›', 'E', () => app.action('next'), 'sq')),
      h('div', { class: 'c-aim' }, dial,
        h('div', { class: 'readout' }, h('label', {}, 'ANGLE'), h('div', {}, hold('‹', 'ArrowLeft'), this.angleEl, hold('›', 'ArrowRight'))),
        h('div', { class: 'readout' }, h('label', {}, 'POWER'), h('div', {}, hold('−', 'ArrowDown'), this.powerEl, hold('+', 'ArrowUp')), h('div', { class: 'bar pw' }, this.powerFill))),
      h('div', { class: 'c-actions' },
        h('div', { class: 'row' }, hold('◀ A', 'KeyA'), hold('D ▶', 'KeyD'), this.shieldBtn, this.tracerBtn),
        this.fireBtn, this.status));

    const L = [['←→', 'Angle'], ['↑↓', 'Power'], ['Shift', 'Fine'], ['Space', 'Fire'], ['Q/E/Tab', 'Weapon'], ['A/D', 'Move'], ['S', 'Shield'], ['T', 'Tracer'], ['R', 'Replay'], ['P', 'Pause'], ['H', 'Help'], ['Esc', 'Menu']];
    this.legend = h('div', { class: 'legend glass' },
      h('button', { class: 'legend-toggle', tabindex: '-1', onmousedown: (e) => e.preventDefault(), onclick: () => app.action('legend') }, 'Keys ', kbd('L')),
      h('div', { class: 'legend-items' }, L.map(([k, v]) => h('span', {}, kbd(k), v))));

    this.top = h('div', { class: 'topbar' },
      h('div', { class: 'glass tl' }, this.roundEl, this.envEl),
      h('div', { class: 'glass wind' }, h('label', {}, 'WIND'), this.windArrow, this.windVal, this.windBars),
      h('div', { class: 'tr' }, this.timerEl, act('❚❚', 'P', () => app.action('pause')), act('?', 'H', () => app.action('help')), act('☰', 'Esc', () => app.action('menu'))));
    this.bottom = h('div', { class: 'bottom' }, this.strip, this.console);
    this.replayEl = h('div', { class: 'replay' }, h('div', { class: 'lb top-lb' }, h('span', { class: 'rec' }, '● REPLAY'), (this.replayText = h('span'))), h('div', { class: 'lb bot-lb' }, kbd('Space'), ' skip'));
    this.flashEl = h('div', { class: 'flash' });
    this.pausedEl = h('div', { class: 'paused' }, h('h2', {}, 'Paused'), h('p', {}, 'Press ', kbd('P'), ' to resume'));
    this.root = h('div', { class: 'hud hidden' }, this.labels, this.floaters, this.flashEl, this.top, this.board, this.feed, this.banner, (this.dock = h('div', { class: 'dock' }, this.bottom, this.legend)), this.replayEl, this.pausedEl);
  }

  bind(m) {
    this.m = m; this.cache = {};
    this.floats = []; this.floaters.replaceChildren(); this.feed.replaceChildren();
    this.tags = m.players.map((p) => {
      const fill = h('i'), sh = h('i', { class: 'tsh' });
      const el = h('div', { class: 'tlabel', style: `--pc:${playerColor(this.app, p)}` }, h('span', {}, showMarkers(this.app) ? `${MARKERS[p.color]} ` : '', p.name), h('div', { class: 'tbar' }, fill), sh);
      return { el, fill, sh };
    });
    this.labels.replaceChildren(...this.tags.map((t) => t.el));
    this.rows = m.players.map((p) => {
      const wins = h('b'), hp = h('i');
      const el = h('div', { class: 'brow', style: `--pc:${playerColor(this.app, p)}` }, h('span', { class: 'bname' }, showMarkers(this.app) ? `${MARKERS[p.color]} ` : '', p.name), h('div', { class: 'tbar' }, hp), wins);
      return { el, wins, hp };
    });
    this.board.replaceChildren(...this.rows.map((r) => r.el));
  }

  show(on) { this.root.classList.toggle('hidden', !on); }

  announce(title, sub = '', color = '#fff') {
    this.banner.replaceChildren(h('div', { class: 'banner-in', style: `--pc:${color}` }, h('div', { class: 'b-title' }, title), sub && h('div', { class: 'b-sub' }, sub)));
  }

  log(...parts) {
    const el = h('div', { class: 'feed-item glass' }, ...parts);
    this.feed.prepend(el);
    while (this.feed.children.length > 5) this.feed.lastChild.remove();
    setTimeout(() => el.remove(), 6000);
  }

  name(id) { const p = this.m.players[id]; return h('b', { style: `color:${playerColor(this.app, p)}` }, p.name); }

  float(x, y, text, cls = '') {
    const el = h('div', { class: `floater ${cls}` }, text);
    this.floaters.append(el);
    this.floats.push({ el, x: x + (Math.random() - 0.5) * 16, y: y + 30, t: 0 });
  }

  update(dt, view) {
    const app = this.app, m = view, r = app.renderer;
    if (!m || !this.tags) return;
    const replay = !!app.replay;
    this.root.classList.toggle('in-replay', replay);
    this.root.classList.toggle('is-paused', app.paused);
    this.root.classList.toggle('between', !replay && m.phase !== 'aim' && m.phase !== 'flight');
    this.legend.classList.toggle('collapsed', !app.settings.legend);
    r.lift = Math.max(0, this.dock.offsetHeight / r.h - 0.24) * 0.3;
    this.flashEl.style.opacity = r.post ? 0 : Math.min(1, r.flash);

    for (let i = 0; i < m.tanks.length; i++) {
      const t = m.tanks[i], g = this.tags[i];
      const s = r.project(t.x, t.y + 40);
      const vis = t.alive && s.vis;
      g.el.style.display = vis ? '' : 'none';
      if (vis) {
        g.el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(-50%,-100%)`;
        g.el.classList.toggle('active', t === m.tank);
        g.fill.style.width = `${t.hp}%`;
        g.sh.style.width = t.shield ? `${t.shield.max ? (t.shield.hp / t.shield.max) * 100 : 100}%` : '0';
      }
      const row = this.rows[i];
      row.hp.style.width = `${t.hp}%`; setText(row.wins, m.players[i].wins);
      row.el.classList.toggle('dead', !t.alive); row.el.classList.toggle('active', t === m.tank);
    }
    this.floats = this.floats.filter((f) => {
      f.t += dt;
      if (f.t > 1.4) { f.el.remove(); return false; }
      const s = r.project(f.x, f.y + f.t * 30);
      f.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;
      f.el.style.opacity = Math.min(1, (1.4 - f.t) * 2.5);
      return true;
    });

    setText(this.roundEl, `ROUND ${m.round} / ${m.setup.rounds}`);
    setText(this.envEl, `${TERRAIN_NAMES[m.terrain.type] || ''} · ${WALL_NAMES[m.walls]} walls`);
    const w = m.wind, aw = Math.abs(w);
    setText(this.windVal, aw < 0.05 ? 'Calm' : aw.toFixed(1));
    this.windArrow.style.transform = `scaleX(${w < 0 ? -1 : 1}) scale(${0.6 + (aw / WORLD.windMax) * 0.5})`;
    this.windArrow.style.color = aw > 6.5 ? '#ff7a59' : aw > 3.5 ? '#ffc857' : '#8fe3ff';
    [...this.windBars.children].forEach((b, i) => b.classList.toggle('on', i < Math.round(aw)));

    const p = m.player, t = m.tank;
    const human = p.type === 'human';
    const timing = m.setup.timer && human && m.phase === 'aim';
    this.timerEl.style.display = timing ? '' : 'none';
    if (timing) { setText(this.timerEl, Math.ceil(m.turnClock)); this.timerEl.classList.toggle('low', m.turnClock < 5.5); }

    if (this.cache.who !== p.id) { this.cache.who = p.id; this.console.style.setProperty('--pc', playerColor(app, p)); setText(this.who, (showMarkers(app) ? `${MARKERS[p.color]} ` : '') + p.name); }
    setText(this.cash, money(p.money));
    this.hpFill.style.width = `${t.hp}%`; setText(this.hpText, Math.ceil(t.hp));
    this.hpFill.style.background = t.hp > 60 ? '#5ee08a' : t.hp > 30 ? '#ffc857' : '#ff5a5a';
    const sh = t.shield;
    this.shFill.style.width = sh ? `${sh.max ? (sh.hp / sh.max) * 100 : 100}%` : '0';
    setText(this.shText, sh ? (sh.max ? Math.ceil(sh.hp) : 'DEF') : t.auto ? 'AUTO' : '–');
    this.fuelFill.style.width = `${Math.min(100, (p.fuel / 240) * 100)}%`; setText(this.fuelText, Math.floor(p.fuel));

    const wid = m.phase === 'flight' && m.shot && m.shot.weapon !== 'tracer' ? m.shot.weapon : p.weapon;
    if (this.cache.wid !== wid) { this.cache.wid = wid; this.wIcon.replaceChildren(icon(wid)); setText(this.wName, WEAPON[wid].name); }
    const ammo = m.ammo(p, wid);
    setText(this.wAmmo, ammo === Infinity ? '∞ unlimited' : `${ammo} left`);
    setText(this.angleEl, `${p.angle.toFixed(1)}°`); setText(this.powerEl, p.power.toFixed(1));
    this.powerFill.style.width = `${p.power}%`;
    const a = (p.angle * Math.PI) / 180;
    this.needle.setAttribute('x2', 50 + Math.cos(a) * 40); this.needle.setAttribute('y2', 52 - Math.sin(a) * 40);

    const can = app.canControl();
    this.console.classList.toggle('locked', !can);
    const nShield = SHIELD_ORDER.reduce((n, s) => n + (p.inv[s] || 0), 0);
    setText(this.shieldBtn.firstChild, `Shield ${nShield}`); this.shieldBtn.disabled = !can || !nShield || m.shieldsRaised > 0;
    this.shieldBtn.title = nShield ? ITEM[m.bestShield(p)].name : 'No shields';
    setText(this.tracerBtn.firstChild, `Tracer ${p.inv.tracer || 0}`); this.tracerBtn.disabled = !can || !p.inv.tracer;
    this.fireBtn.disabled = !can;
    setText(this.status, m.phase === 'flight' ? 'Shot in flight…' : !human ? 'CPU is aiming…' : t.buried ? 'Buried! Fire to dig out.' : 'Your move');

    const owned = human ? m.ownedWeapons(p) : [];
    const key = owned.map((o) => o.id + m.ammo(p, o.id)).join() + p.weapon + p.id;
    if (key !== this.cache.strip) {
      this.cache.strip = key;
      this.strip.replaceChildren(...(owned.length > 1 ? owned.map((o) => h('button', {
        class: `wchip ${o.id === p.weapon ? 'sel' : ''}`, tabindex: '-1', title: o.name, onmousedown: (e) => e.preventDefault(), onclick: () => app.selectWeapon(o.id),
      }, icon(o.id), h('span', {}, o.id === 'shell' ? '∞' : m.ammo(p, o.id)))) : []));
    }
  }
}
