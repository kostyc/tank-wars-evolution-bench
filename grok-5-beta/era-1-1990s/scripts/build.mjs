#!/usr/bin/env node
// Zero-dependency bundler: inlines the ES modules into one self-contained HTML file.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function bundle() {
  const mods = new Map();
  const visit = (file) => {
    if (mods.has(file)) return;
    mods.set(file, '');
    const id = JSON.stringify(relative(ROOT, file));
    let src = readFileSync(file, 'utf8');
    const names = [];
    src = src.replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';/gm, (_, list, spec) => {
      const dep = resolve(dirname(file), spec);
      visit(dep);
      return `const {${list.replace(/\s+as\s+/g, ': ')}} = __req(${JSON.stringify(relative(ROOT, dep))});`;
    });
    src = src.replace(/^export\s+(async\s+)?(function|class|const|let)\s+([A-Za-z_$][\w$]*)/gm, (m, a, kind, name) => {
      names.push(name);
      return `${a || ''}${kind} ${name}`;
    });
    // Handle `export const A = 1, B = 2;`
    for (const m of readFileSync(file, 'utf8').matchAll(/^export const (\w+) = [^,;{[(]+, (\w+) =/gm)) names.push(m[2]);
    if (/^(import|export)\s/m.test(src)) throw new Error(`unsupported module syntax in ${file}`);
    mods.delete(file);
    mods.set(file, `__def(${id}, function () {\n${src}\nreturn { ${names.join(', ')} };\n});`);
  };
  const entry = resolve(ROOT, 'src/main.js');
  visit(entry);
  const js = `(function(){'use strict';const D={},C={};function __def(i,f){D[i]=f}function __req(i){return C[i]||(C[i]=D[i]())}\n${[...mods.values()].join('\n')}\n__req(${JSON.stringify(relative(ROOT, entry))});})();`;
  return readFileSync(resolve(ROOT, 'src/index.html'), 'utf8').replace('/*BUNDLE*/', () => js);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(resolve(ROOT, 'build'), { recursive: true });
  writeFileSync(resolve(ROOT, 'build/index.html'), bundle());
  console.log('Built build/index.html');
}
