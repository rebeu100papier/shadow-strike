import { ACTIONS } from './controls.js';
import { FH } from './maps.js';
import { fmtTime, DIFFICULTIES, TACTICS } from './missions.js';
import { levelFromXp, xpForLevel } from './database.js';
import { WEAPONS, WEAPON_ORDER, ATT_SLOTS, ATT_LABELS, ATT_OPTIONS, SKINS, applyAtt, cleanAtt } from './weapons.js';

const $ = id => document.getElementById(id);

export class UI {
  constructor() {
    this.screens = [...document.querySelectorAll('.screen')];
    this.hud = $('hud');
    this.mm = $('minimap').getContext('2d');
    this._subT = null;
    this._radioT = null;
  }

  show(name) {
    this.current = name;
    for (const s of this.screens) s.classList.toggle('hidden', s.id !== `screen-${name}`);
  }
  showHud(on) { this.hud.classList.toggle('hidden', !on); }
  loading(on, text = 'Chargement…') {
    if (on) { $('loading-text').textContent = text; this.show('loading'); }
  }
  lockHint(on) { $('lock-hint').classList.toggle('hidden', !on); }

  notify(text, type = '', ms = 3500) {
    const d = document.createElement('div');
    d.className = 'notif ' + type;
    d.textContent = text;
    $('notifs').appendChild(d);
    setTimeout(() => d.remove(), ms);
    while ($('notifs').children.length > 4) $('notifs').firstChild.remove();
  }
  subtitle(name, text, ms = 3500) {
    const el = $('subtitles');
    el.innerHTML = '';
    const b = document.createElement('b'); b.textContent = name + ' : ';
    el.append(b, document.createTextNode(text));
    el.style.display = 'block';
    clearTimeout(this._subT);
    this._subT = setTimeout(() => { el.style.display = 'none'; }, ms);
  }
  setPrompt(text) {
    const el = $('prompt');
    if (!text) { el.style.display = 'none'; return; }
    el.textContent = text; el.style.display = 'block';
  }
  radioIndicator(name, ms = 1500) {
    const el = $('radio-ind');
    el.textContent = name + ' — radio';
    el.style.display = 'block';
    clearTimeout(this._radioT);
    this._radioT = setTimeout(() => { el.style.display = 'none'; }, ms);
  }
  // rows : [{ name, hp, dead, me }]
  setTeam(rows, solo) {
    $('team-rows').innerHTML = rows.map(r =>
      `<div class="team-row"><span class="dot" style="background:${r.dead ? '#d9594a' : '#58c26a'}"></span><b>${esc(r.name)}</b>` +
      `<span class="mut"> — ${solo ? 'Actif (solo)' : r.dead ? 'À TERRE' : Math.max(0, Math.round(r.hp)) + ' %'}</span></div>`).join('');
  }
  setTimer(rem) {
    const el = $('hud-timer');
    el.textContent = fmtTime(rem);
    el.classList.toggle('low', rem < 60);
  }
  setRescued(n, total) { $('hud-rescued').textContent = `CIVILS SECOURUS ${n} / ${total}`; }
  setObjectives(list) {
    const ul = $('obj-list');
    ul.innerHTML = '';
    for (const o of list) {
      const li = document.createElement('li');
      li.textContent = o.text;
      if (o.done) li.className = 'done'; else if (o.failed) li.className = 'failed';
      ul.appendChild(li);
    }
  }

  drawMinimap(world, player, hostages, enemies = [], mates = []) {
    const c = this.mm, W = 144, H = 168;
    const b = world.minimap;
    const S = Math.min((W - 8) / b.w, (H - 8) / b.h);
    const X = x => 4 + (x - b.x0) * S, Z = z => 4 + (z - b.z0) * S;
    const L = player.level, lo = L * FH, hi = lo + FH;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(8,12,10,0.72)'; c.fillRect(0, 0, W, H);
    const f = world.footprint;
    c.fillStyle = '#17201b'; c.fillRect(X(f.x0), Z(f.z0), (f.x1 - f.x0) * S, (f.z1 - f.z0) * S);
    const sz = world.safeZone;
    if (sz) {
      c.fillStyle = 'rgba(88,194,106,0.25)'; c.fillRect(X(sz.x0), Z(sz.z0), (sz.x1 - sz.x0) * S, (sz.z1 - sz.z0) * S);
      c.strokeStyle = '#58c26a'; c.strokeRect(X(sz.x0), Z(sz.z0), (sz.x1 - sz.x0) * S, (sz.z1 - sz.z0) * S);
    }
    for (const k of world.colliders) {
      if (!k.active || !k.draw) continue;
      if (k.minY >= hi - 0.01 || k.maxY <= lo + 0.01) continue;
      c.fillStyle = k.kind === 'door' ? '#d9a441' : k.kind === 'glass' ? '#5f8fb0' : '#9fb3a2';
      c.fillRect(X(k.minX), Z(k.minZ), Math.max((k.maxX - k.minX) * S, 1.5), Math.max((k.maxZ - k.minZ) * S, 1.5));
    }
    for (const h of hostages) {
      c.globalAlpha = h.level === L ? 1 : 0.35;
      c.fillStyle = h.state === 'safe' ? '#8da296' : h.state === 'follow' ? '#58c26a' : '#ff9a3c';
      c.beginPath(); c.arc(X(h.pos.x), Z(h.pos.z), 3.2, 0, 7); c.fill();
    }
    // suspects : visibles seulement lorsqu'ils vous voient / combattent ou sont à terre
    for (const e of enemies) {
      if (e.level !== L) continue;
      if (e.state === 'combat' && e.canSee) c.fillStyle = '#e0483a';
      else if (e.downed) c.fillStyle = '#8da296';
      else continue;
      c.globalAlpha = 1;
      c.beginPath(); c.arc(X(e.pos.x), Z(e.pos.z), 3, 0, 7); c.fill();
    }
    for (const m of mates) {
      if (!m.fresh) continue;
      c.globalAlpha = m.level === L ? 1 : 0.35;
      c.fillStyle = m.dead ? '#d9594a' : '#4aa3ff';
      c.beginPath(); c.arc(X(m.pos.x), Z(m.pos.z), 3.6, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    c.save();
    c.translate(X(player.pos.x), Z(player.pos.z));
    c.rotate(-player.yaw);
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(0, -6); c.lineTo(4.5, 4.5); c.lineTo(-4.5, 4.5); c.closePath(); c.fill();
    c.restore();
    if (world.levels > 1) {
      c.fillStyle = '#d9a441'; c.font = 'bold 11px sans-serif';
      c.fillText(L === 0 ? 'RDC' : 'ÉTAGE ' + L, 5, 13);
    }
  }

  setHealth(h) {
    const f = $('hp-fill');
    f.style.width = Math.max(0, Math.min(100, h)) + '%';
    f.classList.toggle('low', h < 35);
  }
  setWeapon(lo) {
    const s = lo.cur, d = s.def;
    $('wp-name').textContent = d.name.toUpperCase();
    $('wp-ammo').textContent = `${s.mag} / ${s.reserve}`;
    $('wp-ammo').classList.toggle('low', s.mag === 0 || s.mag <= d.mag * 0.25);
    $('wp-state').textContent = lo.reloading ? 'RECHARGEMENT…' : (s.mag === 0 && s.reserve === 0 ? 'PLUS DE MUNITIONS' : '');
    const box = $('wp-slots');
    if (box.children.length !== lo.slots.length) {
      box.innerHTML = '';
      lo.slots.forEach((_, n) => { const e = document.createElement('span'); e.textContent = n + 1; box.appendChild(e); });
    }
    [...box.children].forEach((e, n) => e.classList.toggle('sel', n === lo.idx));
  }
  hitmark(head = false) {
    const el = $('hitmark');
    el.classList.toggle('head', !!head);
    el.classList.add('on');
    clearTimeout(this._hmT);
    this._hmT = setTimeout(() => el.classList.remove('on'), 90);
  }
  damageFlash() {
    const el = $('vignette');
    el.classList.add('on');
    clearTimeout(this._dmT);
    this._dmT = setTimeout(() => el.classList.remove('on'), 120);
  }

  renderProfile(p) {
    const lvl = levelFromXp(p.xp), a = xpForLevel(lvl), b = xpForLevel(lvl + 1);
    const pct = Math.round((p.xp - a) / (b - a) * 100);
    $('profile-card').innerHTML =
      `<b>${esc(p.name)}</b> — Niveau ${lvl}<br>XP ${p.xp} / ${b}` +
      `<div class="xpbar"><i style="width:${pct}%"></i></div>` +
      `Missions réussies : ${p.missionsDone} · Civils secourus : ${p.stats.rescued}`;
  }

  renderMissions(missions, selId, selDiff, selTactic = 'stealth') {
    $('mission-list').innerHTML = missions.map(m =>
      `<div class="mcard ${m.id === selId ? 'sel' : ''}" data-action="pick-mission" data-id="${m.id}"><b>${esc(m.title)}</b><br><small>${esc(m.place)}</small></div>`).join('');
    const m = missions.find(x => x.id === selId);
    $('mission-brief').innerHTML = m
      ? `<p>${esc(m.intro)}</p><ul>${m.briefing.map(b => `<li>${esc(b)}</li>`).join('')}</ul><p class="mut">${m.hostages.length} civils à secourir · temps imparti : ${fmtTime(DIFFICULTIES[selDiff].time)}</p>`
      : '';
    $('diff-buttons').innerHTML = Object.entries(DIFFICULTIES).map(([k, d]) =>
      `<button class="${k === selDiff ? 'sel' : ''}" data-action="pick-diff" data-key="${k}">${d.label.toUpperCase()}</button>`).join('');
    $('tactic-buttons').innerHTML = Object.entries(TACTICS).map(([k, t]) =>
      `<button class="${k === selTactic ? 'sel' : ''}" data-action="pick-tactic" data-key="${k}">${t.label.toUpperCase()}</button>`).join('');
    $('tactic-desc').textContent = TACTICS[selTactic].desc;
  }

  // --- multijoueur ---------------------------------------------------------------
  setNetStatus(status, transport, rtt) {
    const t = { offline: 'Hors ligne — nouvelle tentative…', connecting: 'Connexion au serveur…', online: 'Connecté' }[status];
    const via = status === 'online' ? (transport === 'ws' ? ' (WebSocket)' : ' (mode compatibilité HTTP)') : '';
    $('mp-status').textContent = t + via + (status === 'online' && rtt ? ` · ${rtt} ms` : '');
    $('mp-status').style.color = status === 'online' ? 'var(--ok)' : 'var(--mut)';
  }
  mpError(text) { $('mp-msg').textContent = text || ''; $('lobby-msg').textContent = text || ''; }
  renderRooms(rooms, missions, diffs) {
    const box = $('room-list');
    if (!rooms.length) { box.innerHTML = '<div class="mut">Aucun salon public pour le moment. Créez-en un !</div>'; return; }
    box.innerHTML = rooms.map(r => {
      const m = missions.find(x => x.id === r.mission);
      const full = r.count >= r.max, playing = r.state === 'playing';
      return `<div class="mrow"><span class="grow"><b>${esc(r.name)}</b><br><small class="mut">${esc(m ? m.title.split('—')[0] : r.mission)} · ${esc(diffs[r.difficulty]?.label || '')} · chef : ${esc(r.leader)}</small></span>` +
        `<span class="tag">${r.count}/${r.max}</span>` +
        (full || playing ? `<span class="tag">${playing ? 'EN COURS' : 'COMPLET'}</span>` : `<button class="btn small" data-action="mp-join" data-code="${esc(r.code)}">REJOINDRE</button>`) + '</div>';
    }).join('');
  }
  renderLobby(room, myPid, missions, diffs) {
    const me = room.members.find(m => m.pid === myPid);
    const lead = room.leader === myPid;
    $('lobby-title').textContent = room.name.toUpperCase();
    $('lobby-code').textContent = room.code;
    $('lobby-count').textContent = `(${room.members.length}/5)`;
    const plat = { pc: 'PC', mac: 'MAC', ipad: 'IPAD', mobile: 'MOBILE' };
    $('lobby-members').innerHTML = room.members.map(m =>
      `<div class="mrow"><span class="sw" style="background:#${(m.look.uniform | 0).toString(16).padStart(6, '0')}"></span>` +
      `<span class="grow"><b>${esc(m.name)}</b>${m.pid === myPid ? ' (vous)' : ''} <small class="mut">Niv. ${m.level} · ${plat[m.platform] || 'PC'}${m.connected ? '' : ' · reconnexion…'}</small></span>` +
      (room.mission === 'pvp' && m.team ? `<span class="tag">${m.team === 'cop' ? 'POLICE' : 'CRIMINEL'}</span>` : '') +
      (m.vote ? `<span class="tag">${m.vote === 'stealth' ? 'DISCRET' : 'DE FORCE'}</span>` : '') + (m.leader ? '<span class="tag lead">CHEF</span>' : `<span class="tag ${m.ready ? 'ok' : ''}">${m.ready ? 'PRÊT' : 'PAS PRÊT'}</span>`) +
      (lead && m.pid !== myPid ? `<button class="btn small" data-action="mp-kick" data-pid="${esc(m.pid)}">EXCLURE</button>` : '') + '</div>').join('');
    const mine = me && me.vote;
    const cnt = k => room.members.filter(x => x.vote === k).length;
    $('lobby-tactic').innerHTML = Object.entries(TACTICS).map(([k, t]) =>
      `<button class="btn small ${mine === k ? 'primary' : ''}" data-action="mp-vote" data-tactic="${k}">${t.label.toUpperCase()} (${cnt(k)})</button>`).join(' ') +
      `<p class="mut">Tactique retenue : <b>${TACTICS[room.tactic].label}</b> — ${esc(TACTICS[room.tactic].desc)}</p>`;
    const m = missions.find(x => x.id === room.mission);
    if (room.mission === 'pvp') {
      $('lobby-tactic').innerHTML = '<p class="mut">Votre camp :</p>' + [['cop', 'POLICE'], ['crim', 'CRIMINELS']].map(([k, l]) =>
        `<button class="btn small ${me && me.team === k ? 'primary' : ''}" data-action="mp-team" data-team="${k}">${l} (${room.members.filter(x => x.team === k).length})</button>`).join(' ');
    }
    if (lead) {
      $('lobby-cfg').innerHTML =
        `<label class="field">Mission <select id="lobby-mission">${missions.map(x => `<option value="${x.id}" ${x.id === room.mission ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label>` +
        `<label class="field">Difficulté <select id="lobby-diff">${Object.entries(diffs).map(([k, d]) => `<option value="${k}" ${k === room.difficulty ? 'selected' : ''}>${d.label}</option>`).join('')}</select></label>` +
        `<label class="field check"><input type="checkbox" id="lobby-private" ${room.isPrivate ? 'checked' : ''}> Salon privé</label>`;
      $('lobby-actions').innerHTML = '<button class="btn primary" data-action="mp-start">LANCER LA MISSION</button>';
    } else {
      $('lobby-cfg').innerHTML = `<p><b>${esc(m ? m.title : room.mission)}</b><br><small class="mut">${esc(diffs[room.difficulty]?.label || '')} · ${room.isPrivate ? 'privé' : 'public'}</small></p><p class="mut">Seul le chef d'équipe choisit la mission.</p>`;
      $('lobby-actions').innerHTML = `<button class="btn primary" data-action="mp-ready">${me && me.ready ? 'ANNULER PRÊT' : 'JE SUIS PRÊT'}</button>`;
    }
  }
  addChat(el, name, text, sys = false) {
    const d = document.createElement('div');
    if (sys) { d.className = 'sys'; d.textContent = text; }
    else { const b = document.createElement('b'); b.textContent = name + ' : '; d.append(b, document.createTextNode(text)); }
    el.appendChild(d);
    while (el.children.length > 60) el.firstChild.remove();
    el.scrollTop = el.scrollHeight;
  }
  chatFeed(name, text, ms = 9000) {
    const f = $('chat-feed');
    const d = document.createElement('div');
    const b = document.createElement('b'); b.textContent = name + ' : ';
    d.append(b, document.createTextNode(text));
    f.appendChild(d);
    setTimeout(() => d.remove(), ms);
    while (f.children.length > 5) f.firstChild.remove();
  }
  renderCustom(look, palettes) {
    const row = (field, label) => `<h3>${label}</h3><div class="swatches">` + palettes[field].map(c =>
      `<button class="${(look[field] | 0) === c ? 'sel' : ''}" style="background:#${c.toString(16).padStart(6, '0')}" data-action="look-set" data-field="${field}" data-value="${c}"></button>`).join('') + '</div>';
    $('custom-body').innerHTML = row('uniform', 'UNIFORME') + row('vest', 'GILET') +
      `<label class="field check"><input type="checkbox" id="look-helmet" ${look.helmet !== false ? 'checked' : ''}> Casque</label>` + row('helmetColor', 'COULEUR DU CASQUE');
  }
  renderBriefing(title, sub, text, i, n) {
    $('brief-title').textContent = title; $('brief-sub').textContent = sub;
    $('brief-text').textContent = text;
    $('brief-dots').textContent = '●'.repeat(i + 1) + '○'.repeat(Math.max(0, n - i - 1));
  }
  // Armurerie : liste, statistiques de l'arme effective et choix d'accessoires
  renderArmory(sel, loadoutMap) {
    $('arm-list').innerHTML = WEAPON_ORDER.map(id =>
      `<button class="btn small ${id === sel ? 'primary' : ''}" data-action="arm-pick" data-id="${id}">${esc(WEAPONS[id].name)}</button>`).join('');
    const base = WEAPONS[sel], att = cleanAtt(sel, loadoutMap[sel]), eff = applyAtt(base, att), opt = ATT_OPTIONS[sel];
    const bar = (label, v, max) => `<div class="mut" style="font-size:12px;margin-top:4px">${label}</div><div class="bar"><i style="width:${Math.max(4, Math.min(100, v / max * 100))}%"></i></div>`;
    $('arm-stats').innerHTML = `<p class="mut">${esc(base.type)} — ${esc(base.desc)}</p>` +
      bar(`Dégâts : ${Math.round(eff.dmg * eff.pellets)}`, eff.dmg * eff.pellets, 100) +
      bar(`Cadence : ${(1 / eff.interval).toFixed(1)} tirs/s`, 1 / eff.interval, 15) +
      bar('Précision (visée)', 100 - eff.spreadAim * 1500, 100) +
      bar('Stabilité (recul)', 100 - eff.recoil * 1600, 100) +
      bar(`Discrétion${eff.suppressed ? ' (silencieux)' : ''}`, 100 - eff.noise * 2.2, 100) +
      bar(`Chargeur : ${eff.mag} · réserve ${eff.reserve} · zoom x${(1 / (1 - eff.zoom)).toFixed(1)}`, eff.mag, 60);
    const row = (slot, label) => {
      if (slot === 'skin') {
        return `<div class="optrow"><h4>${label}</h4><div class="opts">` + SKINS.map(c =>
          `<button class="sw ${att.skin === c ? 'sel' : ''}" style="background:#${c.toString(16).padStart(6, '0')}" data-action="arm-att" data-slot="skin" data-value="${c}"></button>`).join('') + '</div></div>';
      }
      if (!opt[slot] || opt[slot].length < 2) return '';
      return `<div class="optrow"><h4>${label}</h4><div class="opts">` + opt[slot].map(v =>
        `<button class="${att[slot] === v ? 'sel' : ''}" data-action="arm-att" data-slot="${slot}" data-value="${v}">${esc(ATT_LABELS[v])}</button>`).join('') + '</div></div>';
    };
    $('arm-opts').innerHTML = ATT_SLOTS.map(s => row(s.id, s.label)).join('');
  }

  renderProfileScreen(p, token) {
    const lvl = levelFromXp(p.xp);
    $('profile-body').innerHTML = `<div class="stat-grid"><span>Pseudo</span><span class="v">${esc(p.name)}</span><span>Niveau</span><span class="v">${lvl}</span><span>XP</span><span class="v">${p.xp}</span>` +
      `<span>Missions réussies</span><span class="v">${p.missionsDone}</span><span>Parties jouées</span><span class="v">${p.stats.played}</span><span>Civils secourus</span><span class="v">${p.stats.rescued}</span></div>`;
    $('token-show').value = token || '(pas encore connecté au serveur)';
  }

  renderBindings(controls) {
    const box = $('bind-list');
    box.innerHTML = '';
    for (const a of ACTIONS) {
      const l = document.createElement('span'); l.textContent = a.label;
      const b = document.createElement('button'); b.textContent = controls.label(controls.bind[a.id]);
      b.addEventListener('click', () => {
        b.textContent = 'Appuyez…'; b.classList.add('wait');
        controls.capture(code => {
          if (code !== 'Escape') controls.rebind(a.id, code);
          this.renderBindings(controls);
        });
      });
      box.append(l, b);
    }
  }

  renderResults(r, lv, mp = false) {
    const ok = r.success;
    const up = lv.levelAfter > lv.levelBefore ? `<div class="notif ok">NIVEAU ${lv.levelAfter} ATTEINT !</div>` : '';
    $('results-panel').innerHTML = `
      <h2 class="big-title ${ok ? 'ok' : 'bad'}">${ok ? 'MISSION RÉUSSIE' : 'MISSION ÉCHOUÉE'}</h2>
      <p class="mut">${ok ? 'Tous les civils sont en sécurité.' : esc(r.reason || 'Mission échouée.')}</p>
      <div class="stat-grid">
        <span>Civils secourus</span><span class="v">${r.rescued} / ${r.total}</span>
        <span>Temps</span><span class="v">${fmtTime(r.time)}</span>
        <span>Suspects neutralisés</span><span class="v">${r.neutralised} / ${r.enemyTotal}${r.arrested ? ' (' + r.arrested + ' menottés)' : ''}</span>
        ${r.civHits ? `<span>Tirs sur des civils</span><span class="v">${r.civHits}</span>` : ''}
        <span>Objectif : fouiller toutes les pièces</span><span class="v">${r.rooms ? '✔' : '✘'}</span>
        <span>Tactique</span><span class="v">${esc((TACTICS[r.tactic] || TACTICS.stealth).label)}${r.discreet ? ' · discrétion ✔ (+500)' : ''}</span>
        ${r.intelTotal ? `<span>Documents récupérés</span><span class="v">${r.intel} / ${r.intelTotal}</span>` : ''}
        ${r.needLeader ? `<span>Chef de bande arrêté</span><span class="v">${r.leader ? '✔ (+400)' : '✘'}</span>` : ''}
        <span>Objectif : terminer rapidement</span><span class="v">${r.fast ? '✔' : '✘'}</span>
        <span>Score</span><span class="v">${r.score}</span>
        <span>Expérience gagnée</span><span class="v">+${r.xp} XP</span>
      </div>${up}
      <div class="row">
        ${mp ? '<button class="btn primary" data-action="mp-back">RETOUR AU SALON</button>'
          : '<button class="btn" data-action="menu">MENU PRINCIPAL</button><button class="btn primary" data-action="replay">REJOUER</button>'}
      </div>`;
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
