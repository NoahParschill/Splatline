// Static dev server. `npm start` -> 127.0.0.1 only; `npm run start:lan` -> all interfaces (phone on same Wi-Fi).
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import serveStatic from 'serve-static';

const root = path.dirname(fileURLToPath(import.meta.url));
const lan = process.argv.includes('--lan');
const host = lan ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.PORT || 8767);

const serve = serveStatic(root, {
  index: ['index.html'],
  setHeaders(res) { res.setHeader('Cache-Control', 'no-cache'); },
});

const server = http.createServer((req, res) => {
  serve(req, res, () => { res.statusCode = 404; res.end('Not found'); });
});

server.listen(port, host, () => {
  console.log(`Paintball running at http://127.0.0.1:${port}`);
  if (lan) {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  on your network: http://${a.address}:${port}`);
    }
  }
});
