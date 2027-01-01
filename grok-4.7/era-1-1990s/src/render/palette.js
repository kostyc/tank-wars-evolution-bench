/** 256-color VGA-style palette. Index 0 is black. */

function rgb(r, g, b) {
  return [(r >> 2) << 2, (g >> 2) << 2, (b >> 2) << 2];
}

export function buildPalette() {
  const pal = new Array(256);
  pal[0] = rgb(0, 0, 0);
  pal[1] = rgb(0, 0, 168);
  pal[2] = rgb(0, 168, 0);
  pal[3] = rgb(0, 168, 168);
  pal[4] = rgb(168, 0, 0);
  pal[5] = rgb(168, 0, 168);
  pal[6] = rgb(168, 84, 0);
  pal[7] = rgb(168, 168, 168);
  pal[8] = rgb(84, 84, 84);
  pal[9] = rgb(84, 84, 252);
  pal[10] = rgb(84, 252, 84);
  pal[11] = rgb(84, 252, 252);
  pal[12] = rgb(252, 84, 84);
  pal[13] = rgb(252, 84, 252);
  pal[14] = rgb(252, 252, 84);
  pal[15] = rgb(252, 252, 252);

  for (let i = 0; i < 32; i++) {
    const t = i / 31;
    pal[16 + i] = rgb(20 + t * 40, 40 + t * 80, 90 + t * 140);
  }
  for (let i = 0; i < 32; i++) {
    const t = i / 31;
    pal[48 + i] = rgb(70 + t * 90, 42 + t * 50, 16 + t * 20);
  }
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    pal[80 + i] = rgb(20 + t * 30, 70 + t * 80, 20 + t * 20);
  }
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    pal[96 + i] = rgb(180 + t * 75, 40 + t * 80, 8);
  }
  for (let i = 0; i < 16; i++) {
    pal[112 + i] = rgb(20, 40 + i * 8, 120 + i * 6);
  }
  for (let i = 0; i < 16; i++) {
    pal[128 + i] = rgb(40 + i * 12, 40 + i * 12, 48 + i * 12);
  }
  const player = [
    [232, 72, 72],
    [72, 160, 232],
    [72, 200, 72],
    [232, 208, 72],
    [232, 136, 72],
    [200, 72, 232],
    [72, 232, 208],
    [232, 232, 232],
  ];
  for (let i = 0; i < 8; i++) pal[144 + i] = rgb(...player[i]);
  for (let i = 152; i < 256; i++) {
    const v = ((i - 152) * 2) & 255;
    pal[i] = rgb(v, v, v);
  }
  pal[255] = rgb(255, 255, 255);
  pal[254] = rgb(255, 255, 0);
  pal[253] = rgb(255, 80, 0);
  pal[252] = rgb(0, 255, 255);
  pal[251] = rgb(0, 200, 0);
  pal[250] = rgb(180, 180, 180);
  return pal;
}

export const PAL = buildPalette();

export function nearestIndex(r, g, b) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < 256; i++) {
    const p = PAL[i];
    const d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function putPixel(img, w, x, y, idx) {
  if (x < 0 || y < 0 || x >= w || y >= img.height) return;
  const o = (y * w + x) * 4;
  const c = PAL[idx] || PAL[0];
  img.data[o] = c[0];
  img.data[o + 1] = c[1];
  img.data[o + 2] = c[2];
  img.data[o + 3] = 255;
}

export function fillRect(img, w, x, y, rw, rh, idx) {
  for (let yy = y; yy < y + rh; yy++) {
    for (let xx = x; xx < x + rw; xx++) putPixel(img, w, xx, yy, idx);
  }
}
