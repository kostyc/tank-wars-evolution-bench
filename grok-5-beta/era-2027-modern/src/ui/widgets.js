import { h } from './dom.js';

let sound = () => {};
export const setUiSound = (f) => { sound = f; };

export function button(label, onclick, opts = {}) {
  return h('button', {
    class: `btn ${opts.cls || ''}`, 'data-autofocus': opts.focus, 'data-key': opts.key, disabled: opts.disabled, title: opts.title, 'aria-label': opts.aria,
    onclick: (e) => { sound(opts.sound || 'uiConfirm'); onclick(e); },
  }, label);
}

/** Single-focus option cycler. Left/Right adjust, Enter or click advances. */
export function stepper(options, value, onchange, opts = {}) {
  const norm = options.map((o) => (Array.isArray(o) ? o : [o, String(o)]));
  let i = Math.max(0, norm.findIndex(([v]) => v === value));
  const val = h('span', { class: 'step-val' });
  const render = () => { val.replaceChildren(norm[i][1] instanceof Node ? norm[i][1].cloneNode(true) : norm[i][1]); };
  const step = (d, wrap = true) => {
    let n = i + d;
    if (wrap && !opts.clamp) n = (n + norm.length) % norm.length; else n = Math.max(0, Math.min(norm.length - 1, n));
    if (n === i) return;
    i = n; render(); sound('ui'); onchange(norm[i][0]);
  };
  const el = h('div', {
    class: `stepper ${opts.cls || ''}`, tabindex: '0', role: 'spinbutton', 'aria-label': opts.label, 'data-key': opts.key,
    onkeydown: (e) => {
      if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'Enter' || e.key === ' ') { if (opts.clamp && i === norm.length - 1) step(-i); else step(1); e.preventDefault(); e.stopPropagation(); }
    },
  }, h('span', { class: 'step-arrow', onclick: () => { el.focus(); step(-1); } }, '‹'), val, h('span', { class: 'step-arrow', onclick: () => { el.focus(); step(1); } }, '›'));
  el.adjust = step;
  render();
  return el;
}

export const range = (a, b, s = 1, fmt = String) => { const o = []; for (let v = a; v <= b + 1e-9; v += s) { const r = Math.round(v * 100) / 100; o.push([r, fmt(r)]); } return o; };

export const field = (label, ctl, hint) => h('label', { class: 'field' }, h('span', { class: 'field-label' }, label, hint && h('small', {}, hint)), ctl);
