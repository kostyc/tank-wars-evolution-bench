// Gamepad polling (standard mapping). Emits abstract actions.

let bridged = null;
if (typeof navigator.getGamepads !== 'function' && window.__TW_NATIVE__) {
  // The native host supplies the same layout if the web view hides the Gamepad API.
  window.__twPad = (s) => {
    bridged = s && { id: 'controller', connected: true, axes: s.slice(0, 4), buttons: s.slice(4).map((value) => ({ value, pressed: value > 0.5 })) };
  };
  window.twPadStart?.();
}

const BUTTONS = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'lb', 5: 'rb', 6: 'lt', 7: 'rt', 8: 'back', 9: 'start', 10: 'ls', 11: 'rs', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const REPEAT = new Set(['up', 'down', 'left', 'right']);

export class Gamepad {
  constructor({ onPress, onConnect }) {
    this.onPress = onPress; this.onConnect = onConnect;
    this.held = new Map();
    this.axes = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.connected = false;
  }

  isHeld(b) { return this.held.has(b); }

  poll(dt) {
    let pads = [];
    try { pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : bridged ? [bridged] : []; } catch { pads = []; }
    const pad = pads[0];
    if (!!pad !== this.connected) { this.connected = !!pad; this.onConnect?.(this.connected, pad?.id); }
    if (!pad) { this.held.clear(); this.axes = { lx: 0, ly: 0, rx: 0, ry: 0 }; return; }
    const dz = (v) => (Math.abs(v || 0) < 0.2 ? 0 : v);
    this.axes = { lx: dz(pad.axes[0]), ly: dz(pad.axes[1]), rx: dz(pad.axes[2]), ry: dz(pad.axes[3]) };
    const now = new Set();
    pad.buttons.forEach((b, i) => { if ((b.pressed || b.value > 0.5) && BUTTONS[i]) now.add(BUTTONS[i]); });
    if (this.stickNav) {
      if (this.axes.lx < -0.5) now.add('left'); if (this.axes.lx > 0.5) now.add('right');
      if (this.axes.ly < -0.5) now.add('up'); if (this.axes.ly > 0.5) now.add('down');
    }
    for (const b of [...this.held.keys()]) if (!now.has(b)) this.held.delete(b);
    for (const b of now) {
      if (!this.held.has(b)) { this.held.set(b, 0.4); this.onPress(b, false); continue; }
      if (!REPEAT.has(b)) continue;
      const t = this.held.get(b) - dt;
      if (t <= 0) { this.held.set(b, 0.08); this.onPress(b, true); } else this.held.set(b, t);
    }
  }
}
