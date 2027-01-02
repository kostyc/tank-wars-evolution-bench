import { App } from './ui/app.js';
import { PALETTE, SW, SH } from './ui/gfx.js';
import { runSim, formatSim } from './core/sim.js';
import { installAutopilot } from './dev/autopilot.js';

const q = new URLSearchParams(location.search);

if (q.get('sim')) {
  const pre = document.createElement('pre');
  document.body.appendChild(pre);
  const lines = [];
  const r = runSim({ seed: q.get('seed') || '1990', rounds: Number(q.get('rounds') || 50), log: (l) => lines.push(l) });
  pre.textContent = `${lines.join('\n')}\n\n${formatSim(r)}`;
  window.__sim = r;
} else {
  const canvas = document.getElementById('screen');
  canvas.width = SW; canvas.height = SH;
  const ctx = canvas.getContext('2d', { alpha: false });
  const img = ctx.createImageData(SW, SH);
  const out = new Uint32Array(img.data.buffer);
  const auto = q.get('autoplay');
  const app = new App({ turbo: Number(q.get('turbo') || 0), fresh: !!auto || q.has('fresh') });
  if (auto) installAutopilot(app, { rounds: Number(q.get('rounds') || 10), seed: q.get('seed') || '1990' });
  window.__app = app;

  const fit = () => {
    const s = Math.min(innerWidth / SW, innerHeight / SH);
    canvas.style.width = `${Math.floor(SW * s)}px`;
    canvas.style.height = `${Math.floor(SH * s)}px`;
  };
  addEventListener('resize', fit);
  fit();

  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * SW, ((e.clientY - r.top) / r.height) * SH]; };
  addEventListener('keydown', (e) => {
    const key = e.code === 'KeyF' && e.ctrlKey ? 'f' : e.key;
    if (!(e.metaKey && !['q', 'f'].includes(key.toLowerCase()))) e.preventDefault();
    app.keyDown(key, { shift: e.shiftKey, repeat: e.repeat, meta: e.metaKey, ctrl: e.ctrlKey });
  });
  addEventListener('keyup', (e) => app.keyUp(e.key));
  addEventListener('blur', () => app.held.clear());
  canvas.addEventListener('mousedown', (e) => { e.preventDefault(); app.mouseDown(...pos(e)); });
  addEventListener('mousemove', (e) => app.mouseMove(...pos(e)));
  addEventListener('mouseup', () => app.mouseUp());
  addEventListener('contextmenu', (e) => e.preventDefault());

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    app.update(dt);
    app.render();
    const buf = app.g.buf;
    for (let i = 0; i < buf.length; i++) out[i] = PALETTE[buf[i]];
    ctx.putImageData(img, 0, 0);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
