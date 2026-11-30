// Client réseau : WebSocket en priorité, repli automatique sur HTTP (SSE + POST) si les WebSocket sont bloqués
// (réseau d'école, proxy...). Reconnexion automatique avec le même jeton -> reprise de la partie.
const KEY_TOKEN = 'shadowstrike.token.v1';

export function detectPlatform() {
  const ua = navigator.userAgent || '';
  const touch = navigator.maxTouchPoints > 1;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch)) return 'ipad';
  if (/iPhone|Android.*Mobile/.test(ua)) return 'mobile';
  if (/Macintosh/.test(ua)) return 'mac';
  return 'pc';
}

export function getToken() {
  try { return localStorage.getItem(KEY_TOKEN) || ''; } catch { return ''; }
}
export function setToken(t) {
  try { localStorage.setItem(KEY_TOKEN, t); } catch { /* stockage indisponible */ }
}

const rid = n => {
  const c = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '';
  const a = new Uint8Array(n);
  (crypto.getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 256; }));
  for (let i = 0; i < n; i++) s += c[a[i] % c.length];
  return s;
};

export class Net {
  constructor() {
    this.handlers = {};          // type de message serveur -> fonction
    this.onStatus = () => {};    // (status, transport)
    this.hello = () => ({});     // renvoie les champs du message hello (nom, look...)
    this.status = 'offline';     // offline | connecting | online
    this.transport = '';         // ws | sse
    this.pid = null;
    this.ws = null; this.es = null;
    this.cid = rid(24);
    this.queue = [];
    this.flushT = null;
    this.retry = 0;
    this.wantOnline = false;
    this.mode = 'ws';            // se met sur 'sse' si le WebSocket n'aboutit pas
    this.wsFails = 0;
    this.pingT = null;
    this.rtt = 0;
    this._pingAt = 0;
    this.lastRx = 0;
  }

  on(type, fn) { this.handlers[type] = fn; }
  setStatus(s) { this.status = s; this.onStatus(s, this.transport); }

  connect() {
    this.wantOnline = true;
    if (this.status !== 'offline') return;
    this.open();
  }

  open() {
    this.setStatus('connecting');
    if (this.mode === 'ws' && typeof WebSocket !== 'undefined') this.openWS(); else this.openSSE();
  }

  openWS() {
    let opened = false, dead = false;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws;
    try { ws = new WebSocket(`${proto}//${location.host}/ws`); } catch { this.mode = 'sse'; this.openSSE(); return; }
    this.ws = ws;
    // Si le WebSocket n'aboutit pas en 4 s (filtre réseau), on bascule sur HTTP.
    const to = setTimeout(() => { if (!opened && !dead) { dead = true; try { ws.close(); } catch { /* ignoré */ } this.fallback(); } }, 4000);
    ws.onopen = () => { opened = true; clearTimeout(to); this.transport = 'ws'; this.wsFails = 0; this.sendHello(); };
    ws.onmessage = e => this.receive(e.data);
    ws.onclose = () => {
      clearTimeout(to);
      if (dead) return;
      dead = true;
      if (this.ws === ws) this.ws = null;
      if (!opened) this.fallback(); else this.lost();
    };
    ws.onerror = () => { /* onclose suit */ };
  }

  fallback() {
    this.wsFails++;
    this.mode = 'sse';
    this.openSSE();
  }

  openSSE() {
    let es;
    try { es = new EventSource(`/sse?cid=${this.cid}`); } catch { this.lost(); return; }
    this.es = es;
    es.onopen = () => { this.transport = 'sse'; this.sendHello(); };
    es.onmessage = e => this.receive(e.data);
    es.onerror = () => {
      // EventSource se reconnecte seul ; on ne signale hors-ligne que s'il est vraiment fermé
      if (es.readyState === 2) { if (this.es === es) this.es = null; this.lost(); }
      else if (this.status === 'online') this.setStatus('connecting');
    };
  }

  sendHello() {
    const h = this.hello();
    this.rawSend({ t: 'hello', token: getToken(), platform: detectPlatform(), ...h });
  }

  lost() {
    clearInterval(this.pingT);
    this.transport = '';
    this.setStatus('offline');
    if (this.es) { try { this.es.close(); } catch { /* ignoré */ } this.es = null; }
    if (!this.wantOnline) return;
    this.retry++;
    // Après 2 échecs de suite en mode SSE, on retente d'abord le WebSocket
    if (this.mode === 'sse' && this.retry % 3 === 0) this.mode = 'ws';
    setTimeout(() => { if (this.wantOnline && this.status === 'offline') this.open(); }, Math.min(5000, 600 * this.retry));
  }

  disconnect() {
    this.wantOnline = false;
    clearInterval(this.pingT);
    if (this.ws) { try { this.ws.close(); } catch { /* ignoré */ } this.ws = null; }
    if (this.es) { try { this.es.close(); } catch { /* ignoré */ } this.es = null; }
    this.setStatus('offline');
  }

  receive(raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    this.lastRx = performance.now();
    if (m.t === 'welcome') {
      this.pid = m.pid;
      if (m.token) setToken(m.token);
      this.retry = 0;
      this.setStatus('online');
      clearInterval(this.pingT);
      this.pingT = setInterval(() => { this._pingAt = performance.now(); this.rawSend({ t: 'ping' }); }, 8000);
    } else if (m.t === 'pong') {
      this.rtt = Math.round(performance.now() - this._pingAt);
    }
    const h = this.handlers[m.t];
    if (h) { try { h(m); } catch (e) { console.error(e); } }
  }

  // --- envoi -----------------------------------------------------------------------
  rawSend(obj) {
    if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(obj)); return; }
    if (this.es) {
      // on regroupe les messages sur HTTP (un POST toutes les ~60 ms au maximum)
      if (obj.t === 'g' && obj.k === 'state') this.queue = this.queue.filter(q => !(q.t === 'g' && q.k === 'state'));
      this.queue.push(obj);
      if (!this.flushT) this.flushT = setTimeout(() => this.flush(), 60);
    }
  }
  send(obj) { if (this.status === 'online') this.rawSend(obj); }
  game(k, d, to) { this.send(to ? { t: 'g', k, d, to } : { t: 'g', k, d }); }

  flush() {
    this.flushT = null;
    if (!this.queue.length) return;
    const batch = this.queue.splice(0, 40);
    fetch(`/send?cid=${this.cid}`, {
      method: 'POST', body: JSON.stringify(batch), headers: { 'Content-Type': 'text/plain' }, keepalive: true
    }).catch(() => { /* la reconnexion s'en charge */ });
    if (this.queue.length) this.flushT = setTimeout(() => this.flush(), 60);
  }
}
