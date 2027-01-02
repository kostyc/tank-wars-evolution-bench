// Settings persistence. In the Mac app the native host stores a JSON file in
// ~/Library/Application Support; in dev mode localStorage is used.
const KEY = 'tank-wars-evolution-1990s';

export const native = (msg) => {
  const h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.twe;
  if (h) { h.postMessage(msg); return true; }
  return false;
};

export function load() {
  try {
    if (typeof window.__TWE_SAVE__ === 'string') return window.__TWE_SAVE__ ? JSON.parse(window.__TWE_SAVE__) : {};
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch { return {}; }
}

export function save(data) {
  const s = JSON.stringify(data);
  if (native(`save:${s}`)) return;
  try { localStorage.setItem(KEY, s); } catch { /* storage unavailable */ }
}
