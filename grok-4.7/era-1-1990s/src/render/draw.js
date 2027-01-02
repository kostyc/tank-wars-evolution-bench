import { VIEW_H, VIEW_W, WORLD_H } from "../sim/constants.js";
import { isSolid } from "../sim/terrain.js";
import { drawText, textWidth } from "./font.js";
import { PAL, fillRect, putPixel } from "./palette.js";

export function createBuffer() {
  const canvas = document.createElement("canvas");
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ctx = canvas.getContext("2d", { alpha: false });
  const img = ctx.createImageData(VIEW_W, VIEW_H);
  return { canvas, ctx, img };
}

export function blit(buf) {
  buf.ctx.putImageData(buf.img, 0, 0);
}

export function put(buf, x, y, idx) {
  putPixel(buf.img, VIEW_W, x | 0, y | 0, idx);
}

export function rect(buf, x, y, w, h, idx) {
  fillRect(buf.img, VIEW_W, x | 0, y | 0, w | 0, h | 0, idx);
}

export function text(buf, x, y, str, color = 15) {
  drawText((px, py, c) => put(buf, px, py, c), x, y, str, color);
}

export function textCenter(buf, y, str, color = 15) {
  const x = Math.floor((VIEW_W - textWidth(str)) / 2);
  text(buf, x, y, str, color);
}

export function clear(buf, idx = 0) {
  const d = buf.img.data;
  const c = PAL[idx];
  for (let i = 0; i < d.length; i += 4) {
    d[i] = c[0];
    d[i + 1] = c[1];
    d[i + 2] = c[2];
    d[i + 3] = 255;
  }
}

export function drawSky(buf, flash) {
  if (flash > 0) {
    clear(buf, 15);
    return;
  }
  for (let y = 0; y < WORLD_H; y++) {
    const band = 16 + Math.min(31, Math.floor((y / WORLD_H) * 28));
    for (let x = 0; x < VIEW_W; x++) put(buf, x, y, band);
  }
}

export function drawTerrain(buf, terrain) {
  if (!terrain) return;
  for (let x = 0; x < terrain.w; x++) {
    let seen = false;
    for (let y = 0; y < terrain.h; y++) {
      if (terrain.waterline != null && y >= terrain.waterline && !isSolid(terrain, x, y)) {
        put(buf, x, y, 112 + ((x + y) & 7));
        continue;
      }
      if (isSolid(terrain, x, y)) {
        const depth = seen ? 48 + Math.min(31, Math.floor((y / terrain.h) * 20)) : 80 + (x & 7);
        put(buf, x, y, seen ? 48 + ((x * 3 + y) & 15) : 82);
        seen = true;
        void depth;
      }
    }
  }
}

export function drawTank(buf, tank, current) {
  if (!tank.alive) return;
  const color = 144 + tank.id;
  const x = Math.round(tank.x);
  const y = Math.round(tank.y);
  rect(buf, x - 7, y - 6, 14, 6, color);
  rect(buf, x - 5, y - 9, 10, 4, color);
  rect(buf, x - 8, y - 2, 16, 2, 8);
  const rad = (tank.angle * Math.PI) / 180;
  for (let i = 0; i < 10; i++) {
    put(buf, x + Math.cos(rad) * i, y - 7 - Math.sin(rad) * i, 15);
  }
  if (tank.activeShield) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      put(buf, x + Math.cos(ang) * 11, y - 5 + Math.sin(ang) * 8, tank.activeShield === "deflector" ? 252 : 11);
    }
  }
  if (current) {
    put(buf, x, y - 14, 254);
    put(buf, x - 1, y - 13, 254);
    put(buf, x + 1, y - 13, 254);
  }
  const hpW = Math.round((tank.hp / 100) * 14);
  rect(buf, x - 7, y - 16, 14, 2, 8);
  rect(buf, x - 7, y - 16, hpW, 2, tank.hp > 40 ? 10 : 12);
}

export function drawProjectile(buf, p) {
  put(buf, p.x, p.y, p.tracer ? 252 : 254);
  put(buf, p.x + 1, p.y, 253);
}

export function drawFires(buf, fires) {
  for (const f of fires) {
    put(buf, f.x, f.y - 1, 253);
    put(buf, f.x, f.y - 2, 254);
    put(buf, f.x + 1, f.y - 1, 12);
  }
}

export function drawHudBar(buf) {
  rect(buf, 0, WORLD_H, VIEW_W, VIEW_H - WORLD_H, 1);
  rect(buf, 0, WORLD_H, VIEW_W, 1, 15);
}

export function drawPanel(buf, x, y, w, h, title) {
  rect(buf, x, y, w, h, 0);
  for (let i = 0; i < w; i++) {
    put(buf, x + i, y, 15);
    put(buf, x + i, y + h - 1, 15);
  }
  for (let i = 0; i < h; i++) {
    put(buf, x, y + i, 15);
    put(buf, x + w - 1, y + i, 15);
  }
  if (title) text(buf, x + 8, y + 6, title, 14);
}

export function drawLegend(buf, collapsed) {
  if (collapsed) {
    text(buf, 8, 468, "H HELP  ` LEGEND", 7);
    return;
  }
  text(buf, 8, 452, "ARROWS AIM  SPACE FIRE  TAB/QE WPN  A/D MOVE  S SHIELD", 7);
  text(buf, 8, 462, "T TRACER  P PAUSE  ESC MENU  H HELP  F FULL  ` HIDE", 7);
}
