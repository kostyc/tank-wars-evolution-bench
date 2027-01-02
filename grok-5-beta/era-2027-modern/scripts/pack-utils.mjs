// Dependency-free helpers for packaging: PNG/ICNS icon and ZIP writer.
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
const inBox = (x, y, cx, cy, w, h, r) => { const dx = Math.max(Math.abs(x - cx) - w + r, 0), dy = Math.max(Math.abs(y - cy) - h + r, 0); return dx * dx + dy * dy <= r * r; };
const segDist = (x, y, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay; const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy))); return Math.hypot(x - ax - vx * t, y - ay - vy * t); };

function iconPixel(x, y) {
  if (!inBox(x, y, 0.5, 0.5, 0.41, 0.41, 0.09)) return null;
  let c = mix([20, 28, 70], [255, 130, 60], (y - 0.1) / 0.6);
  const sd = Math.hypot(x - 0.68, y - 0.36);
  c = mix(c, [255, 220, 150], Math.exp(-sd * 9) * 0.8);
  if (sd < 0.07) c = [255, 240, 210];
  // ballistic arc
  const t = (x - 0.47) / 0.36;
  if (t > 0 && t < 1 && Math.floor(t * 14) % 2 === 0 && Math.abs(y - (0.5 - 1.1 * t + 1.25 * t * t)) < 0.012) c = [255, 255, 255];
  const hill = 0.7 + 0.03 * Math.sin(x * 9);
  if (y > hill) c = mix([60, 110, 50], [40, 28, 22], (y - hill) * 8);
  if (segDist(x, y, 0.36, 0.6, 0.48, 0.5) < 0.016) c = [200, 205, 215];
  if (inBox(x, y, 0.35, 0.605, 0.06, 0.03, 0.02)) c = [255, 150, 60];
  if (inBox(x, y, 0.35, 0.65, 0.12, 0.03, 0.015)) c = [240, 100, 50];
  if (inBox(x, y, 0.35, 0.69, 0.13, 0.03, 0.03)) c = [30, 32, 40];
  for (let i = 0; i < 5; i++) if (Math.hypot(x - (0.26 + i * 0.045), y - 0.69) < 0.016) c = [130, 135, 145];
  return c;
}

export function iconPng(size) {
  const buf = Buffer.alloc(size * size * 4), ss = 2;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
      const c = iconPixel((i + (sx + 0.5) / ss) / size, (j + (sy + 0.5) / ss) / size);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const o = (j * size + i) * 4;
    if (a) { buf[o] = r / a; buf[o + 1] = g / a; buf[o + 2] = b / a; buf[o + 3] = (255 * a) / (ss * ss); }
  }
  return png(size, buf);
}

export function icns() {
  const parts = [['ic07', 128], ['ic08', 256], ['ic09', 512]].map(([t, s]) => {
    const d = iconPng(s), h = Buffer.alloc(8); h.write(t); h.writeUInt32BE(d.length + 8, 4); return Buffer.concat([h, d]);
  });
  const body = Buffer.concat(parts), h = Buffer.alloc(8); h.write('icns'); h.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([h, body]);
}

/** Zip a directory, preserving Unix permissions. */
export function zipDir(dir, out) {
  const entries = [];
  const walk = (p, name) => {
    const st = fs.statSync(p);
    if (st.isDirectory()) { entries.push({ name: name + '/', dir: true }); for (const f of fs.readdirSync(p).sort()) walk(path.join(p, f), `${name}/${f}`); }
    else entries.push({ name, data: fs.readFileSync(p), mode: st.mode & 0o777 });
  };
  walk(dir, path.basename(dir));
  const locals = [], central = [];
  let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name), raw = e.data || Buffer.alloc(0);
    const comp = e.dir ? raw : zlib.deflateRawSync(raw, { level: 9 });
    const method = e.dir ? 0 : 8, crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6); lh.writeUInt16LE(method, 8); lh.writeUInt16LE(0x5e22, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(0x0314, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8); ch.writeUInt16LE(method, 10); ch.writeUInt16LE(0x5e22, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE((((e.dir ? 0o040755 : 0o100000 | e.mode) << 16) | (e.dir ? 0x10 : 0)) >>> 0, 38); ch.writeUInt32LE(off, 42);
    locals.push(lh, name, comp); central.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  fs.writeFileSync(out, Buffer.concat([...locals, cd, end]));
}
