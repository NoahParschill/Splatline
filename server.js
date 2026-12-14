// Game server: static files + multiplayer rooms over a WebSocket at /net (same port, so one
// tunnel or HTTPS host carries both and no port has to be opened).
// `npm start` -> 127.0.0.1 only; `npm run start:lan` -> all interfaces (phone on same Wi-Fi).
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import serveStatic from 'serve-static';
import { WebSocketServer } from 'ws';
import { Rooms } from './src/net/Rooms.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const lan = process.argv.includes('--lan');
const publicGame = process.argv.includes('--public-game');
const host = lan ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.PORT || 8767);

const serve = serveStatic(root, {
  index: ['index.html'],
  // Game code, styles and pages are never cached: a reload always gets the files as they are now
  // (a tab that kept old modules next to new ones showed half-updated features). Libraries may be cached.
  etag: true,
  setHeaders(res, file) {
    // Blender models (assets/models) are revalidated by their etag: downloaded again only when changed
    const lib = file.includes(`${path.sep}node_modules${path.sep}`) || file.includes(`${path.sep}vendor${path.sep}`) || file.includes(`${path.sep}models${path.sep}`);
    res.setHeader('Cache-Control', lib ? 'no-cache' : 'no-store');
  },
});

// A public tunnel only needs the game client, models and previews. Keep development
// files, local reports and logs out of the static file server in this mode.
const gamePath = /^\/(?:index\.html|style\.css|icon\.svg|manifest\.webmanifest|src\/(?:[\w-]+\/)*[\w-]+\.js|assets\/(?:models\/[\w-]+\.glb|maps\/(?:[\w-]+\.jpg|loading\/[\w-]+\.webp)|undercover\/(?:case\.css|voices\.wav|(?:mask|lens|badge|vial|watch|sand|echo|beacon|census|seal|ward|lift|frame|glove|fog|hush|theft|bell|nova|phoenix|prism|confetti|swap|eclipse)\.png))|node_modules\/three\/(?:build|examples\/jsm)\/(?:[\w-]+\/)*[\w.-]+\.js)?$/;
const server = http.createServer((req, res) => {
  if (publicGame && !gamePath.test(req.url.split('?')[0])) {
    res.writeHead(404).end('Not found');
    return;
  }
  serve(req, res, () => { res.statusCode = 404; res.end('Not found'); });
});

// --- multiplayer
const rooms = new Rooms();
const wss = new WebSocketServer({ server, path: '/net', maxPayload: 4096 });
wss.on('connection', (ws, req) => {
  // the player's address for the anti-cheat limits (behind a Cloudflare tunnel: the header it sets)
  const h = req.headers;
  ws.addr = String(h['cf-connecting-ip'] || (h['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || 'local').trim();
  ws.on('message', (data) => rooms.handle(ws, String(data)));
  ws.on('close', () => rooms.disconnect(ws));
  ws.on('error', () => rooms.disconnect(ws));
});
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  rooms.step(Math.min(0.25, (now - last) / 1000));
  last = now;
}, 4);

server.listen(port, host, () => {
  console.log(`Paintball running at http://127.0.0.1:${port}`);
  if (lan) {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  on your network: http://${a.address}:${port}`);
    }
  }
});
