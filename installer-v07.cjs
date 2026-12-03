// Installe la version 0.7 (braquage, interface tactile, sommation). Tout ou rien.
const fs = require('fs');
const HEIST_JS = "// Mode BRAQUAGE (coop) : argent, caméras, otages, négociation, police, fuite.\nimport { MissionRun, DIFFICULTIES, fmtTime } from './missions.js';\n\nexport const TARGET = 120000;\nconst cop = (x, z, weapon, min) => ({ x, z, level: 0, weapon, variant: 3, min });\nconst wave = [cop(4, 24, 'pistol'), cop(8, 26, 'smg'), cop(34, 11, 'pistol')];\n\nexport const HEIST = {\n  id: 'heist', map: 'bank', heist: true,\n  title: 'BRAQUAGE — La banque', place: 'Vous êtes les criminels', speaker: 'Le Cerveau',\n  intro: 'Volez au moins 120 000 $, puis fuyez jusqu’à la fourgonnette (zone verte). La police arrive dès que l’alarme sonne.',\n  briefing: [\n    'Piratez d’abord les caméras (salle du personnel, à l’est) : plus d’alarme au coffre et les gardes apparaissent sur la carte.',\n    'Prenez les sacs dans la salle des coffres (nord) et l’argent des guichets.',\n    'Prenez des civils en otage, puis négociez : le TÉLÉPHONE libère un otage (+75 s), le MÉGAPHONE tente un bluff (+30 s).',\n    'Toute l’équipe debout doit être à la fourgonnette avec le butin.'\n  ],\n  talk: [\n    '{name}, ici le Cerveau. La banque est à nous ce soir. Enfin, en plein jour.',\n    'D’abord les caméras, dans la salle du personnel. Ensuite le coffre.',\n    'Les civils sont votre monnaie d’échange. Gardez-les à terre et ne leur tirez pas dessus.',\n    'Quand la police arrive, négociez pour gagner du temps. Puis tout le monde à la fourgonnette.'\n  ],\n  hostages: [\n    { name: 'Paul', x: 4, z: 17, level: 0, variant: 0 },\n    { name: 'Inès', x: 14, z: 5.2, level: 0, variant: 1 },\n    { name: 'Nadia', x: 12, z: 16, level: 0, variant: 3 },\n    { name: 'Chloé', x: 16, z: 14, level: 0, variant: 1 }\n  ],\n  enemies: [\n    { x: 6, z: 13, level: 0, weapon: 'pistol', route: [[4, 12.5, 0], [16, 12.5, 0]], variant: 2 },\n    { x: 17, z: 2.8, level: 0, weapon: 'pistol', yaw: Math.PI, variant: 2 },\n    { x: 25, z: 11, level: 0, weapon: 'pistol', yaw: Math.PI / 2, variant: 2, min: 'normal' }\n  ],\n  reinforce: [...wave, ...wave, ...wave, cop(4, 24, 'rifle'), cop(8, 26, 'shotgun'), cop(34, 11, 'rifle')]\n};\n\nconst PROPS = [\n  ['cash', 14.2, 2.4], ['cash', 16.5, 2.0], ['cash', 18.8, 2.4], ['till', 4, 8.6], ['till', 16, 8.6],\n  ['cams', 28.6, 12.6], ['phone', 10, 8.6], ['mega', 12, 18.6]\n];\nexport const setupHeist = world => { for (const [kind, x, z] of PROPS) world.addProp({ kind, x, y: 0, z }); };\n\nexport class HeistRun extends MissionRun {\n  constructor(def, diffKey, world, n, tactic) {\n    super(def, diffKey, world, n, tactic);\n    this.needLeader = false;\n    this.loot = 0; this.hacked = false; this.alarm = false; this.police = 0; this.waves = 0; this.taken = 0; this.cd = 0;\n  }\n  trigger() {\n    if (this.alarm) return false;\n    this.alarm = true;\n    this.police = this.hacked ? 75 : 45;\n    return true;\n  }\n  update(dt, players, world) {\n    if (this.over) return null;\n    this.elapsed += dt;\n    this.cd = Math.max(0, this.cd - dt);\n    const alive = (Array.isArray(players) ? players : [players]).filter(p => !p.dead);\n    if (this.loot >= TARGET && alive.length && alive.every(p => world.inSafeZone(p.pos.x, p.pos.z))) { this.over = true; this.success = true; return null; }\n    if (this.elapsed >= this.timeLimit) { this.fail('La police a encerclé la banque.'); return null; }\n    if (!this.alarm && !this.hacked && this.elapsed > 150) return 'alarm';\n    if (this.alarm && this.waves < 4) {\n      this.police -= dt;\n      if (this.police <= 0) { this.police = 55; this.waves++; return 'police'; }\n    }\n    return null;\n  }\n  snapshot() { return { ...super.snapshot(), hx: [this.loot, this.hacked ? 1 : 0, this.alarm ? 1 : 0, Math.round(this.police), this.waves, this.taken] }; }\n  applySnapshot(m) {\n    super.applySnapshot(m);\n    if (!m.hx) return;\n    const [l, h, a, p, w, t] = m.hx;\n    Object.assign(this, { loot: l, hacked: !!h, alarm: !!a, police: p, waves: w, taken: t });\n  }\n  objectives() {\n    const $$ = v => v.toLocaleString('fr-CA') + ' $';\n    return [\n      { main: true, text: `Butin : ${$$(this.loot)} / ${$$(TARGET)}`, done: this.loot >= TARGET },\n      { main: true, text: 'Fuir à la fourgonnette (zone verte)', done: this.success },\n      { text: 'Pirater les caméras', done: this.hacked },\n      { text: `Otages retenus : ${this.taken}`, done: this.taken > 0 },\n      { text: !this.alarm ? 'Alarme silencieuse' : this.waves >= 4 ? 'Police sur place' : `Police dans ${fmtTime(this.police)}`, failed: false, done: !this.alarm }\n    ];\n  }\n  result() {\n    const score = this.success ? Math.min(12000, Math.round(this.loot / 40) + Math.round(this.remaining * 2)) : Math.round(this.loot / 200);\n    return {\n      missionId: 'heist', difficulty: this.diffKey, success: this.success, reason: this.failReason, heist: true, loot: this.loot,\n      rescued: this.success ? 1 : 0, total: 1, time: this.elapsed, neutralised: this.neutralised, enemyTotal: this.enemyTotal,\n      arrested: this.arrested, civHits: this.civHits, tactic: this.tactic, discreet: false, alarms: this.alarms,\n      intel: 0, intelTotal: 0, leader: false, needLeader: false, rooms: false, fast: false, suspects: false, score, xp: Math.round(score / 8)\n    };\n  }\n}\n";
const files = {};
const get = f => (files[f] ??= fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
if (get('main.js').includes("from './heist.js'")) { console.log('Déjà installé.'); process.exit(0); }
const errors = [];
function rep(f, find, put, all) {
  const s = get(f);
  if (!s.includes(find)) { errors.push(f + ' : ' + find.slice(0, 60)); return; }
  files[f] = all ? s.split(find).join(put) : s.replace(find, () => put);
}
const after = (f, find, add) => rep(f, find, find + add);
const before = (f, find, add) => rep(f, find, add + find);

// --- serveur ---
rep('server.js', "'database.js', 'puppets.js',", "'database.js', 'puppets.js', 'heist.js',");
rep('lobby.js', "'hotel', 'mall'];", "'hotel', 'mall', 'heist'];");

// --- personnages, objets, touches ---
after('enemy.js', "helmetColor: 0x30263a }", ",\n  { uniform: 0x1f3f8f, pants: 0x141c33, skin: 0xd2a47c, hair: 0x222222, vest: 0x0f1c3d, helmet: true, helmetColor: 0x13234d }");
after('maps.js', "lure: ['RADIO', '#ffb0b0', 'Allumer la radio (distraction)']", `,
      cash: ['ARGENT', '#9dffb0', 'Prendre le sac (30 000 $)'],
      till: ['CAISSE', '#9dffb0', 'Vider la caisse (15 000 $)'],
      cams: ['CAMÉRAS', '#8fc8ff', 'Pirater les caméras'],
      phone: ['TÉLÉPHONE', '#ffe08a', 'Négocier : libérer un otage (+75 s)'],
      mega: ['MÉGAPHONE', '#ffe08a', 'Négocier : bluffer (+30 s)']`);
after('controls.js', "{ id: 'radio', label: 'Radio', def: 'KeyT' },", "\n  { id: 'shout', label: 'Sommation / crier', def: 'KeyG' },");

// --- jeu ---
after('main.js', "import { worldRay, rayCyl } from './combat.js';", "\nimport { HEIST, HeistRun, setupHeist } from './heist.js';\nif (!MISSIONS.includes(HEIST)) MISSIONS.push(HEIST);");
after('main.js', "buildWorld(def.map);", "\n  if (def.heist) setupHeist(world);");
rep('main.js', "mission = new MissionRun(def, selDiff, world, enemies.length, selTactic);",
  "mission = new (def.heist ? HeistRun : MissionRun)(def, selDiff, world, enemies.length, selTactic);\n  $('brief-name').firstChild.textContent = (def.speaker || COMMANDER).toUpperCase() + ' ';\n  $('hud-rescued').classList.toggle('hidden', !!def.heist);");
rep('main.js', '${COMMANDER} · ', '${(mission && mission.def.speaker) || COMMANDER} · ', true);
after('main.js', "ui.renderResults(r, lv, !!mp);", `
  if (r.heist) {
    const p = $('results-panel');
    p.querySelector('.big-title').textContent = r.success ? 'BRAQUAGE RÉUSSI' : 'BRAQUAGE RATÉ';
    p.querySelector('p.mut').textContent = r.success ? 'Butin : ' + r.loot.toLocaleString('fr-CA') + ' $' : r.reason || '';
    p.querySelector('.stat-grid').innerHTML = '<span>Butin</span><span class="v">' + (+r.loot).toLocaleString('fr-CA') + ' $</span><span>Score</span><span class="v">' + (+r.score) + '</span>';
  }`);
rep('main.js', "if (h.state === 'safe') continue;\n    const t = h.state === 'follow'",
  "if (h.state === 'safe' || (mission.def.heist && h.state !== 'scared')) continue;\n    const t = mission.def.heist ? `Prendre ${h.name} en otage` : h.state === 'follow'");
rep('main.js', "const msg = current.obj.interact(ctx);", "const msg = mission.def.heist ? takeHostage(current.obj) : current.obj.interact(ctx);");
rep('main.js', "const msg = h.interact(ctx, r);", "const msg = mission.def.heist ? takeHostage(h) : h.interact(ctx, r);");
rep('main.js', "  onAlarm() {\n    mission.alarms++;", "  onAlarm() {\n    mission.alarms++;\n    if (mission.def.heist) { raiseAlarm('Un garde a donné l’alarme !'); return; }");
before('main.js', "function usProp(p, who) {", `// --- braquage (hôte / solo) ---
function raiseAlarm(why) {
  if (mission.trigger()) notifyAll(why + ' La police arrive.', 'bad', 4500, 'radio');
}
function takeHostage(h) {
  if (h.state !== 'scared') return '';
  h.state = 'hold';
  mission.taken++;
  ctx.say(h, 'D’accord, d’accord, je me couche !');
  ui.setObjectives(mission.objectives());
  return h.name + ' est votre otage.';
}
function policeWave() {
  const list = reinforceList(mission.def, selDiff);
  const start = enemies.length - (mission.baseEnemies ??= enemies.length);
  for (const rd of list.slice(start, start + 3)) {
    const en = new Enemy(world, rd, DIFF());
    const p = playersList().find(q => !q.dead) || player;
    en.state = 'investigate'; en.invTarget = { x: p.pos.x, z: p.pos.z, lvl: p.level }; en.waitT = 0;
    enemies.push(en);
    mission.enemyTotal++;
  }
  notifyAll('La POLICE donne l’assaut !', 'bad', 4500, 'radio');
}
function heistProp(p, tell) {
  const m = mission;
  if (p.kind === 'cash' || p.kind === 'till') {
    hideProp(p);
    m.loot += p.kind === 'cash' ? 30000 : 15000;
    notifyAll('Butin : ' + m.loot.toLocaleString('fr-CA') + ' $', 'ok', 2500, 'success');
    if (p.kind === 'cash' && !m.hacked) raiseAlarm('Alarme du coffre !');
  } else if (p.kind === 'cams') {
    hideProp(p);
    m.hacked = true;
    if (m.alarm) m.police += 30;
    notifyAll('Caméras piratées : gardes visibles sur la carte.', 'ok', 4000, 'radio');
  } else if (!m.alarm) tell('Personne au bout du fil : la police ne sait encore rien.');
  else if (m.cd > 0) tell('Le négociateur rappelle dans ' + Math.ceil(m.cd) + ' s.');
  else if (p.kind === 'phone') {
    const h = hostages.find(x => x.state === 'hold');
    if (!h) { tell('Aucun otage à libérer.'); return; }
    h.state = 'safe';
    h.pos.set(23, 0, 23);
    h.safeTarget = { x: 22, z: 23 };
    m.taken--; m.police += 75; m.cd = 15;
    notifyAll(h.name + ' est libéré : la police recule (+75 s).', 'ok', 4000, 'radio');
  } else {
    if (!m.taken) { tell('Sans otage, personne ne vous écoute.'); return; }
    m.cd = 30;
    if (Math.random() < 0.65) { m.police += 30; notifyAll('Le bluff marche (+30 s).', 'ok', 3500, 'radio'); }
    else { m.police = Math.max(1, m.police - 15); notifyAll('Le négociateur ne vous croit pas !', 'bad', 3500, 'radio'); }
  }
  ui.setObjectives(m.objectives());
}
// Sommation : les suspects proches, devant et visibles, peuvent se rendre ; les civils s'exécutent
function resolveShout(who) {
  const fx = -Math.sin(who.yaw), fz = -Math.cos(who.yaw);
  const seen = o => {
    const dx = o.pos.x - who.pos.x, dz = o.pos.z - who.pos.z, d = Math.hypot(dx, dz);
    if (d > 8 || d < 0.1 || Math.abs(o.pos.y - who.pos.y) > 1.5 || (dx * fx + dz * fz) / d < 0.7) return false;
    return worldRay(world, who.pos.x, who.pos.y + 1.5, who.pos.z, dx / d, 0, dz / d, d) >= d - 0.4;
  };
  for (const e of enemies) {
    if (!e.active || !seen(e) || (e.shoutCd || 0) > performance.now()) continue;
    e.shoutCd = performance.now() + 8000;
    const chance = (e.def.leader ? 0.08 : 0.25) + (e.health < e.maxHealth ? 0.35 : 0) + (e.state !== 'combat' ? 0.2 : 0);
    if (Math.random() < chance) e.hurt(e.health + 1, ctx);
    else e.hear(who.pos.x, who.pos.y, who.pos.z, 20, ctx);
  }
  if (mission.def.heist) for (const h of hostages) if (h.state === 'scared' && seen(h)) takeHostage(h);
  ctx.alert(who.pos, 12);
}
let shoutT = 0;
function doShout() {
  if (performance.now() - shoutT < 1500) return;
  shoutT = performance.now();
  const text = mission.def.heist ? 'À TERRE ! Personne ne bouge !' : 'POLICE ! Lâchez votre arme !';
  ui.subtitle(profile.name, text, 2000);
  audio.voice(150, 1, 0);
  if (mp && !mp.host) net.game('req', { a: 'shout' });
  else resolveShout(player);
}

`);
after('main.js', "function usProp(p, who) {\n  if (p.used) return false;", `
  if (['cash', 'till', 'cams', 'phone', 'mega'].includes(p.kind)) {
    heistProp(p, text => (who === player ? ui.notify(text, '', 2500) : net.game('to', { a: 'notify', text }, who.pid)));
    return true;
  }`);
before('main.js', "  const rp = r.pos;\n  switch (d.a) {", "  if (d.a === 'shout') { if (!r.dead && performance.now() - (r.shoutT || 0) > 1400) { r.shoutT = performance.now(); resolveShout(r); } return; }\n");
before('main.js', "  else if (a === 'view') player.thirdPerson", "  else if (a === 'shout') doShout();\n");
rep('main.js', "      if (ev) randomEvent(ev);\n      commsTick();\n    }\n    if (mission.over) endMission();",
  "      if (ev) gameEvent(ev);\n      if (!mission.def.heist) commsTick();\n    }\n    if (mission.over) endMission();");
rep('main.js', "const ev = mission.update(dt, playersList(), world);\n    if (ev) randomEvent(ev);\n    commsTick();",
  "const ev = mission.update(dt, playersList(), world);\n    if (ev) gameEvent(ev);\n    if (!mission.def.heist) commsTick();");
before('main.js', "function randomEvent(type) {", "function gameEvent(ev) {\n  if (ev === 'police') policeWave();\n  else if (ev === 'alarm') raiseAlarm('Les caméras vous ont repérés !');\n  else randomEvent(ev);\n}\n");
rep('main.js', "ui.drawMinimap(world, player, hostages, enemies,", "ui.drawMinimap(world, player, hostages, mission.hacked ? enemies.map(e => ({ pos: e.pos, level: e.level, downed: e.downed, canSee: true, state: e.downed ? e.state : 'combat' })) : enemies,");

// --- interface tactile ---
rep('mobile-controls.js', "'shadowstrike.touchlayout.v1'", "'shadowstrike.touchlayout.v2'");
const m = get('mobile-controls.js');
const a = m.indexOf('const DEFAULT_POS'), b = m.indexOf('export class MobileControls');
if (a < 0 || b < 0) errors.push('mobile-controls.js : disposition');
else files['mobile-controls.js'] = m.slice(0, a) + `const DEFAULT_POS = {
  joy: { x: 0.12, y: 0.75 }, fire: { x: 0.88, y: 0.7 }, aim: { x: 0.95, y: 0.52 }, reload: { x: 0.77, y: 0.82 },
  jump: { x: 0.95, y: 0.87 }, crouch: { x: 0.86, y: 0.9 }, interact: { x: 0.76, y: 0.62 }, kick: { x: 0.84, y: 0.48 },
  weapon: { x: 0.68, y: 0.9 }, run: { x: 0.23, y: 0.58 }, shout: { x: 0.12, y: 0.47 }, radio: { x: 0.05, y: 0.52 },
  view: { x: 0.43, y: 0.06 }, pause: { x: 0.57, y: 0.06 }
};
const BUTTONS = [
  { id: 'interact', label: 'AGIR', title: 'Interagir' },
  { id: 'jump', label: 'SAUT', title: 'Saut' },
  { id: 'crouch', label: 'BAS', title: 'Accroupi' },
  { id: 'run', label: 'COURIR', title: 'Course' },
  { id: 'radio', label: 'RADIO', title: 'Radio' },
  { id: 'shout', label: 'CRIER', title: 'Sommation' },
  { id: 'view', label: 'VUE', title: 'Vue' },
  { id: 'pause', label: 'PAUSE', title: 'Pause' },
  { id: 'fire', label: 'TIR', title: 'Tirer', big: true },
  { id: 'aim', label: 'VISER', title: 'Viser' },
  { id: 'reload', label: 'RECH.', title: 'Recharger' },
  { id: 'weapon', label: 'ARME', title: 'Changer d\\'arme' },
  { id: 'kick', label: 'PIED', title: 'Coup de pied' }
];

` + m.slice(b);
rep('mobile-controls.js', "this.root.classList.toggle('hidden', !v);", "this.root.classList.toggle('hidden', !v);\n    if (v) document.body.classList.add('touch');");

rep('main.js', "h.state = 'hold';\n  mission.taken++;", "h.state = 'hold';\n  h.captive = true;\n  mission.taken++;");
rep('hostage.js', "case 'hold':\n        this.char.setPose('idle');", "case 'hold':\n        this.char.setPose(this.captive ? 'cower' : 'idle');");
rep('enemy.js', "ctx.shout(this, ['Police ? Restez où vous êtes !', 'Il est là !', 'Il est armé, tirez !']", "ctx.shout(this, (this.def.variant === 3 ? ['POLICE ! Rendez-vous !', 'Lâchez votre arme !', 'Suspect en vue !'] : ['Police ? Restez où vous êtes !', 'Il est là !', 'Il est armé, tirez !'])");
files['style.css'] = get('style.css') + `
/* --- v0.7 : interface tactile --- */
.tc-btn{width:60px;height:60px;font-size:11px;letter-spacing:.04em;background:rgba(10,14,12,.38);border:1.5px solid rgba(255,255,255,.32)}
.tc-btn.big{width:92px;height:92px;font-size:17px;background:rgba(217,164,65,.3)}
.tc-joy{width:132px;height:132px;background:rgba(255,255,255,.05);border-width:1.5px}
.tc-knob{width:56px;height:56px}
body.touch #hud{font-size:12px;padding:0}
body.touch #hud-objectives{left:max(8px,env(safe-area-inset-left));top:8px;max-width:230px;padding:5px 8px;background:rgba(8,12,10,.42)}
body.touch #hud-objectives h4{display:none}
body.touch #obj-list{font-size:11px}
body.touch #obj-list li{margin:1px 0}
body.touch #hud-top-right{right:8px;top:8px}
body.touch #hud-timer{font-size:15px}
body.touch #minimap{width:100px;height:117px;opacity:.85}
body.touch #hud-team{left:8px;top:122px;bottom:auto;padding:4px 8px;font-size:11px;background:rgba(8,12,10,.35)}
body.touch #hud-weapon{right:auto;left:50%;transform:translateX(-50%);bottom:30px;min-width:0;padding:3px 12px;text-align:center;background:rgba(8,12,10,.4)}
body.touch #wp-slots,body.touch #wp-name{display:none}
body.touch #wp-ammo{font-size:20px}
body.touch #hud-health{bottom:6px;width:180px}
body.touch #hud-health span{display:none}
body.touch #prompt{bottom:30%;font-size:12px;max-width:50%;text-align:center}
body.touch #subtitles{bottom:auto;top:64%;font-size:13px;max-width:44%}
body.touch #notifs{top:12%;font-size:12px;max-width:50%}
body.touch #chat-btn{top:200px;left:8px}
@media (max-height:500px){body.touch #minimap{width:76px;height:89px}.tc-btn{width:50px;height:50px;font-size:10px}.tc-btn.big{width:74px;height:74px}}
`;
const h = get('index.html');
if (!h.includes('data-target="mp">MULTIJOUEUR')) after('index.html', 'data-target="missions">JOUER EN SOLO</button>', '\n    <button class="btn" data-action="goto" data-target="mp">MULTIJOUEUR</button>');

if (errors.length) { console.log('RIEN N’A ÉTÉ CHANGÉ. Introuvable :\n' + errors.join('\n')); process.exit(1); }
for (const f in files) fs.writeFileSync(f, files[f]);
fs.writeFileSync('heist.js', HEIST_JS);
console.log('Version 0.7 installée.');
