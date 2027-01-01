import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const distMacDir = path.join(projectRoot, 'dist-mac');
const appName = 'Tank Wars Evolution (1990s)';
const zipName = 'TankWarsEvolution-1990s-mac-arm64.zip';

function stripUnusedLocales(dir) {
  let removedCount = 0;
  function walk(current) {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (entry.name.endsWith('.lproj')) {
          if (entry.name !== 'en.lproj' && entry.name !== 'Base.lproj') {
            fs.rmSync(fullPath, { recursive: true, force: true });
            removedCount++;
          }
        } else {
          walk(fullPath);
        }
      }
    }
  }
  walk(dir);
  return removedCount;
}

async function main() {
  console.log('1. Building production web bundle...');
  execSync('npm run build', { cwd: projectRoot, stdio: 'inherit' });

  // Clean previous packaging output
  fs.rmSync(distMacDir, { recursive: true, force: true });
  fs.mkdirSync(distMacDir, { recursive: true });

  console.log('2. Packaging macOS arm64 .app with @electron/packager...');
  const appPaths = await packager({
    dir: projectRoot,
    name: appName,
    platform: 'darwin',
    arch: 'arm64',
    electronVersion: '28.3.3',
    appBundleId: 'com.tankwarsevolution.era1990s',
    appCategoryType: 'public.app-category.strategy-games',
    out: distMacDir,
    overwrite: true,
    asar: false,
    prune: false,
    ignore: [
      /^\/dist-mac($|\/)/,
      /^\/node_modules($|\/)/,
      /^\/src($|\/)/,
      /^\/tests($|\/)/,
      /^\/scripts($|\/)/,
      /^\/\.git($|\/)/,
      /^\/tsconfig\.json$/,
      /^\/vite\.config\.ts$/,
      /^\/index\.html$/,
      /^\/README\.md$/,
      /^\/DESIGN\.md$/,
      /^\/ERA-NOTES\.md$/,
    ],
  });

  const packagedFolder = appPaths[0];
  const builtAppPath = path.join(packagedFolder, `${appName}.app`);
  const finalAppPath = path.join(distMacDir, `${appName}.app`);

  if (!fs.existsSync(builtAppPath)) {
    throw new Error(`Expected .app bundle not found at ${builtAppPath}`);
  }

  fs.renameSync(builtAppPath, finalAppPath);
  fs.rmSync(packagedFolder, { recursive: true, force: true });

  console.log('3. Stripping unused non-English .lproj locales...');
  const removed = stripUnusedLocales(finalAppPath);
  console.log(`   Removed ${removed} unused .lproj locale folders.`);

  console.log(`4. Creating ${zipName} (preserving symlinks with zip -9 -y -r)...`);
  const zipPath = path.join(distMacDir, zipName);
  execSync(`zip -9 -y -r -q "${zipName}" "${appName}.app"`, {
    cwd: distMacDir,
    stdio: 'inherit',
  });

  const stat = fs.statSync(zipPath);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
  console.log(`Done! Packaged: ${finalAppPath}`);
  console.log(`Zipped: ${zipPath} (${stat.size} bytes / ${sizeMb} MiB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
