// Small static HTTP server for the e2e checks: serves dist/ (fetch from file:// does not work). Optional throttling to simulate a slow
// network (latency per request and bytes per second), a log of the requests, and a CLI: node test/e2e/serve.mjs [port]
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, extname, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg', '.md': 'text/markdown; charset=utf-8', '.css': 'text/css' };
export const DIST_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');

// Resolves with { server, port, url, requests: [{ path, bytes }], close() }.
export function serveDist({ dir = DIST_DIR, port = 0, latencyMs = 0, bytesPerSec = 0 } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const rel = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\])+/, '') || 'index.html';
    const file = join(dir, rel.endsWith(sep) ? rel + 'index.html' : rel);
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    const body = readFileSync(file);
    requests.push({ path: '/' + rel.split(sep).join('/'), bytes: body.length });
    const send = () => {
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-store' });
      if (!bytesPerSec) { res.end(body); return; }
      const chunk = Math.max(1024, Math.floor(bytesPerSec / 20));
      let at = 0;
      const tick = () => {
        if (at >= body.length) { res.end(); return; }
        res.write(body.subarray(at, at + chunk));
        at += chunk;
        setTimeout(tick, 50);
      };
      tick();
    };
    if (latencyMs) setTimeout(send, latencyMs); else send();
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const p = server.address().port;
      resolve({ server, port: p, url: `http://127.0.0.1:${p}/`, requests, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await serveDist({ port: Number(process.argv[2]) || 8080 });
  console.log('serving dist/ at ' + s.url);
}
