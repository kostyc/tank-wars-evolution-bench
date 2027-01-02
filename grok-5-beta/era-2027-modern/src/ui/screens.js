import { h, money, icon, kbd } from './dom.js';
import { button, stepper, range, field } from './widgets.js';
import { WEAPONS, ITEMS, WEAPON, PRESETS, presetFor, WALLS, TERRAINS, TIMERS, WALL_NAMES, TERRAIN_NAMES, PALETTES, MARKERS, defaultPlayer, ECONOMY, RULES } from '../core/config.js';
import { native } from '../storage.js';

export const playerColor = (app, p) => (PALETTES[app.settings.palette] || PALETTES.standard)[p.color % 8];
export const showMarkers = (app) => app.settings.markers || app.settings.palette !== 'standard';
export const tag = (app, p) => h('span', { class: 'ptag', style: `--pc:${playerColor(app, p)}` }, h('i', { class: 'swatch' }, showMarkers(app) ? MARKERS[p.color % 8] : ''), p.name);

const screen = (cls, ...kids) => h('div', { class: `screen ${cls}` }, ...kids);
const panel = (cls, ...kids) => h('div', { class: `panel ${cls}` }, ...kids);

export function titleScreen(app) {
  return screen('title-screen',
    h('div', { class: 'title-block' },
      h('div', { class: 'eyebrow' }, '2027 Edition'),
      h('h1', { class: 'logo' }, h('span', {}, 'TANK WARS'), h('span', { class: 'logo-sub' }, 'EVOLUTION')),
      h('p', { class: 'tagline' }, 'Turn-based artillery for 2–8 commanders.'),
      h('nav', { class: 'menu' },
        button('Play', () => app.show('setup'), { cls: 'primary big', focus: true, key: 'play' }),
        button('Quick Battle', () => app.startMatch(app.data.setup), { cls: 'big', key: 'quick' }),
        button('How to Play', () => app.openOverlay('help'), { cls: 'big' }),
        button('Settings', () => app.openOverlay('settings'), { cls: 'big', key: 'settings' }),
        native && button('Quit', () => app.quit(), { cls: 'big ghost' }),
      ),
      h('p', { class: 'hint' }, kbd('↑↓'), ' choose  ', kbd('Enter'), ' select  ', kbd('F'), ' fullscreen  ', kbd('H'), ' help'),
    ));
}

export function setupScreen(app) {
  const s = app.data.setup;
  const save = () => app.save();
  const list = h('div', { class: 'roster' });
  const rerender = (focusKey) => {
    if (focusKey) list.classList.add('still');
    list.replaceChildren(...s.players.map((p, i) => row(p, i)));
    count.textContent = `${s.players.length} / 8`;
    addBtn.disabled = s.players.length >= 8;
    if (focusKey) (list.querySelector(`[data-key="${focusKey}"]`) || addBtn).focus();
  };
  const row = (p, i) => {
    const isCpu = p.type === 'cpu';
    const pr = presetFor(p);
    const presets = [...PRESETS.map((q) => [q.id, q.name]), ...(pr ? [] : [['custom', 'Custom']])];
    const sw = h('i', { class: 'swatch big', style: `--pc:${playerColor(app, p)}` }, MARKERS[p.color]);
    const stat = (k, label, tip) => h('div', { class: 'stat', title: tip }, h('span', {}, label),
      stepper(range(1, 5), p[k], (v) => { p[k] = v; save(); rerender(`${k}${i}`); }, { clamp: true, cls: 'mini', key: `${k}${i}`, label: tip }));
    return h('div', { class: `prow ${isCpu ? 'cpu' : 'human'}`, style: `--pc:${playerColor(app, p)}` },
      button(sw, () => {
        const used = new Set(s.players.map((q) => q.color));
        let c = (p.color + 1) % 8;
        if (used.size >= 8) s.players.find((q) => q.color === c).color = p.color; // all taken: swap
        else while (used.has(c) && c !== p.color) c = (c + 1) % 8;
        p.color = c; save(); rerender(`c${i}`);
      }, { cls: 'swatch-btn', key: `c${i}`, aria: 'Change color', sound: 'ui' }),
      h('input', { class: 'name', value: p.name, maxlength: 16, 'aria-label': 'Player name', spellcheck: 'false', oninput: (e) => { p.name = e.target.value; save(); } }),
      stepper([['human', 'Human'], ['cpu', 'CPU']], p.type, (v) => { p.type = v; save(); rerender(`t${i}`); }, { key: `t${i}`, cls: 'type', label: 'Player type' }),
      isCpu ? h('div', { class: 'cpu-opts' },
        stepper(presets, pr ? pr.id : 'custom', (v) => { const q = PRESETS.find((x) => x.id === v); if (q) Object.assign(p, { int: q.int, skill: q.skill, agg: q.agg }); save(); rerender(`p${i}`); }, { key: `p${i}`, cls: 'preset', label: 'CPU preset' }),
        stat('int', 'INT', 'Intelligence: aiming'), stat('skill', 'SKL', 'Skill: shopping and weapon choice'), stat('agg', 'AGG', 'Aggression: target choice'),
      ) : h('div', { class: 'cpu-opts human-note' }, 'Hot-seat player'),
      button('✕', () => { s.players.splice(i, 1); save(); rerender(`t${Math.max(0, i - 1)}`); }, { cls: 'icon-btn', disabled: s.players.length <= 2, aria: 'Remove player', sound: 'uiBack' }),
    );
  };
  const count = h('span', { class: 'muted' });
  const addBtn = button('+ Add player', () => {
    const used = new Set(s.players.map((q) => q.color));
    const p = defaultPlayer(s.players.length); p.type = 'cpu';
    if (p.name === 'Commander') p.name = 'Vanguard';
    p.color = [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !used.has(c));
    s.players.push(p); save(); rerender(`t${s.players.length - 1}`);
  }, { key: 'add' });
  rerender();
  const seed = h('input', { class: 'seed', value: s.seed, maxlength: 24, 'aria-label': 'Seed', spellcheck: 'false', 'data-key': 'seed', oninput: (e) => { s.seed = e.target.value; save(); } });
  return screen('setup-screen',
    h('header', { class: 'screen-head' }, h('h2', {}, 'Battle Setup'), h('span', { class: 'muted' }, 'Arrows move · ←/→ change values · Enter selects')),
    h('div', { class: 'setup-grid' },
      panel('roster-panel', h('div', { class: 'panel-head' }, h('h3', {}, 'Commanders'), count), list, addBtn,
        h('p', { class: 'muted small' }, 'INT aiming · SKL shopping & weapons · AGG target choice. Change any value for a custom CPU.')),
      panel('rules-panel', h('h3', {}, 'Rules'),
        field('Rounds', stepper(range(1, 20), s.rounds, (v) => { s.rounds = v; save(); }, { clamp: true, key: 'rounds', label: 'Rounds' })),
        field('Terrain', stepper(TERRAINS.map((t) => [t, TERRAIN_NAMES[t]]), s.terrain, (v) => { s.terrain = v; save(); app.previewTerrain(v); }, { key: 'terrain', label: 'Terrain' })),
        field('Walls', stepper(WALLS.map((t) => [t, WALL_NAMES[t]]), s.walls, (v) => { s.walls = v; save(); }, { key: 'walls', label: 'Walls' })),
        field('Turn timer', stepper(TIMERS.map((t) => [t, t ? `${t} s` : 'Off']), s.timer, (v) => { s.timer = v; save(); }, { key: 'timer', label: 'Turn timer' })),
        field('Seed', h('div', { class: 'seed-row' }, seed, button('⟳', () => { s.seed = seed.value = String(Math.floor(Math.random() * 1e6)); save(); }, { cls: 'icon-btn', aria: 'Random seed' })), 'Same seed, same battle'),
        h('div', { class: 'spacer' }),
        button('Start Battle', () => app.startMatch(s), { cls: 'primary big', focus: true, key: 'start' }),
        button('Back', () => app.show('title'), { cls: 'ghost', sound: 'uiBack' }),
      )));
}

function table(app, m, rows, cols) {
  return h('table', { class: 'score' },
    h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Commander'), cols.map(([l]) => h('th', {}, l)))),
    h('tbody', {}, rows.map((r, i) => h('tr', { style: `animation-delay:${i * 50}ms` }, h('td', {}, i + 1), h('td', {}, tag(app, m.players[r.id])), cols.map(([, f]) => h('td', {}, f(r)))))));
}

export function roundEndScreen(app) {
  const m = app.match, r = m.roundResult, w = m.players[r.winner];
  const rows = [...r.rows].sort((a, b) => (b.id === r.winner) - (a.id === r.winner) || b.money - a.money);
  return screen('center-screen dim', panel('result',
    h('div', { class: 'eyebrow' }, `Round ${r.round} of ${m.setup.rounds}`),
    h('h2', { style: w ? `color:${playerColor(app, w)}` : '' }, w ? `${w.name} wins the round` : 'Draw: no survivors'),
    w && h('p', { class: 'muted' }, `Victory bonus ${money(ECONOMY.winBonus)} · ${r.turns} turns`),
    table(app, m, rows, [['Damage', (x) => x.damage], ['Kills', (x) => x.kills], ['Interest', (x) => money(x.interest)], ['Earned', (x) => money(x.money)], ['Wins', (x) => m.players[x.id].wins]]),
    h('div', { class: 'actions' },
      app.lastKill && button([kbd('R'), ' Replay last kill'], () => app.playReplay(), { key: 'replay' }),
      button('Continue to Armory', () => app.continueFromRound(), { cls: 'primary', focus: true, key: 'continue' }))));
}

export function shopScreen(app) {
  const m = app.match, p = m.shopper;
  const cash = h('div', { class: 'cash' });
  const detail = h('div', { class: 'detail' });
  const cards = [];
  const owned = (it) => (it.id === 'fuel' ? `${Math.round(p.fuel)} fuel` : `×${p.inv[it.id] || 0}`);
  const describe = (it) => {
    const stats = WEAPON[it.id] ? [['Damage', it.kind === 'napalm' ? `${it.damage * 2}/s max` : it.damage], ['Radius', it.radius], it.count && ['Count', it.count], it.range && ['Range', it.range]].filter(Boolean) : it.shield ? [['Absorbs', it.shield]] : [];
    detail.replaceChildren(h('div', { class: 'detail-icon' }, icon(it.id)), h('h3', {}, it.name), h('p', {}, it.desc),
      h('dl', {}, stats.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]), h('dt', {}, 'Bundle'), h('dd', {}, it.bundle), h('dt', {}, 'Owned'), h('dd', {}, owned(it))));
  };
  let current = WEAPONS[1];
  const refresh = () => {
    cash.textContent = money(p.money);
    for (const c of cards) { c.own.textContent = owned(c.it); c.el.classList.toggle('poor', !m.canBuy(p, c.it.id)); c.el.classList.toggle('has', c.it.id !== 'fuel' && p.inv[c.it.id] > 0); }
    describe(current);
  };
  const card = (it, i) => {
    const own = h('span', { class: 'own' });
    const el = h('button', {
      class: 'card', 'data-key': `buy-${it.id}`, 'data-autofocus': i === 0, style: `animation-delay:${i * 18}ms`,
      onfocus: () => { current = it; describe(it); }, onmouseenter: () => { current = it; describe(it); },
      onclick: () => {
        const ok = app.buy(it.id);
        el.classList.remove('bump', 'nope'); void el.offsetWidth; el.classList.add(ok ? 'bump' : 'nope');
        refresh();
      },
    }, icon(it.id), h('span', { class: 'card-name' }, it.name), h('span', { class: 'card-price' }, money(it.price), it.bundle > 1 && h('small', {}, ` / ${it.bundle}`)), own);
    cards.push({ it, el, own });
    return el;
  };
  const last = m.round >= m.setup.rounds;
  const root = screen('shop-screen dim',
    h('header', { class: 'screen-head', style: `--pc:${playerColor(app, p)}` },
      h('div', {}, h('div', { class: 'eyebrow' }, last ? 'Final armory visit' : `Armory · before round ${m.round + 1}`), h('h2', {}, tag(app, p))),
      cash),
    h('div', { class: 'shop-grid' },
      h('div', { class: 'shop-list' },
        h('h3', {}, 'Weapons'), h('div', { class: 'cards' }, WEAPONS.slice(1).map(card)),
        h('h3', {}, 'Defense & Utility'), h('div', { class: 'cards' }, ITEMS.map((it, i) => card(it, i + 13)))),
      panel('shop-side', detail, h('div', { class: 'spacer' }),
        h('p', { class: 'muted small' }, kbd('Enter'), ' buy  ', kbd('N'), ' or ', kbd('Esc'), ' done. Items carry over between rounds.'),
        button(last ? 'Done' : 'Ready', () => app.doneShopping(), { cls: 'primary big', key: 'done', focus: last }))));
  refresh();
  return root;
}

export function matchEndScreen(app) {
  const m = app.match, st = m.standings(), w = st[0];
  return screen('center-screen dim', panel('result final',
    h('div', { class: 'eyebrow' }, `Match complete · ${m.setup.rounds} round${m.setup.rounds > 1 ? 's' : ''} · seed ${m.setup.seed}`),
    h('div', { class: 'trophy', style: `--pc:${playerColor(app, w)}` }, '♛'),
    h('h2', { style: `color:${playerColor(app, w)}` }, `${w.name} is victorious`),
    table(app, m, st, [['Wins', (p) => p.wins], ['Kills', (p) => p.kills], ['Damage', (p) => Math.round(p.damageDealt)], ['Accuracy', (p) => (p.shots ? `${Math.round((p.hits / p.shots) * 100)}%` : '–')], ['Earnings', (p) => money(p.earnings)]]),
    h('p', { class: 'muted small' }, 'Ranked by round wins; ties go to total earnings.'),
    h('div', { class: 'actions' },
      button('Main Menu', () => app.toMenu(), { key: 'menu' }),
      button('Change Setup', () => { app.toMenu(); app.show('setup'); }),
      button('Rematch', () => app.startMatch(app.data.setup), { cls: 'primary', focus: true, key: 'rematch' }))));
}

export function pauseScreen(app) {
  return screen('center-screen dim overlay', panel('narrow',
    h('h2', {}, 'Paused'),
    h('nav', { class: 'menu' },
      button('Resume', () => app.closeOverlay(), { cls: 'primary', focus: true, key: 'resume' }),
      button('Replay Last Kill', () => { app.closeOverlay(); app.playReplay(); }, { disabled: !app.canReplay() }),
      button('How to Play', () => app.openOverlay('help')),
      button('Settings', () => app.openOverlay('settings')),
      button('Quit to Main Menu', () => app.toMenu(), { cls: 'ghost', key: 'quit' }))));
}

export function settingsScreen(app) {
  const s = app.settings;
  const set = (k) => (v) => app.setSetting(k, v);
  const onoff = [[false, 'Off'], [true, 'On']];
  const pct = (v) => `${Math.round(v * 100)}%`;
  return screen('center-screen dim overlay', panel('settings',
    h('h2', {}, 'Settings'),
    h('div', { class: 'settings-grid' },
      h('section', {}, h('h3', {}, 'Graphics'),
        field('Quality', stepper([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], s.quality, set('quality'), { key: 'quality' })),
        field('Adaptive resolution', stepper(onoff, s.adaptive, set('adaptive')), 'Keeps 60 fps under load'),
        field('Auto kill-cam', stepper(onoff, s.autoReplay, set('autoReplay')), 'Replays the final kill'),
        field('CPU turn speed', stepper([[1, '1×'], [2, '2×'], [4, '4×']], s.cpuSpeed, set('cpuSpeed'))),
        h('h3', {}, 'Audio'),
        field('Master volume', stepper(range(0, 1, 0.1, pct), s.volume, set('volume'), { clamp: true })),
        field('Music', stepper(range(0, 1, 0.1, pct), s.music, set('music'), { clamp: true }))),
      h('section', {}, h('h3', {}, 'Accessibility'),
        field('Color palette', stepper([['standard', 'Standard'], ['deuteranopia', 'Deuteranopia'], ['protanopia', 'Protanopia'], ['tritanopia', 'Tritanopia']], s.palette, set('palette'), { key: 'palette' }), 'Colorblind-safe palettes add shape markers'),
        field('UI scale', stepper(range(0.75, 1.5, 0.05, pct), s.uiScale, set('uiScale'), { clamp: true, key: 'uiscale' })),
        field('Reduced motion', stepper(onoff, s.reducedMotion, set('reducedMotion')), 'Fixed camera, no shake, softer flashes'),
        field('Player shape markers', stepper(onoff, s.markers, set('markers'))),
        field('Key legend', stepper(onoff, s.legend, set('legend'))))),
    h('div', { class: 'actions' }, button('Done', () => app.closeOverlay(), { cls: 'primary', focus: true }))));
}

export const CONTROLS = [
  ['← →', 'Barrel angle (Shift: fine)'], ['↑ ↓', 'Power (Shift: fine)'], ['Space', 'Fire'], ['Tab / Q E', 'Switch weapon'],
  ['A D', 'Drive (uses fuel)'], ['S', 'Raise shield'], ['T', 'Fire tracer'], ['R', 'Replay last kill'],
  ['Z X / wheel', 'Zoom camera'], ['C', 'Toggle overview camera'], ['L', 'Collapse key legend'], ['P', 'Pause'], ['Esc', 'Menu'],
  ['H', 'Help'], ['F / ⌃⌘F', 'Fullscreen'], ['Enter', 'Confirm'],
];
const PAD = [['D-pad / L-stick', 'Aim (hold LT for fine)'], ['A', 'Fire / select'], ['LB RB', 'Switch weapon'], ['R-stick ←→', 'Drive'], ['R-stick ↑↓', 'Zoom'], ['X', 'Shield'], ['Y', 'Tracer'], ['RT', 'Replay'], ['B', 'Back'], ['Start', 'Menu'], ['Back', 'Help'], ['R-stick click', 'Toggle overview camera']];

export function helpScreen(app) {
  const keys = (list) => h('dl', { class: 'keys' }, list.map(([k, v]) => [h('dt', {}, kbd(k)), h('dd', {}, v)]));
  return screen('center-screen dim overlay', panel('help',
    h('div', { class: 'panel-head' }, h('h2', {}, 'How to Play'), button('Close', () => app.closeOverlay(), { cls: 'primary', focus: true })),
    h('div', { class: 'help-body', tabindex: '0' },
      h('p', { class: 'lead' }, `Be the last tank standing. Aim with the arrow keys or drag in the world with the mouse, watch the wind, and press Space to fire. Earn ${money(ECONOMY.perDamage)} per damage point, ${money(ECONOMY.killBonus)} per kill and ${money(ECONOMY.winBonus)} per round win, then spend it in the armory.`),
      h('div', { class: 'help-cols' },
        h('section', {}, h('h3', {}, 'Keyboard & mouse'), keys(CONTROLS)),
        h('section', {}, h('h3', {}, 'Controller'), keys(PAD),
          h('h3', {}, 'Rules'),
          h('ul', {},
            h('li', {}, 'Raising a shield is free once per turn and does not end your turn.'),
            h('li', {}, 'A tracer is a free preview and does not end your turn.'),
            h('li', {}, `Falls over ${RULES.fallSafe} units hurt. Water destroys tanks. Buried tanks cannot drive.`),
            h('li', {}, 'Hitting yourself costs money. Savings earn 5% interest each round.'),
            h('li', {}, 'Most round wins takes the match; ties go to total earnings.')))),
      h('h3', {}, 'Arsenal'),
      h('div', { class: 'help-items' }, [...WEAPONS, ...ITEMS].map((it) => h('div', {}, icon(it.id), h('span', {}, h('b', {}, it.name), ' ', it.desc)))))));
}
