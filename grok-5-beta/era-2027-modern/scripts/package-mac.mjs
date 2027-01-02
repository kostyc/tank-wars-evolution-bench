// Builds the macOS arm64 app bundle and zip. Works on macOS and cross-packages from Linux.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { buildGame, root } from './build.mjs';
import { icns, zipDir } from './pack-utils.mjs';

const ERA = '2027';
const APP = `Tank Wars Evolution (${ERA}).app`;
const EXE = 'TankWarsEvolution';
const outDir = path.join(root, 'dist-mac');
const app = path.join(outDir, APP);
const zip = path.join(outDir, `TankWarsEvolution-${ERA}-mac-arm64.zip`);
const prebuilt = path.join(root, 'shell', 'prebuilt', `${EXE}-darwin-arm64`);
const has = (cmd) => spawnSync('which', [cmd]).status === 0;

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Tank Wars Evolution</string>
  <key>CFBundleDisplayName</key><string>Tank Wars Evolution (${ERA})</string>
  <key>CFBundleIdentifier</key><string>dev.tankwars.evolution2027</string>
  <key>CFBundleExecutable</key><string>${EXE}</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.strategy-games</string>
  <key>LSArchitecturePriority</key><array><string>arm64</string></array>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSSupportsAutomaticGraphicsSwitching</key><true/>
  <key>GCSupportsControllerUserInteraction</key><true/>
</dict>
</plist>
`;

console.log('1/4 Building game bundle');
await buildGame();
fs.rmSync(app, { recursive: true, force: true });
const C = path.join(app, 'Contents');
fs.mkdirSync(path.join(C, 'MacOS'), { recursive: true });
fs.mkdirSync(path.join(C, 'Resources'), { recursive: true });
fs.cpSync(path.join(root, 'dist'), path.join(C, 'Resources', 'game'), { recursive: true });
fs.writeFileSync(path.join(C, 'Info.plist'), plist);
fs.writeFileSync(path.join(C, 'PkgInfo'), 'APPL????');
fs.writeFileSync(path.join(C, 'Resources', 'AppIcon.icns'), icns());
fs.copyFileSync(path.join(root, 'THIRD-PARTY-LICENSES.txt'), path.join(C, 'Resources', 'THIRD-PARTY-LICENSES.txt'));

console.log('2/4 Building native arm64 host');
const exe = path.join(C, 'MacOS', EXE);
let built = false;
if (spawnSync('go', ['version']).status === 0) {
  const r = spawnSync('go', ['build', '-trimpath', '-ldflags', '-s -w', '-o', exe, '.'], {
    cwd: path.join(root, 'shell'), stdio: 'inherit', env: { ...process.env, CGO_ENABLED: '0', GOOS: 'darwin', GOARCH: 'arm64' },
  });
  built = r.status === 0;
  if (built && process.argv.includes('--update-prebuilt')) { fs.mkdirSync(path.dirname(prebuilt), { recursive: true }); fs.copyFileSync(exe, prebuilt); }
}
if (!built) {
  if (!fs.existsSync(prebuilt)) throw new Error('Go toolchain unavailable and no prebuilt host found');
  console.log('    Using prebuilt host from shell/prebuilt/');
  fs.copyFileSync(prebuilt, exe);
}
fs.chmodSync(exe, 0o755);
const head = fs.readFileSync(exe).subarray(0, 8);
if (head.readUInt32LE(0) !== 0xfeedfacf || head.readUInt32LE(4) !== 0x0100000c) throw new Error('Host binary is not Mach-O arm64');

console.log('3/4 Ad-hoc signing (no developer account)');
async function rcodesign() {
  if (has('rcodesign')) return 'rcodesign';
  const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
  if (process.platform !== 'linux' || !arch) return null;
  const name = `apple-codesign-0.29.0-${arch}-unknown-linux-musl`, cache = path.join(root, '.cache');
  const bin = path.join(cache, name, 'rcodesign');
  if (fs.existsSync(bin)) return bin;
  try {
    fs.mkdirSync(cache, { recursive: true });
    const res = await fetch(`https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/0.29.0/${name}.tar.gz`);
    if (!res.ok) return null;
    const tgz = path.join(cache, 'rc.tgz');
    fs.writeFileSync(tgz, Buffer.from(await res.arrayBuffer()));
    execFileSync('tar', ['xzf', tgz, '-C', cache]);
    return fs.existsSync(bin) ? bin : null;
  } catch { return null; }
}
if (process.platform === 'darwin') execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
else {
  const rc = await rcodesign();
  if (rc) execFileSync(rc, ['sign', app], { stdio: ['ignore', 'ignore', 'inherit'] });
  else console.log('    rcodesign unavailable; keeping the linker ad-hoc signature');
}

console.log('4/4 Zipping');
fs.rmSync(zip, { force: true });
zipDir(app, zip);
console.log(`\n${path.relative(root, app)}\n${path.relative(root, zip)} (${(fs.statSync(zip).size / 1e6).toFixed(2)} MB)`);
