import { defaultSetup, defaultPlayer, WALLS, TERRAINS, TIMERS, PALETTES } from './core/config.js';
import { clamp } from './core/rng.js';

export const DEFAULT_SETTINGS = {
  quality: 'medium', palette: 'standard', uiScale: 1, reducedMotion: false, markers: false,
  volume: 0.8, music: 0.5, cpuSpeed: 1, autoReplay: true, legend: true, adaptive: true,
};

export const native = typeof window !== 'undefined' && window.__TW_NATIVE__ ? window.__TW_NATIVE__ : null;

function readRaw() {
  try {
    if (native) return native.data ? JSON.parse(native.data) : {};
    return JSON.parse(localStorage.getItem('tw2027') || '{}');
  } catch { return {}; }
}

export function sanitizeSetup(s) {
  const d = defaultSetup();
  if (!s || !Array.isArray(s.players)) return d;
  const lvl = (v) => clamp(Math.round(Number(v) || 3), 1, 5);
  const players = s.players.slice(0, 8).map((p, i) => ({
    ...defaultPlayer(i), name: String(p.name ?? '').slice(0, 16) || defaultPlayer(i).name,
    color: clamp(Math.round(Number(p.color) || 0), 0, 7), type: p.type === 'human' ? 'human' : 'cpu',
    int: lvl(p.int), skill: lvl(p.skill), agg: lvl(p.agg),
  }));
  while (players.length < 2) players.push(defaultPlayer(players.length));
  return {
    seed: String(s.seed ?? d.seed).slice(0, 24) || d.seed,
    rounds: clamp(Math.round(Number(s.rounds) || 10), 1, 20),
    walls: WALLS.includes(s.walls) ? s.walls : d.walls,
    terrain: TERRAINS.includes(s.terrain) ? s.terrain : d.terrain,
    timer: TIMERS.includes(s.timer) ? s.timer : 0,
    players,
  };
}

export function loadData() {
  const raw = readRaw();
  const settings = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(settings)) if (raw.settings && typeof raw.settings[k] === typeof settings[k]) settings[k] = raw.settings[k];
  if (!['low', 'medium', 'high'].includes(settings.quality)) settings.quality = 'medium';
  if (!PALETTES[settings.palette]) settings.palette = 'standard';
  settings.uiScale = clamp(settings.uiScale, 0.75, 1.5);
  return { settings, setup: sanitizeSetup(raw.setup) };
}

let timer = null;
export function saveData(data) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const json = JSON.stringify(data);
    try {
      if (native) window.twSave(json);
      else localStorage.setItem('tw2027', json);
    } catch { /* storage unavailable: keep playing */ }
  }, 150);
}

export function toggleFullscreen() {
  if (native) { window.twFullscreen(); return; }
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

export function quitApp() {
  if (native) window.twQuit();
}
