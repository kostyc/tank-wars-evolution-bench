import { build } from 'esbuild';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const options = {
  absWorkingDir: root,
  entryPoints: { game: 'src/main.js' },
  bundle: true,
  format: 'iife',
  target: ['safari16'],
  outdir: 'dist',
  minify: true,
  legalComments: 'eof',
  logLevel: 'warning',
};

export async function buildGame() {
  rmSync(path.join(root, 'dist'), { recursive: true, force: true });
  mkdirSync(path.join(root, 'dist'), { recursive: true });
  await build(options);
  copyFileSync(path.join(root, 'src/index.html'), path.join(root, 'dist/index.html'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildGame();
  console.log('Built dist/');
}
