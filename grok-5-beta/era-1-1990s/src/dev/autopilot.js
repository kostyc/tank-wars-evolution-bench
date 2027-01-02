// Dev-mode driver (?autoplay=1&turbo=N): plays a mixed 8-player match by
// sending the same key events a person would.
import { solveShot } from '../core/ai.js';

export function autoSetup(app, { rounds = 10, seed = '1990' } = {}) {
  Object.assign(app.setup, { count: 8, rounds, seed, walls: 'random', terrain: 'random', timer: 0 });
  app.setup.players.forEach((p, i) => { p.type = i % 4 === 0 ? 'human' : 'cpu'; });
}

// Returns the list of keys a human would press in the current situation.
export function nextKeys(app) {
  const press = [];
  if (app.screen === 'title') return ['Enter'];
  if (app.screen === 'setup') return ['Enter'];
  if (app.screen === 'roundEnd') return ['Enter'];
  if (app.screen === 'shop') {
    // Walk down the list buying whatever is affordable, then leave.
    for (let i = 0; i < 22; i++) press.push('Enter', 'ArrowDown');
    press.push('n');
    return press;
  }
  if (app.humanTurn) {
    const b = app.b, t = b.tank;
    const foes = b.enemies(t);
    const tgt = foes.reduce((a, c) => (Math.abs(c.x - t.x) < Math.abs(a.x - t.x) ? c : a));
    press.push('s', 'e');
    const s = solveShot(b, t, tgt);
    const da = Math.round(s.a - t.angle), dp = Math.round(s.p - t.power);
    for (let i = 0; i < Math.abs(da); i++) press.push(da > 0 ? 'ArrowLeft' : 'ArrowRight');
    for (let i = 0; i < Math.abs(dp); i++) press.push(dp > 0 ? 'ArrowUp' : 'ArrowDown');
    press.push(' ');
  }
  return press;
}

export function installAutopilot(app, opts) {
  autoSetup(app, opts);
  const tap = () => { for (const k of nextKeys(app)) { app.keyDown(k); app.keyUp(k); } };
  app.autopilot = tap;
  const orig = app.update.bind(app);
  app.update = (dt) => { if (app.screen !== 'battle') tap(); orig(dt); };
}
