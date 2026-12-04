// Logique serveur : joueurs, salons, profils, relais de partie.
// Indépendant du transport (WebSocket ou HTTP) : une "conn" expose send(obj) et close().
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAX_PLAYERS = 5;
const GRACE_MS = 45000;
const MISSIONS = ['house', 'bank', 'warehouse', 'hotel', 'mall', 'heist', 'tower', 'vip', 'pvp'];
const DIFFS = ['easy', 'normal', 'hard'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);
const validToken = t => typeof t === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(t);
const levelFromXp = xp => Math.floor(Math.sqrt(Math.max(0, xp) / 150)) + 1;
const pidOf = token => crypto.createHash('sha256').update(token).digest('hex').slice(0, 8);
const num = (v, lo, hi, def) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : def);

const DEFAULT_LOOK = { uniform: 0x2f3b4d, vest: 0x1d1f22, helmet: true, helmetColor: 0x20242a };
function cleanLook(l) {
  l = l && typeof l === 'object' ? l : {};
  return {
    uniform: num(l.uniform, 0, 0xffffff, DEFAULT_LOOK.uniform) | 0,
    vest: num(l.vest, 0, 0xffffff, DEFAULT_LOOK.vest) | 0,
    helmet: l.helmet !== false,
    helmetColor: num(l.helmetColor, 0, 0xffffff, DEFAULT_LOOK.helmetColor) | 0
  };
}

export class Lobby {
  constructor(storeFile) {
    this.storeFile = storeFile;
    this.profiles = {};
    this.players = new Map();   // token -> P
    this.rooms = new Map();     // code -> room
    this.saveT = null;
    this.load();
    this.timer = setInterval(() => this.sweep(), 5000);
    if (this.timer.unref) this.timer.unref();
  }

  // --- persistance ---------------------------------------------------------
  load() {
    try { this.profiles = JSON.parse(fs.readFileSync(this.storeFile, 'utf8')); } catch { this.profiles = {}; }
  }
  save() {
    if (this.saveT) return;
    this.saveT = setTimeout(() => {
      this.saveT = null;
      try {
        fs.mkdirSync(path.dirname(this.storeFile), { recursive: true });
        fs.writeFileSync(this.storeFile + '.tmp', JSON.stringify(this.profiles));
        fs.renameSync(this.storeFile + '.tmp', this.storeFile);
      } catch (e) { console.warn('Sauvegarde des profils impossible :', e.message); }
    }, 1500);
    if (this.saveT.unref) this.saveT.unref();
  }
  profileOf(token, name) {
    let p = this.profiles[token];
    if (!p) {
      p = this.profiles[token] = {
        name: name || 'Opérateur', xp: 0, missionsDone: 0,
        stats: { played: 0, rescued: 0, timePlayed: 0, neutralised: 0 }, history: [], look: { ...DEFAULT_LOOK }, runs: {}
      };
    }
    return p;
  }
  publicProfile(p) {
    const { runs, ...rest } = p;
    return rest;
  }

  // --- connexions ------------------------------------------------------------
  onConnect(conn) {
    conn.P = null;
    conn.bucket = { t: Date.now(), n: 0 };
  }

  onClose(conn) {
    const P = conn.P;
    if (!P || P.conn !== conn) return;
    P.conn = null;
    P.dropAt = Date.now();
    const room = this.rooms.get(P.room);
    if (room) this.broadcastRoom(room);
  }

  sendTo(P, obj) { if (P.conn) { try { P.conn.send(obj); } catch { /* connexion fermée */ } } }
  err(conn, code, msg) { try { conn.send({ t: 'error', code, msg }); } catch { /* fermée */ } }

  onMessage(conn, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    // limitation de débit : 120 messages / seconde
    const now = Date.now(), b = conn.bucket;
    if (now - b.t > 1000) { b.t = now; b.n = 0; }
    if (++b.n > 120) { if (b.n === 121) this.err(conn, 'rate', 'Trop de messages.'); if (b.n > 400) conn.close(); return; }

    if (msg.t === 'hello') return this.hello(conn, msg);
    const P = conn.P;
    if (!P) return this.err(conn, 'nohello', 'Identification requise.');
    P.lastSeen = now;
    switch (msg.t) {
      case 'ping': return this.sendTo(P, { t: 'pong' });
      case 'rooms': return this.sendTo(P, { t: 'rooms', rooms: this.publicRooms() });
      case 'setLook': return this.setLook(P, msg);
      case 'create': return this.create(P, msg);
      case 'join': return this.join(P, msg);
      case 'leave': return this.leave(P);
      case 'ready': return this.ready(P, msg);
      case 'config': return this.config(P, msg);
      case 'vote': return this.vote(P, msg);
      case 'team': { const r = this.rooms.get(P.room); if (r && r.state === 'lobby' && (msg.team === 'cop' || msg.team === 'crim')) { P.team = msg.team; this.broadcastRoom(r); } return; }
      case 'kick': return this.kick(P, msg);
      case 'start': return this.start(P);
      case 'chat': return this.chat(P, msg);
      case 'g': return this.relay(P, msg);
      case 'endrun': return this.endRun(P, msg);
      case 'result': return this.result(P, msg);
      case 'rename': P.name = clean(msg.name, 16) || P.name; this.profileOf(P.token).name = P.name; this.save(); { const r = this.rooms.get(P.room); if (r) this.broadcastRoom(r); } return;
      default: return;
    }
  }

  hello(conn, msg) {
    let token = msg.token;
    if (!validToken(token)) token = crypto.randomBytes(18).toString('base64url');
    let P = this.players.get(token);
    const prof = this.profileOf(token, clean(msg.name, 16));
    if (!P) {
      P = { token, pid: pidOf(token), name: clean(msg.name, 16) || prof.name || 'Opérateur', platform: 'pc', room: null, ready: false, conn: null, dropAt: 0, lastSeen: Date.now() };
      this.players.set(token, P);
    } else if (P.conn && P.conn !== conn) {
      try { P.conn.close(); } catch { /* déjà fermée */ }   // une seule connexion par compte
    }
    P.conn = conn; conn.P = P; P.dropAt = 0;
    if (msg.name) { P.name = clean(msg.name, 16) || P.name; prof.name = P.name; }
    P.platform = ['ipad', 'mobile', 'mac', 'pc'].includes(msg.platform) ? msg.platform : 'pc';
    if (msg.look) prof.look = cleanLook(msg.look);
    this.save();
    this.sendTo(P, { t: 'welcome', token, pid: P.pid, profile: this.publicProfile(prof) });
    const room = this.rooms.get(P.room);
    if (room && room.members.has(token)) {
      this.broadcastRoom(room);
      if (room.state === 'playing') this.sendTo(P, { t: 'resume', ...this.startInfo(room), host: this.pidOfLeader(room) });
    } else {
      P.room = null;
    }
  }

  // --- salons ------------------------------------------------------------------
  memberInfo(room, P) {
    const prof = this.profiles[P.token] || {};
    return {
      pid: P.pid, name: P.name, level: levelFromXp(prof.xp || 0), platform: P.platform,
      ready: P.ready, connected: !!P.conn, leader: room.leader === P.token, look: prof.look || DEFAULT_LOOK, team: P.team || null, vote: P.vote || null
    };
  }
  pidOfLeader(room) { return pidOf(room.leader); }
  // Tactique choisie par vote des membres (égalité : vote du chef, sinon « discret »)
  tacticOf(room) {
    const n = { stealth: 0, breach: 0 };
    for (const P of room.members.values()) if (n[P.vote] !== undefined) n[P.vote]++;
    if (n.stealth !== n.breach) return n.stealth > n.breach ? 'stealth' : 'breach';
    const lead = room.members.get(room.leader);
    return lead && n[lead.vote] !== undefined ? lead.vote : 'stealth';
  }
  vote(P, msg) {
    const room = this.rooms.get(P.room);
    if (!room || room.state !== 'lobby' || (msg.tactic !== 'stealth' && msg.tactic !== 'breach')) return;
    P.vote = msg.tactic;
    this.broadcastRoom(room);
  }
  roomInfo(room) {
    return {
      code: room.code, name: room.name, isPrivate: room.isPrivate, mission: room.mission, difficulty: room.difficulty,
      state: room.state, leader: this.pidOfLeader(room), tactic: this.tacticOf(room),
      members: [...room.members.values()].map(P => this.memberInfo(room, P))
    };
  }
  publicRooms() {
    return [...this.rooms.values()].filter(r => !r.isPrivate).map(r => ({
      code: r.code, name: r.name, count: r.members.size, max: MAX_PLAYERS, mission: r.mission, difficulty: r.difficulty,
      state: r.state, leader: [...r.members.values()].find(P => P.token === r.leader)?.name || '?'
    }));
  }
  broadcastRoom(room) {
    const info = { t: 'room', room: this.roomInfo(room) };
    for (const P of room.members.values()) this.sendTo(P, info);
  }
  broadcast(room, obj, exceptToken = null) {
    for (const P of room.members.values()) if (P.token !== exceptToken) this.sendTo(P, obj);
  }
  newCode() {
    for (let k = 0; k < 50; k++) {
      let c = '';
      for (let i = 0; i < 5; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
    return null;
  }

  create(P, msg) {
    if (P.room) this.leave(P);
    if (this.rooms.size >= 200) return this.sendTo(P, { t: 'error', code: 'full_server', msg: 'Serveur plein, réessayez plus tard.' });
    const code = this.newCode();
    const room = {
      code, name: clean(msg.name, 24) || `Salon de ${P.name}`, isPrivate: !!msg.isPrivate,
      leader: P.token, mission: MISSIONS.includes(msg.mission) ? msg.mission : MISSIONS[0],
      difficulty: DIFFS.includes(msg.difficulty) ? msg.difficulty : 'normal',
      state: 'lobby', members: new Map(), runId: 0, createdAt: Date.now()
    };
    this.rooms.set(code, room);
    this.enter(room, P);
  }

  enter(room, P) {
    room.members.set(P.token, P);
    P.room = room.code; P.ready = false;
    this.broadcastRoom(room);
    this.broadcast(room, { t: 'sys', text: `${P.name} a rejoint le salon.` }, P.token);
  }

  join(P, msg) {
    const code = clean(msg.code, 8).toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return this.sendTo(P, { t: 'error', code: 'not_found', msg: 'Salon introuvable.' });
    if (room.members.has(P.token)) { P.room = code; return this.broadcastRoom(room); }
    if (room.members.size >= MAX_PLAYERS) return this.sendTo(P, { t: 'error', code: 'full', msg: 'Ce salon est complet (5 joueurs).' });
    if (room.state === 'playing') return this.sendTo(P, { t: 'error', code: 'started', msg: 'La mission est déjà commencée.' });
    if (P.room) this.leave(P);
    this.enter(room, P);
  }

  leave(P) {
    const room = this.rooms.get(P.room);
    P.room = null; P.ready = false;
    if (!room) return;
    room.members.delete(P.token);
    this.sendTo(P, { t: 'left' });
    this.afterMemberGone(room, P);
  }

  afterMemberGone(room, P) {
    if (room.members.size === 0) { this.rooms.delete(room.code); return; }
    if (room.leader === P.token) {
      const next = [...room.members.values()].find(m => m.conn) || [...room.members.values()][0];
      room.leader = next.token;
      this.broadcast(room, { t: 'sys', text: `${next.name} est maintenant chef d'équipe.` });
      if (room.state === 'playing') {
        room.state = 'lobby';
        for (const m of room.members.values()) m.ready = false;
        this.broadcast(room, { t: 'ended', aborted: true, reason: "Le chef d'équipe a quitté : la mission est annulée." });
      }
    } else {
      this.broadcast(room, { t: 'sys', text: `${P.name} a quitté le salon.` });
    }
    this.broadcastRoom(room);
  }

  isLeader(P) { const r = this.rooms.get(P.room); return r && r.leader === P.token ? r : null; }

  ready(P, msg) {
    const room = this.rooms.get(P.room);
    if (!room || room.state !== 'lobby') return;
    P.ready = !!msg.ready;
    this.broadcastRoom(room);
  }
  config(P, msg) {
    const room = this.isLeader(P);
    if (!room || room.state !== 'lobby') return;
    if (MISSIONS.includes(msg.mission)) room.mission = msg.mission;
    if (DIFFS.includes(msg.difficulty)) room.difficulty = msg.difficulty;
    if (typeof msg.isPrivate === 'boolean') room.isPrivate = msg.isPrivate;
    this.broadcastRoom(room);
  }
  kick(P, msg) {
    const room = this.isLeader(P);
    if (!room) return;
    const target = [...room.members.values()].find(m => m.pid === msg.pid);
    if (!target || target.token === P.token) return;
    room.members.delete(target.token);
    target.room = null; target.ready = false;
    this.sendTo(target, { t: 'left', kicked: true });
    this.broadcast(room, { t: 'sys', text: `${target.name} a été exclu du salon.` });
    this.broadcastRoom(room);
  }
  startInfo(room) {
    return {
      mission: room.mission, difficulty: room.difficulty, tactic: this.tacticOf(room), runId: room.runId,
      members: [...room.members.values()].map((P, slot) => ({ ...this.memberInfo(room, P), slot }))
    };
  }
  start(P) {
    const room = this.isLeader(P);
    if (!room || room.state !== 'lobby') return;
    const notReady = [...room.members.values()].filter(m => m.token !== room.leader && (!m.ready || !m.conn));
    if (notReady.length) return this.sendTo(P, { t: 'error', code: 'notready', msg: `En attente de : ${notReady.map(m => m.name).join(', ')}` });
    if (room.mission === 'pvp') {
      const list = [...room.members.values()];
      list.forEach((m, i) => { m.team ||= i % 2 ? 'crim' : 'cop'; });
      if (!list.some(m => m.team === 'cop') || !list.some(m => m.team === 'crim')) return this.sendTo(P, { t: 'error', code: 'teams', msg: 'Il faut au moins un policier et un criminel.' });
    }
    room.state = 'playing';
    room.runId++;
    room.startedAt = Date.now();
    room.results = new Set();
    this.broadcast(room, { t: 'start', ...this.startInfo(room), host: this.pidOfLeader(room) });
    this.broadcastRoom(room);
  }
  endRun(P, msg) {
    const room = this.isLeader(P);
    if (!room || room.state !== 'playing') return;
    room.state = 'lobby';
    for (const m of room.members.values()) m.ready = false;
    this.broadcast(room, { t: 'ended', summary: msg.summary && typeof msg.summary === 'object' ? { success: !!msg.summary.success, reason: clean(msg.summary.reason, 80) } : null });
    this.broadcastRoom(room);
  }

  chat(P, msg) {
    const room = this.rooms.get(P.room);
    if (!room) return;
    const now = Date.now();
    if (P.lastChat && now - P.lastChat < 400) return;
    P.lastChat = now;
    const text = clean(msg.text, 200);
    if (!text) return;
    this.broadcast(room, { t: 'chat', from: P.pid, name: P.name, text });
  }

  // Relais de partie : l'hôte (chef d'équipe) fait tourner la simulation, le serveur filtre et diffuse.
  //  k = 'state' (position d'un joueur, vers tous), 'snap' / 'ev' (hôte -> tous), 'req' (invité -> hôte),
  //  'to' (hôte -> un joueur), 'radio' (vers tous)
  relay(P, msg) {
    const room = this.rooms.get(P.room);
    if (!room || room.state !== 'playing') return;
    const k = msg.k;
    if (typeof k !== 'string' || k.length > 12) return;
    if (JSON.stringify(msg.d ?? null).length > 12000) return;
    const isHost = room.leader === P.token;
    const out = { t: 'g', k, from: P.pid, d: msg.d };
    switch (k) {
      case 'state': case 'radio': this.broadcast(room, out, P.token); break;
      case 'snap': case 'ev': if (isHost) this.broadcast(room, out, P.token); break;
      case 'to': {
        if (!isHost) break;
        const target = [...room.members.values()].find(m => m.pid === msg.to);
        if (target) this.sendTo(target, out);
        break;
      }
      case 'req': {
        if (isHost) break;
        const host = room.members.get(room.leader);
        if (host) this.sendTo(host, out);
        break;
      }
      default: break;
    }
  }

  // Progression : le serveur recalcule l'XP à partir du résultat déclaré et plafonne (anti-triche simple).
  result(P, msg) {
    const prof = this.profileOf(P.token);
    const room = this.rooms.get(P.room);
    // une seule récompense par partie (salon + numéro de partie) ou par fenêtre de 30 s en solo
    const runKey = room && room.runId > 0 ? `${room.code}:${room.runId}` : `solo:${Math.floor(Date.now() / 30000)}`;
    if (prof.runs[runKey]) return;
    const time = num(msg.time, 0, 3600, 0);
    if (time < 15) return;
    const rescued = num(msg.rescued, 0, 12, 0) | 0, total = num(msg.total, 1, 12, 1) | 0;
    const neutralised = num(msg.neutralised, 0, 20, 0) | 0;
    const success = !!msg.success && rescued >= total;
    const score = Math.min(num(msg.score, 0, 20000, 0), rescued * 1000 + 600 + neutralised * 150 + 400 + 3600);
    const xp = Math.min(1500, Math.round(score / 8));
    prof.runs[runKey] = 1;
    const keys = Object.keys(prof.runs);
    if (keys.length > 50) delete prof.runs[keys[0]];
    const before = levelFromXp(prof.xp);
    prof.xp += xp;
    prof.stats.played += 1; prof.stats.rescued += rescued; prof.stats.timePlayed += Math.round(time); prof.stats.neutralised = (prof.stats.neutralised || 0) + neutralised;
    if (success) prof.missionsDone += 1;
    prof.history.unshift({
      missionId: MISSIONS.includes(msg.missionId) ? msg.missionId : 'house', difficulty: DIFFS.includes(msg.difficulty) ? msg.difficulty : 'normal',
      success, rescued, total, time: Math.round(time), score: Math.round(score), date: Date.now()
    });
    prof.history = prof.history.slice(0, 30);
    this.save();
    this.sendTo(P, { t: 'profile', profile: this.publicProfile(prof), gained: xp, levelBefore: before, levelAfter: levelFromXp(prof.xp) });
  }

  setLook(P, msg) {
    const prof = this.profileOf(P.token);
    prof.look = cleanLook(msg.look);
    this.save();
    const room = this.rooms.get(P.room);
    if (room) this.broadcastRoom(room);
  }

  // Nettoyage : retire les joueurs déconnectés depuis trop longtemps
  sweep() {
    const now = Date.now();
    for (const P of this.players.values()) {
      if (!P.conn && P.dropAt && now - P.dropAt > GRACE_MS) {
        const room = this.rooms.get(P.room);
        if (room) { room.members.delete(P.token); P.room = null; this.afterMemberGone(room, P); }
        this.players.delete(P.token);
      }
    }
    for (const r of this.rooms.values()) if (r.members.size === 0) this.rooms.delete(r.code);
  }

  stats() { return { players: [...this.players.values()].filter(p => p.conn).length, rooms: this.rooms.size }; }
}
