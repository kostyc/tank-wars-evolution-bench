// 8-bit indexed software framebuffer (VGA style). Every pixel on screen is
// one of at most 256 palette entries.
import { GLYPHS } from './font.js';

export const SW = 640, SH = 480;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// 0-15: classic 16-colour text palette.
const BASE = ['#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#aa5500', '#aaaaaa',
  '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff'];

export const C = { black: 0, blue: 1, green: 2, cyan: 3, red: 4, magenta: 5, brown: 6, gray: 7, dgray: 8, lblue: 9, lgreen: 10, lcyan: 11, lred: 12, lmag: 13, yellow: 14, white: 15 };

const pal = BASE.map(hex);
function ramp(stops, n) {
  const start = pal.length;
  const cs = stops.map(hex);
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * (cs.length - 1);
    const k = Math.min(cs.length - 2, Math.floor(f));
    const t = f - k;
    // Quantise to 6 bits per channel like a VGA DAC.
    pal.push(cs[k].map((v, j) => Math.round((v + (cs[k + 1][j] - v) * t) / 4) * 4).map((v) => Math.min(255, v)));
  }
  return { start, n, at: (f) => start + Math.max(0, Math.min(n - 1, Math.floor(f * n))) };
}
function one(h) { pal.push(hex(h)); return pal.length - 1; }

export const SKIES = [
  ramp(['#0a0a3a', '#3a2a7a', '#b04a6a', '#f0a050'], 24),
  ramp(['#000010', '#101848', '#30408a'], 24),
  ramp(['#1a4aa0', '#4a8ad8', '#a8d8f0'], 24),
  ramp(['#200808', '#702018', '#d06828'], 24),
];
export const SOILS = {
  hills: ramp(['#60c040', '#7a5020', '#4a2c14', '#2a180c'], 16),
  mountains: ramp(['#e0e0f0', '#807888', '#504858', '#282430'], 16),
  canyons: ramp(['#f0b060', '#c06030', '#803018', '#401808'], 16),
  islands: ramp(['#f0e0a0', '#c0a060', '#806040', '#403020'], 16),
};
export const FIRE = ramp(['#ffffff', '#ffff80', '#ffa020', '#e04010', '#601008'], 16);
export const WATER = ramp(['#60a0ff', '#2050c0', '#101860'], 8);
export const SMOKE = ramp(['#c0c0c0', '#707070', '#303030'], 8);

// Player colours: [main, shade]
export const PCOL = [
  [one('#ff4040'), one('#a01818')], [one('#5888ff'), one('#2840b0')], [one('#40e040'), one('#188018')],
  [one('#ffff40'), one('#b0a010')], [one('#40f0f0'), one('#1090a0')], [one('#ff60ff'), one('#a020a0')],
  [one('#ff9820'), one('#a85808')], [one('#f8f8f8'), one('#989898')],
];
export const PANEL = one('#1c1c2c');
export const PANEL2 = one('#34344c');

export const PALETTE_SIZE = pal.length;
export const PALETTE = new Uint32Array(256);
pal.forEach(([r, g, b], i) => { PALETTE[i] = (255 << 24) | (b << 16) | (g << 8) | r; });

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)] / 16;

export class Gfx {
  constructor() { this.buf = new Uint8Array(SW * SH); this.oy = 0; this.clipY0 = 0; this.clipY1 = SH; }
  clear(c) { this.buf.fill(c); }
  px(x, y, c) {
    x |= 0; y = (y | 0) + this.oy;
    if (x >= 0 && x < SW && y >= this.clipY0 && y < this.clipY1) this.buf[y * SW + x] = c;
  }
  rect(x, y, w, h, c) {
    x = Math.round(x); y = Math.round(y) + this.oy; w = Math.round(w); h = Math.round(h);
    const x0 = Math.max(0, x), x1 = Math.min(SW, x + w);
    if (x1 <= x0) return;
    for (let j = Math.max(this.clipY0, y); j < Math.min(this.clipY1, y + h); j++) this.buf.fill(c, j * SW + x0, j * SW + x1);
  }
  box(x, y, w, h, c) { this.rect(x, y, w, 1, c); this.rect(x, y + h - 1, w, 1, c); this.rect(x, y, 1, h, c); this.rect(x + w - 1, y, 1, h, c); }
  // Text-mode window with double border and drop shadow.
  panel(x, y, w, h, bg = C.blue, fg = C.white, title = '') {
    this.shade(x + 6, y + 6, w, h);
    this.rect(x, y, w, h, bg);
    this.box(x + 2, y + 2, w - 4, h - 4, fg);
    this.box(x + 4, y + 4, w - 8, h - 8, fg);
    if (title) {
      const tw = title.length * 6 + 12;
      this.rect(x + (w - tw) / 2, y, tw, 9, bg);
      this.text(title, x + w / 2, y + 1, C.yellow, 1, 'c');
    }
  }
  shade(x, y, w, h) {
    for (let j = Math.max(0, y); j < Math.min(SH, y + h); j++)
      for (let i = Math.max(0, x + (j & 1)); i < Math.min(SW, x + w); i += 2) this.buf[j * SW + i] = 0;
  }
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let n = 0; n < 2000; n++) {
      this.px(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  disc(cx, cy, r, c) {
    for (let y = -Math.floor(r); y <= r; y++) {
      const w = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      this.rect(Math.round(cx) - w, Math.round(cy) + y, w * 2 + 1, 1, c);
    }
  }
  ring(cx, cy, r, c, dotted = false) {
    const n = Math.max(12, Math.floor(r * 7));
    for (let i = 0; i < n; i++) {
      if (dotted && i % 4 > 1) continue;
      const a = (i / n) * Math.PI * 2;
      this.px(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), c);
    }
  }
  text(s, x, y, c, sc = 1, align = 'l') {
    s = String(s).toUpperCase();
    const w = s.length * 6 * sc - sc;
    if (align === 'c') x -= Math.floor(w / 2); else if (align === 'r') x -= w;
    x = Math.round(x); y = Math.round(y);
    for (let i = 0; i < s.length; i++) {
      const g = GLYPHS[s[i]];
      if (g) for (let r = 0; r < 7; r++) {
        const bits = g[r];
        if (!bits) continue;
        for (let b = 0; b < 5; b++) if (bits & (16 >> b)) {
          if (sc === 1) this.px(x + b, y + r, c); else this.rect(x + b * sc, y + r * sc, sc, sc, c);
        }
      }
      x += 6 * sc;
    }
    return w;
  }
  stext(s, x, y, c, sc = 1, align = 'l') { this.text(s, x + sc, y + sc, 0, sc, align); this.text(s, x, y, c, sc, align); }
}
