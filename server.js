// Serveur SHADOW STRIKE : fichiers statiques + multijoueur (WebSocket, avec repli HTTP/SSE pour les réseaux filtrés).
// Aucune dépendance : `node server.js` suffit (pas de npm install).
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Lobby } from './lobby.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const THREE_FILE = path.join(root, 'vendor', 'three.module.js');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};
const PUBLIC_FILES = new Set([
  'index.html', 'style.css', 'main.js', 'player.js', 'controls.js', 'mobile-controls.js', 'multiplayer.js', 'missions.js', 'maps.js',
  'npc.js', 'hostage.js', 'enemy.js', 'nav.js', 'combat.js', 'weapons.js', 'inventory.js', 'effects.js', 'character.js',
  'audio.js', 'interface.js', 'database.js', 'puppets.js', 'heist.js', 'tower.js', 'pvp.js', 'immersion.js', 'gadgets.js', 'grand.js', 'decor.js', 'vendor/three.module.js'
]);

const lobby = new Lobby(path.join(root, 'data', 'profiles.json'));

// --- Three.js servi par le serveur lui-même (un seul domaine à autoriser sur un réseau filtré) --------------------
function downloadThree() {
  if (fs.existsSync(THREE_FILE)) return;
  try { fs.mkdirSync(path.dirname(THREE_FILE), { recursive: true }); } catch { /* ignoré */ }
  https.get(THREE_URL, res => {
    if (res.statusCode !== 200) { res.resume(); console.warn('Téléchargement de Three.js impossible (HTTP ' + res.statusCode + ') : repli sur le CDN.'); return; }
    const tmp = THREE_FILE + '.tmp';
    const out = fs.createWriteStream(tmp);
    res.pipe(out);
    out.on('finish', () => { try { fs.renameSync(tmp, THREE_FILE); console.log('Three.js téléchargé dans vendor/ (servi localement).'); } catch { /* ignoré */ } });
  }).on('error', e => console.warn('Three.js : téléchargement impossible (' + e.message + '), repli sur le CDN.'));
}
downloadThree();

// --- Transport 1 : WebSocket (RFC 6455, implémentation minimale) -----------------------------------------------------
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 32 * 1024;

function wsFrame(str) {
  const payload = Buffer.from(str);
  const len = payload.length;
  let head;
  if (len < 126) head = Buffer.from([0x81, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([head, payload]);
}

function attachWebSocket(socket) {
  let buf = Buffer.alloc(0), frag = null, closed = false, lastRx = Date.now();
  const conn = {
    transport: 'ws',
    send(obj) { if (!closed && socket.writable) socket.write(wsFrame(JSON.stringify(obj))); },
    close() { if (closed) return; closed = true; try { socket.write(Buffer.from([0x88, 0])); } catch { /* ignoré */ } socket.end(); done(); }
  };
  const done = () => { if (conn._done) return; conn._done = true; clearInterval(ping); lobby.onClose(conn); };
  const ping = setInterval(() => {
    if (Date.now() - lastRx > 70000) { socket.destroy(); return; }
    if (!closed && socket.writable) socket.write(Buffer.from([0x89, 0]));
  }, 25000);
  lobby.onConnect(conn);
  socket.setNoDelay(true);
  socket.on('data', chunk => {
    lastRx = Date.now();
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = (buf[0] & 0x80) !== 0, op = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; const b = buf.readBigUInt64BE(2); if (b > BigInt(MAX_FRAME)) { socket.destroy(); return; } len = Number(b); off = 10; }
      if (len > MAX_FRAME || !masked) { socket.destroy(); return; }
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4);
      const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(off + 4 + len);
      if (op === 0x8) { conn.close(); return; }
      if (op === 0x9) { socket.write(Buffer.concat([Buffer.from([0x8a, data.length]), data.subarray(0, 125)])); continue; }
      if (op === 0xa) continue;
      if (op === 0x1 || op === 0x2 || op === 0x0) {
        if (op !== 0x0) frag = { parts: [] };
        if (!frag) continue;
        frag.parts.push(data);
        if (Buffer.concat(frag.parts).length > MAX_FRAME) { socket.destroy(); return; }
        if (fin) {
          const text = Buffer.concat(frag.parts).toString('utf8');
          frag = null;
          try { lobby.onMessage(conn, JSON.parse(text)); } catch { /* message invalide ignoré */ }
        }
      }
    }
  });
  socket.on('close', done);
  socket.on('error', done);
}

// --- Transport 2 : HTTP (SSE descendant + POST montant), pour les réseaux qui bloquent les WebSocket ------------------
const sseConns = new Map();
function attachSSE(req, res, cid) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no'
  });
  res.write('retry: 2000\n: ok\n\n');
  const conn = {
    transport: 'sse',
    send(obj) { if (!res.writableEnded) res.write('data: ' + JSON.stringify(obj) + '\n\n'); },
    close() { try { res.end(); } catch { /* ignoré */ } finish(); }
  };
  const finish = () => {
    if (conn._done) return; conn._done = true; clearInterval(beat);
    if (sseConns.get(cid) === conn) sseConns.delete(cid);
    lobby.onClose(conn);
  };
  const beat = setInterval(() => { if (!res.writableEnded) res.write(': hb\n\n'); }, 15000);
  const old = sseConns.get(cid);
  if (old) old.close();
  sseConns.set(cid, conn);
  lobby.onConnect(conn);
  req.on('close', finish);
}

function handlePost(req, res, cid) {
  const conn = sseConns.get(cid);
  if (!conn) { res.writeHead(404).end(); return; }
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size > MAX_FRAME) { res.writeHead(413).end(); req.destroy(); } else chunks.push(c); });
  req.on('end', () => {
    if (res.writableEnded) return;
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      for (const m of Array.isArray(body) ? body.slice(0, 40) : [body]) lobby.onMessage(conn, m);
      res.writeHead(204).end();
    } catch { res.writeHead(400).end(); }
  });
}

// --- HTTP statique -----------------------------------------------------------------------------------------------------
const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400).end(); return; }
let p;
try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/sse' && req.method === 'GET') {
    const cid = url.searchParams.get('cid') || '';
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(cid)) { res.writeHead(400).end(); return; }
    return attachSSE(req, res, cid);
  }
  if (p === '/send' && req.method === 'POST') {
    const cid = url.searchParams.get('cid') || '';
    return handlePost(req, res, cid);
  }
  if (p === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, ...lobby.stats() }));
    return;
  }

  let rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
  rel = path.posix.normalize(rel);
  if (rel === 'vendor/three.module.js' && !fs.existsSync(THREE_FILE)) {
    res.writeHead(302, { Location: THREE_URL }).end();   // repli : CDN
    return;
  }
  if (!PUBLIC_FILES.has(rel)) { res.writeHead(rel.startsWith('..') ? 403 : 404).end('Introuvable'); return; }
  fs.readFile(path.join(root, rel), (err, data) => {
    if (err) { res.writeHead(404).end('Introuvable'); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(rel)] || 'application/octet-stream',
      'Cache-Control': rel.startsWith('vendor/') ? 'public, max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(data);
  });
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  const key = req.headers['sec-websocket-key'];
  if (url.pathname !== '/ws' || !key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  attachWebSocket(socket);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SHADOW STRIKE : http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`Sur le même Wi-Fi : http://${i.address}:${PORT}`);
  }
});
