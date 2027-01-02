export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}

export const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');

const ICONS = {
  shell: '<path d="M12 3c3 3 4 6 4 10v7H8v-7c0-4 1-7 4-10z"/><path d="M8 16h8"/>',
  heavy: '<path d="M12 2c4 3 6 7 6 12v7H6v-7c0-5 2-9 6-12z"/><path d="M6 15h12M6 18h12"/>',
  mininuke: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v6M5 16l5-3M19 16l-5-3"/>',
  nuke: '<path d="M5 10a7 5 0 1 1 14 0c0 2-3 3-5 3v6h3v2H7v-2h3v-6c-2 0-5-1-5-3z"/>',
  splitter: '<path d="M12 21V11M12 11L4 4M12 11L8 3M12 11V2M12 11l4-8M12 11l8-7"/>',
  cluster: '<circle cx="12" cy="6" r="3"/><circle cx="5" cy="15" r="2"/><circle cx="12" cy="14" r="2"/><circle cx="19" cy="15" r="2"/><circle cx="8.5" cy="20" r="1.5"/><circle cx="15.5" cy="20" r="1.5"/>',
  roller: '<circle cx="15" cy="14" r="5"/><path d="M2 8l20 13M3 4h6M5 8h4"/>',
  bouncer: '<path d="M2 18c2-12 6-12 8 0 1.5-8 4.5-8 6 0 1-5 3-5 4-2"/><circle cx="20" cy="13" r="2"/>',
  digger: '<path d="M2 7h20M6 3l6 6 3 9"/><path d="M12 17l3 4 3-4"/>',
  dirt: '<path d="M2 20c3-1 4-10 10-10s7 9 10 10z"/><path d="M12 2v5M9.5 4.5h5"/>',
  napalm: '<path d="M12 2c1 5 7 7 7 13a7 7 0 0 1-14 0c0-3 2-5 3-6 0 3 1 4 2 4 1-3 2-6 2-11z"/>',
  railgun: '<path d="M2 12h20M2 8h9M2 16h9M16 7l6 5-6 5"/>',
  homing: '<circle cx="16" cy="8" r="5"/><circle cx="16" cy="8" r="1"/><path d="M3 21c2-6 5-9 9-10"/>',
  quake: '<path d="M2 12h4l2-6 3 12 3-15 3 13 2-4h3"/>',
  shieldL: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/>',
  shieldM: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M12 3v18"/>',
  shieldH: '<path d="M12 2l8 3v7c0 5-4 8-8 10-4-2-8-5-8-10V5z"/><path d="M12 6l4 2v4c0 3-2 5-4 6-2-1-4-3-4-6V8z"/>',
  deflector: '<path d="M16 3c5 5 5 13 0 18M3 6l12 6L3 18M3 13v5h5"/>',
  parachute: '<path d="M3 11a9 9 0 0 1 18 0zM3 11l9 10 9-10M9 11l3 10 3-10"/>',
  fuel: '<path d="M6 7h9l4 4v10H6zM9 7V4h4v3M9 13l6 5M15 13l-6 5"/>',
  repair: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  tracer: '<path d="M3 20C6 8 12 4 20 6" stroke-dasharray="3 3"/><circle cx="20" cy="6" r="2"/>',
  autodef: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M13 7l-3 5h4l-3 5"/>',
};
export const icon = (id) => h('span', { class: 'icon', html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[id] || ICONS.shell}</svg>` });

export const kbd = (k) => h('kbd', {}, k);

/** Spatial focus navigation for menus (keyboard arrows and gamepad). */
export function focusables(root) {
  return [...root.querySelectorAll('button:not([disabled]), input, select, [tabindex="0"]')].filter((e) => e.offsetParent !== null);
}

export function moveFocus(root, dir) {
  const list = focusables(root);
  if (!list.length) return;
  const cur = document.activeElement;
  if (!list.includes(cur)) { (root.querySelector('[data-autofocus]') || list[0]).focus(); return; }
  const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
  let best = null, bs = Infinity;
  for (const e of list) {
    if (e === cur) continue;
    const q = e.getBoundingClientRect();
    const ex = q.left + q.width / 2 - cx, ey = q.top + q.height / 2 - cy;
    const along = ex * dx + ey * dy;
    if (along < 4) continue;
    const across = Math.abs(ex * dy) + Math.abs(ey * dx);
    const s = along + across * 2.5;
    if (s < bs) { bs = s; best = e; }
  }
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
