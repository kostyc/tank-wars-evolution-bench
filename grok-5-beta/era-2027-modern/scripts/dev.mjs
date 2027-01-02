// Development server only. The packaged app does not use it.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildGame, root } from './build.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

export function serve(port = 0) {
  const server = http.createServer(async (req, res) => {
    const name = new URL(req.url, 'http://x').pathname.replace(/^\/+/, '') || 'index.html';
    const file = path.join(root, 'dist', path.normalize(name));
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildGame();
  const s = await serve(Number(process.env.PORT) || 5173);
  console.log(`Dev server: http://127.0.0.1:${s.address().port}/  (try ?sim=1&seed=42&rounds=50 or ?autostart&autoplay&players=8)`);
}
