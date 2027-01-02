#!/usr/bin/env node
// End-to-end check in headless Chrome over the DevTools protocol (no npm deps).
// Plays an 8-player, 10-round mixed Human/CPU match with real key events.
// Usage: npm run e2e -- [--shots=dir] [--rounds=10]
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './dev.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const rounds = Number(args.rounds || 10);
const chromePath = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p));
if (!chromePath) { console.error('Chrome not found; set CHROME=/path/to/chrome'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), 'twe-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-sandbox', '--window-size=1280,960', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });

let ws, seq = 0;
const pending = new Map();
const errors = [];
const send = (method, params = {}) => new Promise((ok, fail) => { const id = ++seq; pending.set(id, { ok, fail }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const CODES = { ' ': ['Space', 32], Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40], Backspace: ['Backspace', 8] };
async function key(k, modifiers = 0) {
  const [code, vk] = CODES[k] || [`Key${k.toUpperCase()}`, k.toUpperCase().charCodeAt(0)];
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
}
async function shot(name) {
  if (!args.shots) return;
  mkdirSync(args.shots, { recursive: true });
  await sleep(150);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(args.shots, `${name}.png`), Buffer.from(data, 'base64'));
}
function check(cond, msg) { if (!cond) throw new Error(`CHECK FAILED: ${msg}`); console.log(`ok - ${msg}`); }
async function until(expr, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(expr)) return; if (errors.length) throw new Error(errors.join('\n')); await sleep(50); }
  throw new Error(`timeout waiting for ${expr}`);
}
async function open(q) { await send('Page.navigate', { url: base + q }); await sleep(300); await until('document.readyState==="complete" && !!(window.__app||window.__sim)'); }

let code = 0;
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(100); }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.fail(new Error(d.error.message)) : p.ok(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(d.params.type)) errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text);
  };
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 960, deviceScaleFactor: 1, mobile: false });

  // 1. Manual-style smoke test through the real UI at normal speed.
  await open('');
  await shot('01-title');
  await key('h'); check(await ev('__app.overlay.k') === 'help', 'H opens help'); await shot('02-help'); await key('h');
  await key('Enter'); check(await ev('__app.screen') === 'setup', 'Enter opens setup');
  await key('ArrowDown'); // wraps to first row
  for (let i = 0; i < 4; i++) await key(' ');
  check(await ev('__app.setup.count') === 8, 'setup reaches 8 players');
  await shot('03-setup');
  await key('Enter'); check(await ev('__app.screen') === 'battle', 'battle starts');
  check(await ev('JSON.parse(localStorage.getItem("tank-wars-evolution-1990s")).setup.count') === 8, 'setup persisted');
  await until('__app.humanTurn');
  const a0 = await ev('__app.b.tank.angle'), p0 = await ev('__app.b.tank.power');
  await key('ArrowLeft'); await key('ArrowUp'); await key('ArrowUp', 8);
  check(Math.abs((await ev('__app.b.tank.angle')) - a0 - 1) < 1e-6, 'arrow adjusts angle');
  check(Math.abs((await ev('__app.b.tank.power')) - p0 - 1.1) < 1e-6, 'shift gives fine power step');
  await ev('Object.assign(__app.b.tank.p.inv,{heavy:3,nuke:1,shield2:1,tracer:1,napalm:2,splitter:2})');
  await key('s'); check(await ev('__app.b.tank.shield.hp') === 50, 'S raises shield');
  await key('Tab'); check(await ev('__app.b.tank.weapon') === 'heavy', 'Tab switches weapon');
  await key('w'); await shot('04-weapons'); await key('Escape');
  await key('t'); await until('__app.b.phase==="aim"'); check(await ev('__app.b.traces[0].length') > 0, 'T fires tracer');
  // Mouse drag to aim.
  const [tx, ty] = await ev('[__app.b.tank.x, __app.b.tank.y+44]');
  const mx = (tx + (tx < 320 ? 60 : -60)) * 2, my = (ty - 65) * 2;
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: mx, y: my, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: mx, y: my, button: 'left', clickCount: 1 });
  check(Math.abs((await ev('__app.b.tank.angle')) - (tx < 320 ? 45 : 135)) <= 1, 'mouse drag aims');
  await sleep(2200); await shot('05-battle');
  await key('p'); check(await ev('__app.overlay.k') === 'pause', 'P pauses'); await key('p');
  await key('Escape'); check(await ev('__app.overlay.k') === 'menu', 'Esc opens menu'); await shot('06-menu'); await key('Escape');
  await key('e'); await key('e');
  await key(' '); check(await ev('__app.b.phase') === 'flight', 'Space fires');
  await ev('window.__boom=false; const o=__app.view.onEvent.bind(__app.view); __app.view.onEvent=(e)=>{o(e); if(e.type==="explode") __boom=true;}');
  await until('__boom || __app.b.phase!=="flight"', 20000); await sleep(450); await shot('07-explosion');
  const fps = await ev('new Promise(r=>{let n=0;const t=performance.now();const f=()=>{n++; if(performance.now()-t<2000) requestAnimationFrame(f); else r(n/2)}; requestAnimationFrame(f)})');
  const cost = await ev('(()=>{const t=performance.now(); for(let i=0;i<100;i++) __app.render(); return (performance.now()-t)/100})()');
  console.log(`fps ${fps}, render cost ${cost.toFixed(2)} ms/frame`);
  await ev('__app.b.tanks.slice(1).forEach(t=>{t.alive=false}); __app.b.shells=[]; __app.b.checkOver()');
  await until('__app.screen==="roundEnd"'); await shot('08-round-end');
  await key('Enter'); check(await ev('__app.screen') === 'shop', 'shop opens after round');
  await key('Enter'); check(await ev('__app.stats.buys') === 1, 'Enter buys in shop'); await shot('09-shop');
  await key('n'); check(await ev('__app.match.round') === 2, 'next round starts');

  // 2. Full 8-player match, mixed Human/CPU, accelerated.
  await open('?fresh=1&turbo=15');
  await ev(`(()=>{const s=__app.setup; Object.assign(s,{count:8,rounds:${rounds},seed:'${args.seed || '2027'}',walls:'random',terrain:'random'}); s.players.forEach((p,i)=>p.type=i%3===0?'human':'cpu');})()`);
  await key('Enter'); await key('Enter');
  let shopsSeen = 0;
  const deadline = Date.now() + 600000;
  while (Date.now() < deadline) {
    if (errors.length) throw new Error(errors.join('\n'));
    const st = await ev('({s:__app.screen,h:__app.humanTurn})');
    if (st.s === 'final') break;
    if (st.s === 'roundEnd') await key('Enter');
    else if (st.s === 'shop') {
      shopsSeen++;
      for (let i = 0; i < 6; i++) { await key('Enter'); await key('ArrowDown'); await key('ArrowDown'); }
      await key('ArrowRight'); await key('Enter');
      await key('n');
    } else if (st.h) {
      // Aim roughly toward the nearest enemy using real key presses.
      const [da, dp] = await ev(`(()=>{const b=__app.b,t=b.tank;const f=b.enemies(t).sort((a,c)=>Math.abs(a.x-t.x)-Math.abs(c.x-t.x))[0];const dx=f.x-t.x;const a=dx>0?50:130;const v=Math.sqrt(Math.abs(dx)*160/Math.sin(100*Math.PI/180));const p=Math.min(100,Math.round(v/3.6));return [Math.round(a-t.angle),Math.round(p-t.power)]})()`);
      await key('s'); await key('e');
      const batch = [];
      for (let i = 0; i < Math.abs(da); i++) batch.push(key(da > 0 ? 'ArrowLeft' : 'ArrowRight'));
      for (let i = 0; i < Math.abs(dp); i++) batch.push(key(dp > 0 ? 'ArrowUp' : 'ArrowDown'));
      await Promise.all(batch);
      await key(' ');
    } else await sleep(30);
  }
  const r = await ev('({screen:__app.screen,...__app.stats,table:__app.match.standings().map(p=>`${p.name}(${p.type}) ${p.wins}w $${p.earned}`)})');
  await shot('10-final');
  console.log(JSON.stringify(r));
  check(r.screen === 'final', 'reached final scoreboard');
  check(r.rounds === rounds && r.shops === rounds, `${rounds} rounds with a shop after each`);
  check(shopsSeen >= rounds && r.humanShots > 0 && r.buys > 0, 'humans fired and shopped');

  // 3. Browser sim mode.
  await open('?sim=1&seed=7&rounds=3');
  check((await ev('__sim.history.length')) === 3, '?sim=1 runs in the browser');
  check(errors.length === 0, `no console errors${errors.length ? `: ${errors.join('; ')}` : ''}`);
  console.log('E2E PASS');
} catch (e) {
  console.error(e.message, errors.join('\n'));
  code = 1;
} finally {
  chrome.kill();
  server.close();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
process.exit(code);
