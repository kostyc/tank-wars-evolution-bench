// End-to-end check in headless Chromium: keyboard-driven menus and controls,
// then an 8-player (2 human + 6 CPU), 10-round match through the real UI.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { buildGame } from './build.mjs';
import { serve } from './dev.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const rounds = Number(args.rounds || 10);
const shots = args.shots;
if (shots) fs.mkdirSync(shots, { recursive: true });

const candidates = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const executablePath = candidates.find((c) => c && fs.existsSync(c));

await buildGame();
const server = await serve(0);
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e.stack || e)));
page.on('request', (r) => { if (!r.url().startsWith(url) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) errors.push(`External request: ${r.url()}`); });

const ev = (f, a) => page.evaluate(f, a);
const key = (k) => page.keyboard.press(k);
const shot = async (n) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${n}.png` }); } };
const step = (s) => console.log(`  ok  ${s}`);

try {
  // Fake gamepad so controller input can be exercised.
  await page.addInitScript(() => {
    window.__pad = null;
    navigator.getGamepads = () => (window.__pad ? [window.__pad] : []);
  });
  await page.goto(url + '?quality=' + (args.quality || 'low'));
  await page.waitForSelector('[data-key="play"]');
  await shot('01-title');

  await key('h'); await page.waitForSelector('.help'); await shot('02-help'); await key('Escape');
  await ev(() => document.querySelector('[data-key="settings"]').click());
  await ev(() => document.querySelector('[data-key="palette"]').focus()); await key('ArrowRight');
  assert.equal(await ev(() => window.__tw.settings.palette), 'deuteranopia');
  await key('ArrowLeft'); await shot('03-settings'); await key('Escape');
  step('help and settings');

  await ev(() => document.querySelector('[data-key="play"]').focus());
  await key('Enter'); await page.waitForSelector('.setup-screen');
  for (let i = 0; i < 4; i++) await page.click('[data-key="add"]');
  await ev(() => document.querySelector('[data-key="t1"]').focus()); await key('ArrowRight');
  await ev(() => document.querySelector('[data-key="int2"]').focus()); await key('ArrowRight');
  await ev(() => document.querySelector('[data-key="seed"]').focus()); await page.fill('[data-key="seed"]', 'e2e-2027'); await key('Enter');
  await ev((r) => { window.__tw.data.setup.rounds = r; }, rounds);
  const setup = await ev(() => window.__tw.data.setup);
  assert.equal(setup.players.length, 8); assert.equal(setup.players.filter((p) => p.type === 'human').length, 2); assert.equal(setup.seed, 'e2e-2027');
  await shot('04-setup');
  step('setup: 8 players, 2 human + 6 CPU');

  await key('Enter');
  await page.waitForFunction(() => window.__tw.canControl());
  await ev(() => Object.assign(window.__tw.match.player.inv, { heavy: 3, shieldL: 1, tracer: 1 }));
  const st = () => ev(() => { const m = window.__tw.match; return { a: m.player.angle, p: m.player.power, w: m.player.weapon, x: m.tank.x, sh: !!m.tank.shield, phase: m.phase }; });
  const s0 = await st();
  const dir = s0.a > 90 ? -1 : 1;
  await key(dir > 0 ? 'ArrowLeft' : 'ArrowRight'); await key('Shift+ArrowUp'); await key('ArrowUp');
  let s1 = await st();
  assert.equal(s1.a, s0.a + dir); assert.equal(Math.round((s1.p - s0.p) * 10), 11);
  await key('e'); assert.equal((await st()).w, 'heavy'); await key('q'); assert.equal((await st()).w, 'shell'); await key('Tab'); assert.equal((await st()).w, 'heavy');
  await page.keyboard.down('d'); await page.waitForTimeout(600); await page.keyboard.up('d');
  await page.keyboard.down('a'); await page.waitForTimeout(300); await page.keyboard.up('a');
  await key('s'); assert.ok((await st()).sh);
  await shot('05-battle');
  await key('p'); assert.ok(await ev(() => window.__tw.paused)); await key('p');
  await key('Escape'); await page.waitForSelector('[data-key="resume"]'); await key('Enter');
  await key('l'); assert.equal(await ev(() => window.__tw.settings.legend), false); await key('l');
  step('keyboard controls');

  // Mouse drag aim.
  await page.mouse.move(640, 300); await page.mouse.down(); await page.mouse.move(700, 250); await page.mouse.up();
  assert.notDeepEqual(await st(), s1);
  // Gamepad.
  await ev(() => { window.__pad = { id: 'test', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; });
  const frames = (n) => ev((n) => new Promise((r) => { const f = window.__tw.stats.frames + n; const w = () => (window.__tw.stats.frames >= f ? r() : setTimeout(w, 20)); w(); }), n);
  const before = (await st()).w;
  await ev(() => { window.__pad.buttons[5].pressed = true; }); await frames(2);
  await ev(() => { window.__pad.buttons[5].pressed = false; }); await frames(2);
  assert.notEqual((await st()).w, before);
  await ev(() => { window.__pad = null; });
  step('mouse aim and gamepad');

  await ev(() => { window.__tw.dev.speed = 8; });
  await key('t'); await page.waitForFunction(() => window.__tw.canControl() && window.__tw.match.tracer);
  await key('Space'); assert.equal((await st()).phase, 'flight');
  await page.waitForFunction(() => window.__tw.match.turnCount > 1);
  step('tracer and live shot');

  // Play out the match. Humans are driven through the same UI paths.
  await ev(() => { Object.assign(window.__tw.dev, { autoplay: true, turbo: true, speed: 6, holdMenus: true }); });
  await page.waitForFunction(() => window.__tw.screen === 'roundEnd');
  await shot('06-round-end');
  await key('Enter');
  await page.waitForSelector('.shop-screen');
  const cash = await ev(() => window.__tw.match.shopper.money);
  await key('Enter');
  assert.ok((await ev(() => window.__tw.match.shopper.money)) < cash);
  await shot('07-shop');
  await key('n');
  step('round end and manual purchase');

  await ev(() => { window.__tw.dev.holdMenus = false; });
  const t0 = Date.now();
  let seen = 0;
  while ((await ev(() => window.__tw.screen)) !== 'matchEnd') {
    if (Date.now() - t0 > 900000) throw new Error('Timed out waiting for match end');
    const r = await ev(() => window.__tw.stats.rounds);
    if (r !== seen) { seen = r; console.log(`      round ${r}/${rounds} complete`); }
    if (errors.length) throw new Error(errors.join('\n'));
    await page.waitForTimeout(500);
  }
  await shot('08-match-end');
  const stats = await ev(() => window.__tw.stats);
  assert.equal(stats.rounds, rounds); assert.equal(stats.shops, rounds); assert.equal(stats.humanShops, rounds * 2);
  console.log(`      ${JSON.stringify(stats)}`);
  console.log('      winner: ' + (await page.textContent('.final h2')));
  step(`${rounds}-round match with shop after every round`);

  await page.click('[data-key="menu"]'); await page.waitForSelector('[data-key="play"]');
  const saved = await ev(() => JSON.parse(localStorage.getItem('tw2027')));
  assert.equal(saved.setup.seed, 'e2e-2027');
  step('settings persisted');

  await page.goto(url + '?sim=1&seed=e2e&rounds=3');
  await page.waitForFunction(() => document.querySelector('.simout')?.textContent.includes('Match winner'));
  step('?sim=1 mode');

  assert.deepEqual(errors, []);
  console.log('E2E PASS: 0 console errors');
} catch (e) {
  console.error('E2E FAIL:', e, errors);
  process.exitCode = 1;
} finally {
  await browser.close(); server.close();
}
