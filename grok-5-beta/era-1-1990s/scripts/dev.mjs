#!/usr/bin/env node
// Dev server for testing in a browser. Not used by the packaged app.
import { createServer } from 'node:http';
import { bundle } from './build.mjs';

export function startServer(port = 8080) {
  const server = createServer((req, res) => {
    if (req.url.startsWith('/favicon')) { res.writeHead(204); res.end(); return; }
    try {
      const html = bundle();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(html);
    } catch (e) { res.writeHead(500); res.end(String(e.stack)); }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('dev.mjs')) {
  const port = Number(process.env.PORT || 8080);
  await startServer(port);
  console.log(`Dev mode: http://127.0.0.1:${port}/`);
  console.log(`Sim:      http://127.0.0.1:${port}/?sim=1&seed=1990&rounds=50`);
  console.log(`Autoplay: http://127.0.0.1:${port}/?autoplay=1&turbo=10&rounds=10`);
}
