#!/usr/bin/env node
// Builds "Tank Wars Evolution (1990s).app" for Apple Silicon and zips it.
// Works on macOS and Linux with nothing but Node.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { ROOT, bundle } from './build.mjs';

const APP = 'Tank Wars Evolution (1990s).app';
const EXE = 'TankWarsEvolution';
const OUT = resolve(ROOT, 'dist-mac');
const ZIP = join(OUT, 'TankWarsEvolution-1990s-mac-arm64.zip');

// ---------- native host ----------
function hostBinary() {
  const src = resolve(ROOT, 'mac/host.c');
  const pre = resolve(ROOT, 'mac/prebuilt/host-arm64');
  const stamp = resolve(ROOT, 'mac/prebuilt/host.sha256');
  const hash = createHash('sha256').update(readFileSync(src)).digest('hex');
  const fresh = existsSync(pre) && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === hash;
  if (fresh && !process.env.REBUILD_HOST) return readFileSync(pre);
  mkdirSync(resolve(ROOT, 'mac/prebuilt'), { recursive: true });
  if (process.platform === 'darwin' && !process.env.ZIG) {
    execFileSync('cc', ['-arch', 'arm64', '-mmacosx-version-min=11.0', '-O2', '-o', pre, src, '-lobjc'], { stdio: 'inherit' });
    execFileSync('codesign', ['--force', '-s', '-', pre], { stdio: 'inherit' });
  } else {
    // Zig's linker applies the ad-hoc signature arm64 macOS requires.
    execFileSync(process.env.ZIG || 'zig', ['cc', '-target', 'aarch64-macos.11.0', '-O2', '-s', '-o', pre, src, resolve(ROOT, 'mac/libobjc.tbd')], { stdio: 'inherit' });
  }
  writeFileSync(stamp, `${hash}\n`);
  return readFileSync(pre);
}

function inspectMachO(b) {
  const magic = b.readUInt32LE(0), cpu = b.readUInt32LE(4), ncmds = b.readUInt32LE(16);
  let off = 32, signed = false;
  const libs = [];
  for (let i = 0; i < ncmds; i++) {
    const cmd = b.readUInt32LE(off), size = b.readUInt32LE(off + 4);
    if (cmd === 0x1d) signed = true;
    if (cmd === 0xc) { const s = off + b.readUInt32LE(off + 8); libs.push(b.toString('utf8', s, b.indexOf(0, s))); }
    off += size;
  }
  return { machO64: magic === 0xfeedfacf, arm64: cpu === 0x0100000c, signed, libs };
}

// ---------- crc / png / icns ----------
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const x of buf) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function iconPixel(x, y) { // 32x32 pixel art
  const dx = Math.max(4 - x, x - 27, 0), dy = Math.max(4 - y, y - 27, 0);
  if (x < 1 || y < 1 || x > 30 || y > 30 || dx + dy > 4) return [0, 0, 0, 0];
  const hill = 22 + Math.round(Math.sin(x / 5) * 1.5);
  const bx = x - 23, by = y - 9, bd = Math.hypot(bx, by);
  if (bd < 2.5) return [255, 255, 255, 255];
  if (bd < 4.5) return [255, 220, 60, 255];
  if (bd < 6) return [240, 110, 30, 255];
  if (x >= 6 && x <= 19 && y >= 19 && y <= 21) return (x + y) % 3 ? [60, 60, 60, 255] : [150, 150, 150, 255];
  if (x >= 7 && x <= 18 && y >= 16 && y <= 18) return y === 18 ? [160, 24, 24, 255] : [255, 64, 64, 255];
  if (x >= 10 && x <= 15 && y >= 13 && y <= 15) return [255, 64, 64, 255];
  if (x >= 15 && x <= 19 && Math.abs(y - (14 - (x - 15))) < 1) return [255, 120, 120, 255];
  if (y >= Math.max(hill, x < 21 ? 22 : 0)) return y === hill ? [96, 192, 64, 255] : (x * 7 + y * 13) % 5 ? [122, 80, 32, 255] : [90, 56, 24, 255];
  return y < 10 ? [20, 20, 80, 255] : y < 16 ? [70, 45, 130, 255] : [170, 75, 105, 255];
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    raw.set(iconPixel(Math.floor((x * 32) / size), Math.floor((y * 32) / size)), y * (size * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function icns() {
  const parts = [['ic07', 128], ['ic08', 256], ['ic09', 512]].map(([t, s]) => {
    const d = png(s), h = Buffer.alloc(8); h.write(t); h.writeUInt32BE(d.length + 8, 4); return Buffer.concat([h, d]);
  });
  const body = Buffer.concat(parts), h = Buffer.alloc(8);
  h.write('icns'); h.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([h, body]);
}

// ---------- zip with Unix permissions ----------
function zip(entries) {
  const local = [], central = [];
  let off = 0;
  for (const { name, data, mode } of entries) {
    const nm = Buffer.from(name), dir = name.endsWith('/');
    const raw = data || Buffer.alloc(0), comp = dir ? raw : deflateRawSync(raw, { level: 9 }), crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(dir ? 0 : 8, 8); lh.writeUInt16LE(0x5e21, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(0x0314, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(dir ? 0 : 8, 10); ch.writeUInt16LE(0x5e21, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28);
    ch.writeUInt32LE((((dir ? 0o040000 : 0o100000) | mode) << 16) >>> 0, 38); ch.writeUInt32LE(off, 42);
    local.push(lh, nm, comp); central.push(ch, nm);
    off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, end]);
}

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleExecutable</key><string>${EXE}</string>
  <key>CFBundleIdentifier</key><string>local.tankwarsevolution.era1990s</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>Tank Wars Evolution</string>
  <key>CFBundleDisplayName</key><string>Tank Wars Evolution (1990s)</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.strategy-games</string>
  <key>LSArchitecturePriority</key><array><string>arm64</string></array>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSSupportsAutomaticGraphicsSwitching</key><true/>
</dict>
</plist>
`;

const bin = hostBinary();
const info = inspectMachO(bin);
if (!info.machO64 || !info.arm64 || !info.signed) throw new Error(`bad host binary: ${JSON.stringify(info)}`);

const files = [
  ['Contents/Info.plist', Buffer.from(plist), 0o644],
  ['Contents/PkgInfo', Buffer.from('APPL????'), 0o644],
  [`Contents/MacOS/${EXE}`, bin, 0o755],
  ['Contents/Resources/index.html', Buffer.from(bundle()), 0o644],
  ['Contents/Resources/AppIcon.icns', icns(), 0o644],
];
const appDir = join(OUT, APP);
rmSync(appDir, { recursive: true, force: true });
const dirs = ['', 'Contents/', 'Contents/MacOS/', 'Contents/Resources/'];
for (const d of dirs) mkdirSync(join(appDir, d), { recursive: true });
for (const [f, d, m] of files) { writeFileSync(join(appDir, f), d); chmodSync(join(appDir, f), m); }

let entries = [...dirs.map((d) => ({ name: `${APP}/${d}`, mode: 0o755 })), ...files.map(([f, data, mode]) => ({ name: `${APP}/${f}`, data, mode }))];
const has = (c) => { try { execFileSync('which', [c], { stdio: 'ignore' }); return true; } catch { return false; } };
const rcodesign = process.env.RCODESIGN || 'rcodesign';
const sealer = process.platform === 'darwin' ? ['codesign', '--force', '--deep', '-s', '-', appDir] : has(rcodesign) ? [rcodesign, 'sign', appDir] : null;
if (sealer) {
  // Seal the whole bundle with an ad-hoc signature when a signer is available.
  execFileSync(sealer[0], sealer.slice(1), { stdio: 'ignore' });
  const walk = (rel) => readdirSync(join(appDir, rel), { withFileTypes: true }).flatMap((e) => {
    const r = `${rel}${e.name}`;
    return e.isDirectory() ? [{ name: `${APP}/${r}/`, mode: 0o755 }, ...walk(`${r}/`)] : [{ name: `${APP}/${r}`, data: readFileSync(join(appDir, r)), mode: statSync(join(appDir, r)).mode & 0o777 }];
  });
  entries = [{ name: `${APP}/`, mode: 0o755 }, ...walk('')];
}
writeFileSync(ZIP, zip(entries));
console.log(`Built dist-mac/${APP}`);
console.log(`Host: Mach-O arm64, ad-hoc signed, links ${info.libs.join(', ')}`);
console.log(`Zipped dist-mac/${ZIP.split('/').pop()} (${(statSync(ZIP).size / 1024).toFixed(0)} KB)`);
