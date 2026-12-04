import * as THREE from 'three';
import { loadSettings, saveSettings, loadProfile, saveProfile, recordMission, levelFromXp } from './database.js';
import { Net, getToken, setToken } from './multiplayer.js';
import { EnemyPuppet, HostagePuppet, RemotePlayer, enemyCode, hostageCode } from './puppets.js';
import { AudioSys } from './audio.js';
import { Controls } from './controls.js';
import { MobileControls } from './mobile-controls.js';
import { UI } from './interface.js';
import { MAPS } from './maps.js';
import { decorate } from './decor.js';
import { createImmersion } from './immersion.js';
import { createGadgets, FLASH_MAX } from './gadgets.js';
import { enlarge, populate } from './grand.js';
import { buildTower, makeHeli } from './tower.js';
import { PVP, PvpRun, setupPvp, pvpSpawn } from './pvp.js';
import { Player } from './player.js';
import { Hostage } from './hostage.js';
import { Enemy } from './enemy.js';
import { Nav } from './nav.js';
import { MISSIONS, MissionRun, DIFFICULTIES, TACTICS, COMMANDER, briefingScript, reinforceList, enemyAllowed } from './missions.js';
import { Loadout } from './inventory.js';
import { WEAPON_ORDER, WEAPONS, buildGun, applyAtt, cleanAtt, ATT_OPTIONS } from './weapons.js';
import { Effects } from './effects.js';
import { worldRay, rayCyl } from './combat.js';
import { HEIST, HeistRun, setupHeist } from './heist.js';
if (!MISSIONS.includes(HEIST)) MISSIONS.push(HEIST);
MISSIONS.push(PVP);
MAPS.tower = buildTower;
// anciennes cartes agrandies (le braquage et police contre criminels profitent de la banque agrandie)
const SIZES = { house: [20, 18], bank: [30, 20], warehouse: [36, 24], hotel: [40, 26], mall: [50, 30] };
for (const [id, [W, D]] of Object.entries(SIZES)) {
  MAPS[id] = enlarge(MAPS[id]);
  for (const def of MISSIONS) if (def.map === id && !def.heist && !def.pvp) populate(def, W, D);
}

const $ = id => document.getElementById(id);
const settings = loadSettings();
const profile = loadProfile();
profile.look = { uniform: 0x2f3b4d, vest: 0x1d1f22, helmet: true, helmetColor: 0x20242a, ...(profile.look || {}) };
const PALETTES = {
  uniform: [0x2f3b4d, 0x3b4a3a, 0x4a3b2f, 0x4d2f2f, 0x2f4d4a, 0x3d3d44, 0x5a4a8a, 0x8a6a2f],
  vest: [0x1d1f22, 0x2d3a2d, 0x3a2d2d, 0x44464a, 0x2a3548],
  helmetColor: [0x20242a, 0x3a3f33, 0x4a4036, 0x2c3a4d, 0x5a1f1f]
};
profile.loadout = profile.loadout || {};
const attOf = id => cleanAtt(id, profile.loadout[id]);
const defOf = id => applyAtt(WEAPONS[id], attOf(id));
const net = new Net();
let room = null, pendingJoin = null, adoptServer = false, chatOpen = false;
try { const q = new URLSearchParams(location.search).get('room'); if (q && /^[A-Za-z0-9]{3,8}$/.test(q)) pendingJoin = q.toUpperCase(); } catch { /* ignoré */ }
const NOCTRL = { consumeLook: () => ({ x: 0, y: 0 }), move: () => ({ x: 0, y: 0 }), isDown: () => false };
const canvas = $('gl');
const audio = new AudioSys();
audio.setVolume(settings.volume);
const controls = new Controls(canvas);
controls.sens = settings.sens;
controls.sensTouch = settings.sensTouch;
const ui = new UI();
const mobile = new MobileControls($('touch-root'), controls);

// --- rendu ------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x24324c);
scene.fog = new THREE.Fog(0x24324c, 45, 130);
const camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.12, 160);
const hemi = new THREE.HemisphereLight(0xa9bbe0, 0x3c3a40, 2.6);
const sun = new THREE.DirectionalLight(0xc9d6f5, 2.2);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.04;
scene.add(hemi, sun, sun.target, camera);

let resScale = 1;
function applyRes() {
  const cap = { low: 1, medium: 1.5, high: 2 }[settings.quality];
  renderer.setPixelRatio(Math.max(0.5, Math.min(devicePixelRatio, cap) * resScale));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
const baseHemi = () => 2.6 * settings.brightness * (world ? world.sky.hemi : 1) * (settings.quality === 'low' ? 1.15 : 1);

function fitSun() {
  const f = world.footprint;
  const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
  const half = Math.max(f.x1 - f.x0, f.z1 - f.z0) * 0.5 + 14;
  sun.target.position.set(cx, 0, cz);
  sun.position.set(cx - 0.55 * half, 1.1 * half, cz - 0.4 * half);
  const sc = sun.shadow.camera;
  sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = half * 4;
  sc.updateProjectionMatrix();
}

function applyQuality() {
  const q = settings.quality;
  renderer.shadowMap.enabled = q !== 'low';
  renderer.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  sun.castShadow = q !== 'low';
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  sun.shadow.mapSize.set(2048, 2048);
  if (world) {
    const maxTier = q === 'high' ? 2 : q === 'medium' ? 1 : 0;
    for (const l of world.lights) l.light.visible = l.tier <= maxTier;
    sun.intensity = 2.2 * world.sky.sun;
  }
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  hemi.intensity = baseHemi();
  camera.fov = settings.fov;
  applyRes();
}

// --- état du jeu ---------------------------------------------------------------
let state = 'start';           // start | menu | loading | playing | paused | results
let world = null, nav = null, effects = null;
let player = null, hostages = [], enemies = [], mission = null, loadout = null;
const power = { off: false, t: 0 };   // courant coupé par le disjoncteur
let brief = null, comm = { half: false, two: false, leader: false };
let mp = null;   // partie multijoueur en cours : { host, info, remotes, ... }
let selMission = MISSIONS[0].id, selDiff = 'normal', selTactic = 'stealth';
let settingsBack = 'main';
let flicker = 0, uiAcc = 0, mmAcc = 0, hudAcc = 0, orbit = 0, current = null;
let aimK = 0, kick = 0, flashT = 0, fireAnim = 0, lastFov = 0;
const vms = {};
const vmRoot = new THREE.Group();
camera.add(vmRoot);
const immersion = createImmersion({ audio, camera, scene, vmRoot });
const gadgets = createGadgets({ scene, camera, audio, notify: t => ui.notify(t, '', 3500) });
let flashes = FLASH_MAX;

const DIFF = () => DIFFICULTIES[selDiff];
const TAC = () => TACTICS[mission ? mission.tactic : selTactic];
const isTouch = () => settings.touch === 'on' || (settings.touch === 'auto' && matchMedia('(pointer: coarse)').matches);
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

function buildWorld(mapId, heist = false) {
  if (world) { scene.remove(world.group); world.dispose(); }
  world = MAPS[mapId]();
  decorate(world, mapId, heist);
  scene.add(world.group);
  scene.background.set(world.sky.bg);
  scene.fog.color.set(world.sky.fog);
  scene.fog.near = world.sky.fogNear; scene.fog.far = world.sky.fogFar;
  effects = new Effects(world.group);
  fitSun();
  applyQuality();
}

function spatial(pos) {
  const dx = pos.x - camera.position.x, dz = pos.z - camera.position.z, dy = pos.y - camera.position.y;
  const dist = Math.hypot(dx, dy, dz);
  const yaw = player ? player.yaw : 0;
  const pan = (dx * Math.cos(yaw) + dz * -Math.sin(yaw)) / Math.max(dist, 0.1);
  return { gain: Math.max(0.05, 1 / (1 + dist * 0.25)), pan, dist };
}

// --- armes : modèles à la première personne -----------------------------------------
function buildViewmodels() {
  vmRoot.clear();
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  for (const id of WEAPON_ORDER) {
    const g = buildGun(id, attOf(id));
    const flash = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.1), flashMat);
    flash.position.set(0, 0.03, g.userData.muzzleZ - 0.05);
    flash.visible = false;
    g.add(flash);
    g.userData.flash = flash;
    g.visible = false;
    vmRoot.add(g);
    vms[id] = g;
  }
}
buildViewmodels();

function equip() {
  const id = loadout.cur.def.id;
  for (const k in vms) vms[k].visible = false;
  player.char.setWeapon(buildGun(id, attOf(id)));
  ui.setWeapon(loadout);
}

const lunetteEl = document.createElement('div');
lunetteEl.style.cssText = 'position:absolute;inset:0;display:none;pointer-events:none;background:' +
  'linear-gradient(#000,#000) center/100% 1px no-repeat,linear-gradient(#000,#000) center/1px 100% no-repeat,' +
  'radial-gradient(circle at center,transparent 0 36vmin,#000 36.5vmin)';
document.getElementById('hud').prepend(lunetteEl);

function updateViewmodel(dt) {
  const id = loadout.cur.def.id;
  const g = vms[id];
  const show = !player.thirdPerson && !player.dead;
  const scoped = show && loadout.cur.def.att?.optic === 'scope' && aimK > 0.85;
  lunetteEl.style.display = scoped ? 'block' : 'none';
  document.getElementById('crosshair').style.display = scoped ? 'none' : '';
  for (const k in vms) vms[k].visible = show && !scoped && k === id;
  if (!show) return;
  kick = Math.max(0, kick - dt * 7);
  const walk = Math.min(player.speed / 4.6, 1);
  const bobX = Math.sin(player.bobPhase * 0.5) * 0.008 * walk;
  const bobY = Math.abs(Math.sin(player.bobPhase * 0.5)) * 0.01 * walk;
  const hx = 0.2, hy = -0.22, hz = -0.42;
  const ax = 0.0, ay = -0.14, az = -0.34;
  let x = hx + (ax - hx) * aimK + bobX;
  let y = hy + (ay - hy) * aimK - bobY;
  let z = hz + (az - hz) * aimK + kick * 0.07;
  let rx = kick * 0.12, rz = 0;
  if (loadout.reloading) {
    const p = 1 - loadout.reload / loadout.cur.def.reload;
    const s = Math.sin(Math.PI * Math.min(1, p));
    y -= 0.2 * s; rx -= 0.5 * s; rz = 0.4 * s;
  }
  if (loadout.switchT > 0) {
    const s = loadout.switchT / 0.45;
    y -= 0.3 * s; rx -= 0.4 * s;
  }
  g.position.set(x, y, z);
  g.rotation.set(rx, 0.04 * (1 - aimK), rz);
  g.userData.flash.visible = flashT > 0;
}

// --- mission ---------------------------------------------------------------------
async function launch(info = null) {
  state = 'loading';
  ui.loading(true, 'Chargement de la carte…');
  audio.musicMenu(false);
  await nextFrame(); await nextFrame();
  if (info) { selMission = info.mission; selDiff = info.difficulty; selTactic = TACTICS[info.tactic] ? info.tactic : 'stealth'; }
  const def = MISSIONS.find(m => m.id === selMission);
  if (def.pvp && !info) { state = 'menu'; ui.loading(false); ui.show('missions'); alert('Police contre criminels se joue en ligne : Multijoueur, puis créez un salon.'); return; }
  buildWorld(def.map, !!def.heist);
  if (def.heist) setupHeist(world);
  if (def.pvp) setupPvp(world);
  nav = new Nav(world);
  const slot = info ? Math.max(0, info.members.findIndex(m => m.pid === net.pid)) : 0;
  const OFFS = [0, 1.1, -1.1, 2.2, -2.2];
  player = new Player(world, { ...world.spawn, x: world.spawn.x + OFFS[slot % 5] }, profile.look);
  if (def.pvp) {
    const me = info.members[slot];
    const sp = pvpSpawn(me.team, info.members.filter((m, i) => i < slot && m.team === me.team).length);
    player.pos.set(sp.x, sp.y, sp.z); player.yaw = sp.yaw;
  }
  if (heli) { scene.remove(heli); heli = null; }
  world.group.add(player.char.group);
  player.onStep = (run, crouch) => {
    audio.step(run, crouch);
    if (run) ctx.alert(player.pos, 7 * TAC().step);
  };
  buildViewmodels();
  loadout = new Loadout(WEAPON_ORDER, defOf);
  loadout.ammoMul = TACTICS[selTactic].ammo;
  loadout.refill();
  mp = null;
  if (info) {
    mp = {
      host: info.host === net.pid, info, remotes: new Map(), snapT: 0, stateT: 0, lastSnap: performance.now(),
      warned: false, lastShot: new Map(), stepAcc: new Map(), uiT: 0
    };
    for (const m of info.members) if (m.pid !== net.pid) mp.remotes.set(m.pid, new RemotePlayer(world, m));
  }
  const defsE = def.enemies.filter(e => enemyAllowed(e, selDiff));
  if (!mp || mp.host) {
    hostages = def.hostages.map(h => new Hostage(world, h));
    enemies = defsE.map(e => new Enemy(world, e, DIFF()));
  } else {
    hostages = def.hostages.map(h => new HostagePuppet(world, h));
    enemies = defsE.map(e => new EnemyPuppet(world, e));
  }
  mission = new (def.pvp ? PvpRun : def.heist ? HeistRun : MissionRun)(def, selDiff, world, enemies.length, selTactic);
  $('brief-name').firstChild.textContent = (def.speaker || COMMANDER).toUpperCase() + ' ';
  $('hud-rescued').classList.toggle('hidden', !!def.heist || !!def.pvp);
  if (mp && def.pvp) for (const r of mp.remotes.values()) r.tag.visible = teamOf(r) === teamOf(player);
  current = null; flicker = 0; aimK = 0; kick = 0; flashT = 0;
  player.recoil = 0; player.heat = 0;
  power.off = false; power.t = 0;
  equip();
  flashes = FLASH_MAX; gadgets.reset();
  ui.setHealth(100);
  refreshTeam();
  ui.setRescued(0, mission.total);
  ui.setObjectives(mission.objectives());
  $('chat-btn').classList.toggle('hidden', !mp);
  $('chat-feed').innerHTML = '';
  $('net-warn').classList.add('hidden');
  if (mp) mp.baseEnemies = enemies.length;
  comm = { half: false, two: false, leader: false };
  // briefing avec le commandant, puis la partie commence
  state = 'briefing';
  controls.enabled = false;
  const names = [profile.name, ...(mp ? [...mp.remotes.values()].map(r => r.name) : [])];
  brief = { lines: briefingScript(def, selTactic, selDiff, names), i: 0, n: 0, def, timer: null };
  ui.show('briefing');
  briefLine();
}

function briefLine() {
  const b = brief;
  if (!b) return;
  clearInterval(b.timer);
  const text = b.lines[b.i];
  b.n = 0;
  ui.renderBriefing(b.def.title, `${(mission && mission.def.speaker) || COMMANDER} · ${TACTICS[selTactic].label} · ${DIFFICULTIES[selDiff].label}`, '', b.i, b.lines.length);
  audio.radio();
  b.timer = setInterval(() => {
    b.n = Math.min(text.length, b.n + 2);
    ui.renderBriefing(b.def.title, `${(mission && mission.def.speaker) || COMMANDER} · ${TACTICS[selTactic].label} · ${DIFFICULTIES[selDiff].label}`, text.slice(0, b.n), b.i, b.lines.length);
    if (b.n % 6 === 0) audio.voice(130 + (b.i % 3) * 20, 0.35, 0);
    if (b.n >= text.length) clearInterval(b.timer);
  }, 30);
}
function briefNext() {
  const b = brief;
  if (!b) return;
  if (b.n < b.lines[b.i].length) { b.n = b.lines[b.i].length; clearInterval(b.timer); ui.renderBriefing(b.def.title, `${(mission && mission.def.speaker) || COMMANDER} · ${TACTICS[selTactic].label} · ${DIFFICULTIES[selDiff].label}`, b.lines[b.i], b.i, b.lines.length); return; }
  if (b.i + 1 >= b.lines.length) { beginPlay(); return; }
  b.i++; briefLine();
}
function beginPlay() {
  if (brief) { clearInterval(brief.timer); brief = null; }
  if (state !== 'briefing') return;
  const def = mission.def;
  ui.showHud(true);
  ui.show(null);
  state = 'playing';
  controls.enabled = true;
  player.invuln = 6;
  if (def.heli) startHeli();
  if (def.pvp) ui.notify(teamOf(player) === 'crim' ? 'Vous êtes CRIMINEL : volez et fuyez par l’est.' : 'Vous êtes POLICIER : arrêtez les criminels.', 'ok', 6000);
  audio.ambience(true);
  ui.notify(`${def.title.split('—')[0].trim()} : ${enemies.length} suspects armés signalés.`, '', 5000);
  ui.notify(`Tactique : ${TACTICS[selTactic].label.toUpperCase()}`, 'ok', 5000);
  if (mp) ui.notify(mp.host ? "Vous êtes le chef d'équipe (hôte de la partie)." : "Vous suivez le chef d'équipe : restez groupés.", '', 5000);
  if (isTouch()) mobile.setVisible(true);
  else { controls.requestLock(); ui.lockHint(true); }
}

function refreshTeam() {
  if (!mp) { ui.setTeam([{ name: profile.name }], true); return; }
  const rows = [{ name: profile.name, hp: player.health, dead: player.dead }];
  for (const r of mp.remotes.values()) rows.push({ name: r.name, hp: r.health, dead: r.dead });
  ui.setTeam(rows, false);
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  controls.enabled = false;
  controls.down.clear();
  controls.mouse = [false, false, false];
  controls.releaseLock();
  mobile.setVisible(false);
  ui.lockHint(false);
  ui.show('pause');
}
function resume() {
  state = 'playing';
  ui.show(null);
  controls.enabled = true;
  if (isTouch()) mobile.setVisible(true);
  else controls.requestLock();
}
function leaveRun() {
  torch.visible = false; leanK = 0;
  if (heli) { scene.remove(heli); heli = null; }
  state = 'menu';
  closeChat(true);
  ui.showHud(false); ui.lockHint(false);
  mobile.setVisible(false);
  controls.enabled = false; controls.releaseLock();
  player = null; hostages = []; enemies = []; mission = null; mp = null;
  buildWorld('house');
  audio.ambience(false); audio.musicMenu(true);
}
function toMenu() {
  leaveRun();
  ui.renderProfile(profile);
  ui.show('main');
}
function backToLobby() {
  leaveRun();
  if (room) { ui.renderLobby(room, net.pid, MISSIONS, DIFFICULTIES); ui.show('lobby'); } else ui.show('mp');
}
function endMission(r) {
  if (state === 'results' || !mission) return;
  r = r || mission.result();
  const own = r.pvp ? { ...r, success: r.winner === teamOf(player), rescued: r.winner === teamOf(player) ? 1 : 0 } : null;
  if (mp && mp.host) {
    net.game('snap', buildSnap());
    net.game('ev', { a: 'end', r });
    net.send({ t: 'endrun', summary: { success: r.success, reason: r.reason || '' } });
  }
  if (own) r = own;
  let lv;
  if (mp) {
    const l = levelFromXp(profile.xp);
    lv = { levelBefore: l, levelAfter: l };
    net.send({ t: 'result', missionId: r.missionId, difficulty: r.difficulty, success: r.success, rescued: r.rescued, total: r.total, time: r.time, neutralised: r.neutralised, score: r.score });
  } else lv = recordMission(profile, r);
  closeChat(true);
  state = 'results';
  controls.enabled = false; controls.releaseLock();
  controls.mouse = [false, false, false];
  mobile.setVisible(false);
  ui.showHud(false); ui.lockHint(false);
  for (const k in vms) vms[k].visible = false;
  player.thirdPerson = true;
  player.char.setPose(r.success ? 'victory' : 'idle');
  if (r.success) audio.success(); else audio.fail();
  ui.renderResults(r, lv, !!mp);
  if (r.pvp) {
    const p = $('results-panel');
    p.querySelector('.big-title').textContent = r.success ? 'VICTOIRE' : 'DÉFAITE';
    p.querySelector('p.mut').textContent = (r.winner === 'cop' ? 'La police gagne. ' : 'Les criminels gagnent. ') + (r.reason || '');
    p.querySelector('.stat-grid').innerHTML = '';
  }
  if (r.heist) {
    const p = $('results-panel');
    p.querySelector('.big-title').textContent = r.success ? 'BRAQUAGE RÉUSSI' : 'BRAQUAGE RATÉ';
    p.querySelector('p.mut').textContent = r.success ? 'Butin : ' + r.loot.toLocaleString('fr-CA') + ' $' : r.reason || '';
    p.querySelector('.stat-grid').innerHTML = '<span>Butin</span><span class="v">' + (+r.loot).toLocaleString('fr-CA') + ' $</span><span>Score</span><span class="v">' + (+r.score) + '</span>';
  }
  ui.show('results');
}

// --- équipes, hélico, câble, lampe ------------------------------------------------
let heli = null, leanK = 0;
function teamOf(p) {
  if (!mp) return '';
  const pid = p === player ? net.pid : p.pid;
  return mp.info.members.find(m => m.pid === pid)?.team || '';
}
const torch = new THREE.SpotLight(0xfff4d8, 120, 28, 0.42, 0.45, 1.6);
torch.position.set(0.2, -0.15, 0); torch.target.position.set(0, 0, -5); torch.visible = false;
camera.add(torch, torch.target);
function startHeli() {
  const top = 9.25, i = mp ? Math.max(0, mp.info.members.findIndex(m => m.pid === net.pid)) : 0;
  const x = 11 + i * 1.1, z = 12;
  heli = makeHeli(); heli.position.set(13, top + 9, 12); heli.userData.t = 0; scene.add(heli);
  player.pos.set(x, top + 7, z); player.yaw = 0;
  player.startTraverse({ kind: 'rappel', speed: 1.8 }, { x, y: top + 7, z }, { x, y: top, z });
  player.invuln = 12;
  ui.notify('Descente en corde depuis l’hélicoptère…', 'ok', 4000);
}
function heliTick(dt) {
  if (!heli) return;
  const u = heli.userData;
  u.t += dt; u.snd = (u.snd || 0) - dt;
  u.rotor.rotation.y += dt * 25;
  if (u.t > 6) { heli.position.z -= dt * (u.t - 6) * 5; heli.position.y += dt * 2; }
  if (u.snd <= 0) { u.snd = 0.12; audio.noise(0.1, { gain: Math.max(0.02, 0.25 - u.t * 0.018), freq: 160 }); }
  if (u.t > 15) { scene.remove(heli); heli = null; }
}
function leaveCable() {
  const v = player.trav, c = v.def, floor = Math.round(v.y / 3);
  if (v.y < 0.5) { player.trav = null; player.pos.set(c.b.x, 0, c.b.z); }
  else if (floor >= 1 && floor <= 2 && Math.abs(v.y - floor * 3) < 0.8) { player.trav = null; player.pos.set(c.inside, floor * 3, c.b.z); }
  else if (v.y > c.a.y - 1) { player.trav = null; player.pos.set(c.a.x, c.a.y, c.a.z); }
  else ui.notify('Placez-vous devant une ouverture (étage 1 ou 2), tout en bas ou tout en haut.', '', 2500);
}

// --- interactions ------------------------------------------------------------------
function findInteractable() {
  const f = player.forward();
  let best = null, bd = 1e9;
  const consider = (type, obj, x, z, y, text, reach = 2.0) => {
    const dx = x - player.pos.x, dz = z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > reach || Math.abs(y - player.pos.y) > 2) return;
    const dot = (dx * f.x + dz * f.z) / Math.max(d, 0.001);
    if (d > 1.0 && dot < 0.35) return;
    if (d < bd) { bd = d; best = { type, obj, text }; }
  };
  for (const d of world.doors) {
    if (d.broken) continue;
    consider('door', d, d.cx, d.cz, d.y, (d.open ? 'Fermer la porte' : 'Ouvrir la porte') + (d.open ? '' : `  ·  [${controls.label(controls.bind.kick)}] Enfoncer`));
  }
  for (const p of world.props) if (!p.used) consider('prop', p, p.x, p.z, p.y, p.text, p.kind === 'breaker' ? 1.7 : 1.9);
  for (const t of world.traversals) {
    const ends = t.bidir ? [[t.a, t.b], [t.b, t.a]] : [[t.a, t.b]];
    for (const [from, to] of ends) {
      const d = Math.hypot(from.x - player.pos.x, from.z - player.pos.z);
      if (d > 1.8 || Math.abs(from.y - player.pos.y) > 1.5 || d >= bd) continue;
      bd = d;
      const text = t.kind === 'cable' ? 'Se suspendre au' : t.kind === 'climb' ? (to.y > from.y ? 'Escalader' : 'Redescendre') : t.kind === 'zip' ? 'Se suspendre à la tyrolienne' : 'Descendre en rappel';
      best = { type: 'trav', obj: { t, from, to }, text: `${text} — ${t.name}` };
    }
  }
  for (const h of hostages) {
    if (h.state === 'safe' || (mission.def.heist && h.state !== 'scared')) continue;
    const t = mission.def.heist ? `Prendre ${h.name} en otage` : h.state === 'follow' ? `Dire à ${h.name} de rester ici` : `Escorter ${h.name}`;
    consider('hostage', h, h.pos.x, h.pos.z, h.pos.y, t);
  }
  for (const e of enemies) if (e.state === 'surrender') consider('enemy', e, e.pos.x, e.pos.z, e.pos.y, 'Menotter le suspect');
  if (mp) for (const r of mp.remotes.values()) if (r.dead && r.fresh && (!mission.def.pvp || teamOf(r) === teamOf(player))) consider('revive', r, r.pos.x, r.pos.z, r.pos.y, `Réanimer ${r.name}`, 2.2);
  if (world.supply) consider('supply', world.supply, world.supply.x, world.supply.z, 0, 'Se réapprovisionner (munitions + soins)', 2.4);
  return best;
}

// --- multijoueur : rôles -------------------------------------------------------------
// Hôte (chef d'équipe) = fait tourner la simulation (ennemis, otages, mission). Invité = reçoit des instantanés.
const authority = () => !mp || mp.host;
const r2 = n => Math.round(n * 100) / 100;
const evSend = d => { if (mp && mp.host) net.game('ev', d); };
function playersList() {
  if (!mp) return [player];
  const now = performance.now();
  return [player, ...[...mp.remotes.values()].filter(r => r.fresh && now - r.lastRx < 8000)];
}
function notifyAll(text, type = '', ms = 3500, snd = '') {
  ui.notify(text, type, ms);
  if (snd === 'success') audio.success(); else if (snd === 'radio') audio.radio();
  evSend({ a: 'notify', text, type, ms, snd });
}
function showSay(name, text, pos, kind) {
  const s = spatial(pos);
  if (kind === 'e' && s.dist > 25) return;
  ui.subtitle(name, text, kind === 'e' ? 2500 : 3500);
  audio.voice(kind === 'e' ? 110 : (name.length % 2 ? 230 : 180), s.gain, s.pan);
}
// Tirs : traceur + étincelle + son (pour tout le monde)
function playShotFx(w, from, ends, silent, quiet) {
  for (const e of ends) {
    effects.tracer(from, { x: e[0], y: e[1], z: e[2] });
    if (e[3]) effects.spark({ x: e[0], y: e[1], z: e[2] });
  }
  if (!silent) {
    const s = spatial(from);
    audio.shot(w, Math.min(1, s.gain * 1.5) * (quiet ? 0.35 : 1), s.pan);
  }
}

const ctx = {
  get player() { return player; },
  get world() { return world; },
  get nav() { return nav; },
  get diff() { return DIFF(); },
  get sightMul() { return power.off ? 0.55 : 1; },
  // joueur vivant le plus proche d'une entité (null si toute l'équipe est à terre)
  targetFor(e) {
    let best = null, bd = 1e9;
    for (const p of playersList()) {
      if (p.dead) continue;
      const d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) + (Math.abs(p.pos.y - e.pos.y) > 1.5 ? 8 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  },
  say(h, text) {
    showSay(h.name, text, h.pos, 'h');
    evSend({ a: 'say', n: h.name, t: text, x: r2(h.pos.x), y: r2(h.pos.y), z: r2(h.pos.z), k: 'h' });
  },
  shout(e, text) {
    showSay('Suspect', text, e.pos, 'e');
    evSend({ a: 'say', n: 'Suspect', t: text, x: r2(e.pos.x), y: r2(e.pos.y), z: r2(e.pos.z), k: 'e' });
  },
  onSafe(h) {
    mission.rescued++;
    const i = mission.rescued - 1, sz = world.safeZone;
    h.safeTarget = { x: sz.x0 + 1 + (i % 4) * 1.7, z: sz.z0 + 1.2 + Math.floor(i / 4) * 1.7 };
    ui.setRescued(mission.rescued, mission.total);
    notifyAll(`${h.name} est en sécurité !`, 'ok', 3500, 'success');
  },
  onDoor(d) {
    const s = spatial({ x: d.cx, y: d.y, z: d.cz });
    audio.door(s.gain, s.pan);
  },
  onAlarm() {
    mission.alarms++;
    if (mission.def.heist) { raiseAlarm('Un garde a donné l’alarme !'); return; }
    if (mission.tactic === 'stealth' && mission.alarms === 1) notifyAll('Alerte ! Vous avez été repérés : bonus de discrétion perdu.', 'bad', 4500);
    ui.setObjectives(mission.objectives());
  },
  onNeutralised(e) {
    mission.neutralised++;
    if (e && e.def.leader) {
      mission.leaderDown = true;
      commsAll("Le chef est à terre : menottez-le ! Attention, ses complices arrivent par l'entrée !");
      spawnReinforcements(e);
    }
    notifyAll('Suspect neutralisé', 'ok', 2500);
    ui.setObjectives(mission.objectives());
  },
  // Bruit : les suspects non engagés viennent vérifier (hôte / solo seulement).
  alert(pos, radius, except) {
    if (!authority()) return;
    for (const e of enemies) if (e !== except) e.hear(pos.x, pos.y, pos.z, radius, ctx);
  },
  enemyFire(e) {
    const tgt = e.target;
    if (!tgt) return;
    const def = e.weaponDef, diff = DIFF();
    const from = { x: e.pos.x - Math.sin(e.yaw) * 0.7, y: e.pos.y + 1.35, z: e.pos.z - Math.cos(e.yaw) * 0.7 };
    const tx = tgt.pos.x, ty = tgt.pos.y + 1.2 - 0.4 * tgt.crouchAmt, tz = tgt.pos.z;
    const dist = Math.hypot(tx - from.x, ty - from.y, tz - from.z);
    let p = diff.acc * (0.8 - dist * 0.03);
    if (tgt.crouchAmt > 0.5) p *= 0.8;
    if (tgt.aiming) p *= 0.9;
    p = Math.max(0.08, Math.min(0.85, p));
    const hit = Math.random() < p;
    const end = hit ? [tx, ty, tz, 0]
      : [tx + (Math.random() - 0.5) * 2.4, ty + (Math.random() - 0.5) * 1.2, tz + (Math.random() - 0.5) * 2.4, 0];
    playShotFx(def.id, from, [end], false);
    evSend({ a: 'shot', w: def.id, f: [r2(from.x), r2(from.y), r2(from.z)], e: [end.map(r2)], p: '' });
    if (hit) {
      const dmg = def.edmg * diff.dmg;
      if (tgt === player) damagePlayer(dmg);
      else net.game('to', { a: 'hurt', d: dmg }, tgt.pid);
    }
  }
};

function damagePlayer(amount) {
  if (player.dead || !mission || mission.over || player.invuln > 0) return;
  player.health -= amount;
  ui.setHealth(player.health);
  ui.damageFlash();
  audio.hurt();
  if (player.health <= 0) {
    player.dead = true;
    player.health = 0;
    if (!mp) mission.fail('Agent hors combat. Les secours vous évacuent.');
    else { player.thirdPerson = true; ui.notify('Vous êtes à terre ! Un coéquipier peut vous réanimer.', 'bad', 5000); }
  }
}
function reviveLocal() {
  if (!player || !player.dead) return;
  player.dead = false; player.health = 50; player.thirdPerson = false;
  ui.setHealth(50);
  ui.notify('Vous avez été réanimé.', 'ok', 3000);
}

// Résout une salve (hôte / solo) : dégâts, civils, effets, diffusion aux invités. Renvoie { hit }
function resolveShot(def, ox, oy, oz, dirs, muzzle, silent) {
  const T = TAC();
  const dmgMap = new Map(), pvpDmg = new Map();
  let civ = null, head = false;
  const ends = [];
  for (const [dx, dy, dz] of dirs) {
    let tBest = worldRay(world, ox, oy, oz, dx, dy, dz, def.range);
    let target = null;
    for (const e of enemies) {
      if (!e.active) continue;
      const t = rayCyl(ox, oy, oz, dx, dy, dz, e.pos.x, e.pos.y, e.pos.z, 0.35, 1.8, tBest);
      if (t < tBest) { tBest = t; target = { e, head: oy + dy * t - e.pos.y > 1.45 }; }
    }
    for (const h of hostages) {
      if (h.state === 'safe') continue;
      const t = rayCyl(ox, oy, oz, dx, dy, dz, h.pos.x, h.pos.y, h.pos.z, 0.35, 1.7, tBest);
      if (t < tBest) { tBest = t; target = { h }; }
    }
    if (mission.def.pvp) {
      const by = mp.shooter || net.pid, mine = mp.info.members.find(m => m.pid === by)?.team;
      for (const q of playersList()) {
        if (q.dead || teamOf(q) === mine) continue;
        const t = rayCyl(ox, oy, oz, dx, dy, dz, q.pos.x, q.pos.y, q.pos.z, 0.35, 1.8, tBest);
        if (t < tBest) { tBest = t; target = { q }; }
      }
    }
    ends.push([r2(ox + dx * tBest), r2(oy + dy * tBest), r2(oz + dz * tBest), !target && tBest < def.range ? 1 : 0]);
    if (target && target.e) {
      let dmg = def.dmg * (1 - 0.5 * tBest / def.range) * T.dmg;
      if (target.head) { dmg *= 2; head = true; }                              // tir à la tête : x2
      if (target.e.state !== 'combat') dmg *= T.sneak;                         // suspect surpris (tactique discrète)
      dmgMap.set(target.e, (dmgMap.get(target.e) || 0) + dmg);
    } else if (target && target.q) {
      const d = def.dmg * 0.7 * (1 - 0.5 * tBest / def.range);
      pvpDmg.set(target.q, (pvpDmg.get(target.q) || 0) + d);
    } else if (target) civ = target.h;
  }
  const quiet = T.noise < 1 || !!def.suppressed;
  playShotFx(def.id, muzzle, ends, silent, quiet);
  evSend({ a: 'shot', w: def.id, f: [r2(muzzle.x), r2(muzzle.y), r2(muzzle.z)], e: ends, p: silent ? net.pid : (mp && mp.shooter) || '', q: quiet ? 1 : 0 });
  let hit = false;
  for (const [e, dmg] of dmgMap) { hit = true; e.hurt(dmg, ctx); }
  for (const [q, dmg] of pvpDmg) {
    hit = true;
    if (q === player) damagePlayer(Math.min(60, dmg));
    else net.game('to', { a: 'hurt', d: Math.min(60, dmg) }, q.pid);
  }
  if (civ) {
    mission.civHits++;
    notifyAll('Tir sur un civil ! −300 points', 'bad', 3000);
    civ.say(ctx, 'startle');
  }
  return { hit, head };
}

function playerShoot() {
  const def = loadout.cur.def;
  const lo = leanOffset();
  const ox = player.pos.x + lo.x, oy = player.pos.y + player.eyeHeight, oz = player.pos.z + lo.z;
  const aimPitch = player.pitch + player.recoil;
  const cp0 = Math.cos(aimPitch);
  const fx = -Math.sin(player.yaw) * cp0, fy = Math.sin(aimPitch), fz = -Math.cos(player.yaw) * cp0;
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  const muzzle = { x: ox + fx * 0.7 + rx * 0.16, y: oy - 0.16 + fy * 0.7, z: oz + fz * 0.7 + rz * 0.16 };
  const base = player.aiming ? def.spreadAim : def.spread;
  const spread = base * (1 + Math.min(player.speed, 5) * 0.12 + player.heat * 1.2) * (player.crouchAmt > 0.5 ? 0.8 : 1);
  const dirs = [];
  for (let n = 0; n < def.pellets; n++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    const yaw = player.yaw + Math.cos(a) * r, pitch = aimPitch + Math.sin(a) * r;
    const cp = Math.cos(pitch);
    dirs.push([-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp]);
  }
  if (mp && !mp.host) {
    // invité : l'hôte résout le tir (dégâts, civils) et le diffuse à tous
    net.game('req', { a: 'shot', w: def.id, s: def.suppressed ? 1 : 0, o: [r2(ox), r2(oy), r2(oz)], d: dirs.map(v => v.map(n => Math.round(n * 1000) / 1000)) });
  } else {
    const res = resolveShot(def, ox, oy, oz, dirs, muzzle, true);
    if (res.hit) { ui.hitmark(res.head); audio.hit(); }
    ctx.alert(player.pos, def.noise * TAC().noise);
  }
  audio.shot(def.id, 0.9 * (TAC().noise < 1 || def.suppressed ? 0.35 : 1), 0);
  player.char.flash('shoot', 0.12);
  // recul temporaire : la visée revient seule (ne dérive plus vers le haut)
  player.recoil = Math.min(0.3, player.recoil + def.recoil * (player.aiming ? 0.6 : 1) * (1 + player.heat * 0.6));
  player.heat = Math.min(1, player.heat + (def.bloom || 0.1));
  kick = 1; flashT = 0.05;
}

function selectWeapon(i) {
  if (loadout.select(i)) { equip(); audio.click(); }
}

const near2 = (a, x, z, y, reach) => Math.hypot(x - a.x, z - a.z) <= reach && Math.abs(y - a.y) < 3;

function toggleDoor(d, who) {
  if (d.open) {
    const blocked = [...playersList(), ...hostages, ...enemies].some(e => Math.hypot(e.pos.x - d.cx, e.pos.z - d.cz) < 0.9 && Math.abs(e.pos.y - d.y) < 1.5);
    if (blocked) return false;
  }
  d.toggle();
  const s = spatial({ x: d.cx, y: d.y, z: d.cz });
  audio.door(s.gain, s.pan);
  ctx.alert({ x: d.cx, y: d.y, z: d.cz }, 9);
  if (d.open) for (const h of hostages) if (Math.hypot(h.pos.x - d.cx, h.pos.z - d.cz) < 6) h.startle(ctx);
  return true;
}

function doInteract() {
  if (player.trav?.kind === 'cable') { leaveCable(); return; }
  if (!current || player.trav) return;
  player.char.flash('interact', 0.5);
  const guest = mp && !mp.host;
  if (current.type === 'door') {
    if (guest) net.game('req', { a: 'door', i: world.doors.indexOf(current.obj) });
    else if (!toggleDoor(current.obj, player)) ui.notify('Passage bloqué.', 'bad', 1500);
  } else if (current.type === 'supply') {
    loadout.refill();
    flashes = FLASH_MAX;
    player.health = Math.min(100, player.health + 50);
    ui.setHealth(player.health);
    ui.setWeapon(loadout);
    ui.notify('Munitions et soins récupérés.', 'ok', 2500);
    audio.reload();
  } else if (current.type === 'enemy') {
    if (guest) net.game('req', { a: 'cuff', i: enemies.indexOf(current.obj) });
    else if (current.obj.interact()) {
      mission.arrested++;
      ui.notify('Suspect menotté', 'ok', 2000);
      audio.cuff();
      onCuffed(current.obj);
    }
  } else if (current.type === 'prop') {
    if (guest) net.game('req', { a: 'prop', i: world.props.indexOf(current.obj) });
    else usProp(current.obj, player);
  } else if (current.type === 'trav') {
    const { t, from, to } = current.obj;
    player.startTraverse(t, from, to);
    if (t.kind === 'zip') { audio.kick(0.25, 0); ctx.alert(player.pos, 8 * TAC().step); }
  } else if (current.type === 'revive') {
    if (guest) net.game('req', { a: 'revive', pid: current.obj.pid });
    else net.game('to', { a: 'revive' }, current.obj.pid);
    ui.notify(`${current.obj.name} est réanimé.`, 'ok', 2000);
  } else if (guest) {
    net.game('req', { a: 'hostage', i: hostages.indexOf(current.obj) });
  } else {
    const msg = mission.def.heist ? takeHostage(current.obj) : current.obj.interact(ctx);
    if (msg) ui.notify(msg, 'ok', 2000);
  }
}

function kickDoor(d) {
  if (!d.kick()) return false;
  const T = TAC();
  const s = spatial({ x: d.cx, y: d.y, z: d.cz });
  audio.kick(s.gain, s.pan);
  ctx.alert({ x: d.cx, y: d.y, z: d.cz }, T.kickNoise);
  for (const e of enemies) if (e.active && Math.abs(e.pos.y - d.y) < 1.5 && Math.hypot(e.pos.x - d.cx, e.pos.z - d.cz) < 6) e.stunT = T.kickStun;
  for (const h of hostages) if (Math.hypot(h.pos.x - d.cx, h.pos.z - d.cz) < 7) h.startle(ctx);
  return true;
}
// --- grenade éblouissante ---
function flashFx(o, v, host) {
  gadgets.throwFlash(world, o, v, host ? (at, sees) => {
    for (const e of enemies) {
      if (!e.active || Math.hypot(e.pos.x - at.x, e.pos.z - at.z) > 7 || Math.abs(e.pos.y + 1 - at.y) > 2.5) continue;
      if (sees(world, at, { x: e.pos.x, y: e.pos.y + 1.4, z: e.pos.z })) { e.stunT = 4.5; e.shoutCd = 0; }
    }
    ctx.alert(at, 18);
  } : null);
}
function doFlash() {
  if (player.trav) return;
  if (flashes <= 0) { ui.notify('Plus de grenades (recharge au caisson de matériel).', '', 2500); return; }
  flashes--;
  const cp = Math.cos(player.pitch), dx = -Math.sin(player.yaw) * cp, dz = -Math.cos(player.yaw) * cp, dy = Math.sin(player.pitch);
  const o = [player.pos.x + dx * 0.3, player.pos.y + player.eyeHeight - 0.1, player.pos.z + dz * 0.3].map(r2);
  const v = [dx * 8, dy * 8 + 2.5, dz * 8].map(r2);
  ui.notify(`Grenade éblouissante lancée (${flashes} restante${flashes > 1 ? 's' : ''}).`, 'ok', 2000);
  if (mp && !mp.host) { net.game('req', { a: 'flash', o, v }); return; }
  flashFx(o, v, true);
  evSend({ a: 'flash', o, v });
}

function doKick() {
  if (player.trav || player.dead) return;
  player.char.flash('kick', 0.5);
  const f = player.forward();
  let best = null, bd = 1e9;
  for (const d of world.doors) {
    if (d.broken || Math.abs(d.y - player.pos.y) > 1.5) continue;
    const dx = d.cx - player.pos.x, dz = d.cz - player.pos.z, dist = Math.hypot(dx, dz);
    if (dist > 1.9 || (dist > 0.9 && (dx * f.x + dz * f.z) / dist < 0.4)) continue;
    if (dist < bd) { bd = dist; best = d; }
  }
  if (!best) { audio.click(); return; }
  if (mp && !mp.host) net.game('req', { a: 'kick', i: world.doors.indexOf(best) });
  else kickDoor(best);
}

const commsAll = text => notifyAll(`${COMMANDER} : ${text}`, '', 5500, 'radio');
function onCuffed(e) {
  if (e.def.leader && !mission.leaderArrested) {
    mission.leaderArrested = true;
    notifyAll('Le chef de bande est arrêté !', 'ok', 4000, 'success');
    ui.setObjectives(mission.objectives());
  }
}
// Renforts : arrivent par l'entrée quand le chef tombe (hôte / solo)
function spawnReinforcements(from) {
  if (mission.reinforced) return;
  mission.reinforced = true;
  for (const rd of reinforceList(mission.def, selDiff)) {
    const en = new Enemy(world, rd, DIFF());
    en.state = 'investigate'; en.invTarget = { x: from.pos.x, z: from.pos.z, lvl: from.level }; en.waitT = 0;
    enemies.push(en);
    mission.enemyTotal++;
  }
  ui.setObjectives(mission.objectives());
}
// Messages radio du commandant au fil de la mission (hôte / solo)
function commsTick() {
  const m = mission;
  if (!comm.half && m.rescued >= Math.ceil(m.total / 2) && m.rescued < m.total) { comm.half = true; commsAll(`Bon travail ! Plus que ${m.total - m.rescued} civil${m.total - m.rescued > 1 ? 's' : ''} à sortir.`); }
  if (!comm.two && m.remaining <= 120 && m.remaining > 0) { comm.two = true; commsAll('Il vous reste deux minutes. Accélérez !'); }
}

function hideProp(p) { p.used = true; p.group.visible = false; }
function setPower(off, silent) {
  power.off = off; power.t = off ? 50 : 0;
  if (!silent) evSend({ a: 'power', off: off ? 1 : 0 });
}
// Objet interactif utilisé par `who` (le joueur local ou un RemotePlayer) : hôte / solo uniquement
// --- braquage (hôte / solo) ---
function raiseAlarm(why) {
  if (mission.trigger()) notifyAll(why + ' La police arrive.', 'bad', 4500, 'radio');
}
function takeHostage(h) {
  if (h.state !== 'scared') return '';
  h.state = 'hold';
  h.captive = true;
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
function heistProp(p, tell, who) {
  const m = mission;
  if (m.def.pvp) {
    if (teamOf(who) !== 'crim') { tell('Seuls les criminels prennent l’argent.'); return; }
    hideProp(p);
    m.loot += p.kind === 'cash' ? 30000 : 15000;
    notifyAll('Butin : ' + m.loot.toLocaleString('fr-CA') + ' $', 'bad', 2500, 'radio');
    return;
  }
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

function usProp(p, who) {
  if (p.used) return false;
  if (['cash', 'till', 'cams', 'phone', 'mega'].includes(p.kind)) {
    heistProp(p, text => (who === player ? ui.notify(text, '', 2500) : net.game('to', { a: 'notify', text }, who.pid)), who);
    return true;
  }
  hideProp(p);
  const mine = who === player;
  const name = mine ? profile.name : who.name;
  const tell = text => (mine ? ui.notify(text, 'ok', 2500) : net.game('to', { a: 'notify', text }, who.pid));
  if (p.kind === 'intel') { mission.intel++; notifyAll(`${name} a récupéré des documents (${mission.intel}/${mission.intelTotal})`, 'ok', 3000, 'radio'); }
  else if (p.kind === 'medkit') { if (mine) healLocal(40); else net.game('to', { a: 'heal', v: 40 }, who.pid); tell('Trousse de soins : +40 PV'); }
  else if (p.kind === 'ammo') { if (mine) { loadout.refill(); ui.setWeapon(loadout); } else net.game('to', { a: 'ammo' }, who.pid); tell('Munitions rechargées'); audio.reload(); }
  else if (p.kind === 'breaker') { setPower(true); notifyAll('Courant coupé : les suspects voient moins bien (50 s).', 'ok', 4000); }
  else if (p.kind === 'lure') {
    const pos = { x: p.x, y: p.y, z: p.z };
    ctx.alert(pos, 20);
    const s = spatial(pos); audio.voice(160, s.gain, s.pan); audio.radio();
    notifyAll('Une radio hurle : les suspects vont voir.', '', 3500);
  }
  mission && ui.setObjectives(mission.objectives());
  return true;
}
function healLocal(v) { if (player.dead) return; player.health = Math.min(100, player.health + v); ui.setHealth(player.health); }

const RADIO = ['Alpha, secteur dégagé.', 'Je progresse, RAS.', 'Civil localisé, je sécurise.', 'Contact, je suis engagé !', 'Zone sûre en vue.'];
function doRadio() {
  audio.radio();
  player.char.flash('radio', 1.3);
  const text = RADIO[Math.floor(Math.random() * RADIO.length)];
  ui.radioIndicator(profile.name);
  ui.subtitle('RADIO · ' + profile.name, text, 2500);
  if (mp) net.game('radio', { t: text });
}

controls.onPress = a => {
  if (state !== 'playing') return;
  if (player.dead && a !== 'pause' && a !== 'view') return;
  if (a === 'drone') { if (!player.trav) gadgets.toggleDrone(player); return; }
  if (gadgets.drone.active && a !== 'pause') return;
  if (a === 'flash') { doFlash(); return; }
  if (a === 'interact') doInteract();
  else if (a === 'radio') doRadio();
  else if (a === 'shout') doShout();
  else if (a === 'light') { torch.visible = !torch.visible; audio.click(); }
  else if (a === 'view') player.thirdPerson = !player.thirdPerson;
  else if (a === 'jump') player.jumpReq = true;
  else if (a === 'pause') pause();
  else if (a === 'reload') { if (loadout.startReload()) { audio.reload(); ui.setWeapon(loadout); } }
  else if (a === 'nextweapon') { if (loadout.next(1)) { equip(); audio.click(); } }
  else if (a === 'prevweapon') { if (loadout.next(-1)) { equip(); audio.click(); } }
  else if (a === 'w1') selectWeapon(0);
  else if (a === 'w2') selectWeapon(1);
  else if (a === 'w3') selectWeapon(2);
  else if (a === 'w4') selectWeapon(3);
  else if (a === 'w5') selectWeapon(4);
  else if (a === 'kick') doKick();
};
controls.onLockChange = locked => {
  if (state === 'playing') {
    ui.lockHint(!locked && !isTouch());
    if (!locked && !isTouch() && !chatOpen) pause();
  }
};

function gameEvent(ev) {
  if (ev === 'police') policeWave();
  else if (ev === 'alarm') raiseAlarm('Les caméras vous ont repérés !');
  else randomEvent(ev);
}
function randomEvent(type) {
  const waiting = hostages.filter(h => h.state === 'scared');
  if (type === 'flicker') { flicker = 1.4; notifyAll('Coupure de courant momentanée…', '', 2500); evSend({ a: 'flick' }); }
  else if (type === 'cry' && waiting.length) {
    const h = waiting[Math.floor(Math.random() * waiting.length)];
    h.say(ctx, 'scared');
    notifyAll(`Un civil appelle à l'aide ${h.level ? "à l'étage" : 'au rez-de-chaussée'}.`, '', 4000);
  } else {
    const left = mission.total - mission.rescued;
    notifyAll(`CENTRALE : il reste ${left} civil${left > 1 ? 's' : ''} à secourir.`, '', 4000, 'radio');
  }
}

// --- boucle -----------------------------------------------------------------------
function leanOffset() {
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  let d = leanK * 0.55;
  if (d) {
    const x = player.pos.x, y = player.pos.y + player.eyeHeight, z = player.pos.z;
    d *= Math.max(0, world.firstHit(x, y, z, x + rx * d * 1.3, y, z + rz * d * 1.3) - 0.1);
  }
  return { x: rx * d, z: rz * d };
}
function updateCamera(dt) {
  const want = player.dead ? 0 : (controls.isDown('leanr') ? 1 : 0) - (controls.isDown('leanl') ? 1 : 0);
  leanK += (want - leanK) * Math.min(1, dt * 10);
  if (Math.abs(leanK) < 0.01 && !want) leanK = 0;
  heliTick(dt);
  const eye = player.eyeHeight;
  if (!player.thirdPerson) {
    const bob = Math.sin(player.bobPhase) * 0.02 * Math.min(player.speed / 4.6, 1);
    camera.rotation.order = 'YXZ';
    camera.position.set(player.pos.x, player.pos.y + eye + bob, player.pos.z);
    camera.rotation.set(Math.min(1.5, player.pitch + (player.recoil || 0)), player.yaw, 0);
    const l = leanOffset();
    camera.position.x += l.x; camera.position.z += l.z;
    camera.rotation.z = -leanK * 0.16;
  } else {
    const hx = player.pos.x, hy = player.pos.y + eye, hz = player.pos.z;
    const cp = Math.cos(player.pitch);
    const dx = -Math.sin(player.yaw) * cp, dy = Math.sin(player.pitch), dz = -Math.cos(player.yaw) * cp;
    const dist = 2.6;
    const tx = hx - dx * dist, ty = hy - dy * dist + 0.35, tz = hz - dz * dist;
    const t = Math.max(0.12, world.firstHit(hx, hy, hz, tx, ty, tz) - 0.06);
    camera.rotation.order = 'XYZ';
    camera.position.set(hx + (tx - hx) * t, hy + (ty - hy) * t, hz + (tz - hz) * t);
    camera.lookAt(hx, hy, hz);
  }
  const fov = settings.fov * (1 - (loadout.cur.def.zoom ?? 0.25) * aimK);
  if (Math.abs(fov - lastFov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); lastFov = fov; }
}

function updateEntities(dt) {
  world.update(dt);
  if (authority()) {
    for (const h of hostages) h.update(dt, ctx);
    for (const e of enemies) e.update(dt, ctx);
  } else {
    for (const h of hostages) h.update(dt);
    for (const e of enemies) e.update(dt);
  }
  if (mp) for (const r of mp.remotes.values()) r.update(dt);
  effects.update(dt);
}

// --- multijoueur : synchronisation ---------------------------------------------------
function buildSnap() {
  return {
    e: enemies.map(e => [r2(e.pos.x), r2(e.pos.y), r2(e.pos.z), r2(e.yaw), enemyCode(e.state), e.state === 'combat' && e.canSee ? 1 : 0]),
    h: hostages.map(h => [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z), r2(h.yaw), hostageCode(h.state)]),
    o: world.doors.map(d => (d.broken ? 2 : d.open ? 1 : 0)).join(''),
    m: mission.snapshot(),
    pr: world.props.map(p => (p.used ? 1 : 0)).join(''),
    pw: power.off ? 1 : 0
  };
}
function applySnap(sn) {
  mp.lastSnap = performance.now();
  if (!Array.isArray(sn.e) || !Array.isArray(sn.h) || typeof sn.o !== 'string' || !sn.m) return;
  while (enemies.length < sn.e.length) {
    const rd = reinforceList(mission.def, selDiff)[enemies.length - (mp.baseEnemies || 0)];
    if (!rd) break;
    enemies.push(new EnemyPuppet(world, rd));
  }
  sn.e.forEach((a, i) => { const p = enemies[i]; if (p) { p.push(a[0], a[1], a[2], a[3]); p.setState(a[4], a[5]); } });
  sn.h.forEach((a, i) => { const p = hostages[i]; if (p) { p.push(a[0], a[1], a[2], a[3]); p.setState(a[4]); } });
  world.doors.forEach((d, i) => {
    const c = sn.o[i];
    if (c === undefined) return;
    if (c === '2') { if (!d.broken) d.kick(); else return; }
    else if ((c === '1') === d.open || d.broken) return;
    else d.toggle();
    const s = spatial({ x: d.cx, y: d.y, z: d.cz });
    audio.door(s.gain, s.pan);
  });
  if (typeof sn.pr === 'string') world.props.forEach((p, i) => { if (sn.pr[i] === '1' && !p.used) hideProp(p); });
  power.off = !!sn.pw;
  const prev = mission.rescued;
  mission.applySnapshot(sn.m);
  if (mission.rescued !== prev) ui.setRescued(mission.rescued, mission.total);
}
function sendState() {
  net.game('state', {
    x: r2(player.pos.x), y: r2(player.pos.y), z: r2(player.pos.z), a: r2(player.yaw), p: r2(player.pitch), c: r2(player.crouchAmt),
    v: Math.round(player.speed * 10) / 10, w: loadout.cur.def.id, h: Math.round(player.health), d: player.dead ? 1 : 0, q: player.aiming ? 1 : 0
  });
}
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
function handleState(from, d) {
  const r = mp.remotes.get(from);
  if (!r || !d) return;
  const x = num(d.x), y = num(d.y), z = num(d.z);
  if (Math.abs(x) > 500 || Math.abs(z) > 500 || y < -5 || y > 20) return;
  r.apply({ x, y, z, a: num(d.a), p: Math.max(-1.5, Math.min(1.5, num(d.p))), c: num(d.c), v: num(d.v), w: WEAPONS[d.w] ? d.w : null, h: num(d.h, 100), d: d.d, q: d.q });
}
// Hôte : demandes des invités (portes, otages, menottes, réanimation, tirs)
function handleReq(from, d) {
  const r = mp.remotes.get(from);
  if (!r || !r.fresh || !d || !mission || mission.over) return;
  if (d.a === 'flash') {
    const ok = Array.isArray(d.o) && Array.isArray(d.v) && d.o.length === 3 && d.v.length === 3 && !r.dead && performance.now() - (r.flashT || 0) > 800;
    if (!ok) return;
    const o = d.o.map(n => num(n)), v = d.v.map(n => Math.max(-12, Math.min(12, num(n))));
    if (Math.hypot(o[0] - r.pos.x, o[2] - r.pos.z) > 2) return;
    r.flashT = performance.now();
    flashFx(o, v, true);
    evSend({ a: 'flash', o, v });
    return;
  }
  if (d.a === 'shout') { if (!r.dead && performance.now() - (r.shoutT || 0) > 1400) { r.shoutT = performance.now(); resolveShout(r); } return; }
  const rp = r.pos;
  switch (d.a) {
    case 'prop': {
      const pr = world.props[d.i | 0];
      if (pr && !pr.used && !r.dead && near2(rp, pr.x, pr.z, pr.y, 3.2)) usProp(pr, r);
      break;
    }
    case 'kick': {
      const dr = world.doors[d.i | 0];
      if (dr && !r.dead && near2(rp, dr.cx, dr.cz, dr.y, 3.2)) kickDoor(dr);
      break;
    }
    case 'door': {
      const dr = world.doors[d.i | 0];
      if (dr && near2(rp, dr.cx, dr.cz, dr.y, 3.4) && !r.dead) toggleDoor(dr, r);
      break;
    }
    case 'hostage': {
      const h = hostages[d.i | 0];
      if (!h || h.state === 'safe' || r.dead || !near2(rp, h.pos.x, h.pos.z, h.pos.y, 3.4)) break;
      const msg = mission.def.heist ? takeHostage(h) : h.interact(ctx, r);
      if (msg) net.game('to', { a: 'notify', text: msg }, from);
      break;
    }
    case 'cuff': {
      const e = enemies[d.i | 0];
      if (!e || r.dead || !near2(rp, e.pos.x, e.pos.z, e.pos.y, 3.4)) break;
      if (e.interact()) {
        mission.arrested++;
        onCuffed(e);
        net.game('to', { a: 'notify', text: 'Suspect menotté' }, from);
        const s = spatial(e.pos); audio.cuff(s.gain, s.pan);
      }
      break;
    }
    case 'revive': {
      if (r.dead) break;
      if (d.pid === net.pid) { if (player.dead && near2(rp, player.pos.x, player.pos.z, player.pos.y, 3.4)) reviveLocal(); break; }
      const t = mp.remotes.get(d.pid);
      if (t && t.dead && near2(rp, t.pos.x, t.pos.z, t.pos.y, 3.4)) net.game('to', { a: 'revive' }, t.pid);
      break;
    }
    case 'shot': {
      const def0 = WEAPONS[d.w];
      const def = def0 && d.s && ATT_OPTIONS[d.w].muzzle.includes('suppressor') ? applyAtt(def0, { muzzle: 'suppressor' }) : def0;
      if (!def || r.dead || !Array.isArray(d.o) || d.o.length !== 3 || !Array.isArray(d.d)) break;
      const now = performance.now();
      if (now - (mp.lastShot.get(from) || 0) < def.interval * 600) break;   // cadence maximale respectée
      const [ox, oy, oz] = d.o.map(v => num(v));
      if (Math.hypot(ox - rp.x, oz - rp.z) > 2.5 || Math.abs(oy - (rp.y + 1.5)) > 1.5) break;
      const dirs = [];
      for (const v of d.d.slice(0, def.pellets)) {
        if (!Array.isArray(v) || v.length !== 3) continue;
        const dx = num(v[0]), dy = num(v[1]), dz = num(v[2]);
        const len = Math.hypot(dx, dy, dz);
        if (len < 0.5 || len > 1.5) continue;
        dirs.push([dx / len, dy / len, dz / len]);
      }
      if (!dirs.length) break;
      mp.lastShot.set(from, now);
      const muzzle = { x: ox + dirs[0][0] * 0.7, y: oy - 0.16 + dirs[0][1] * 0.7, z: oz + dirs[0][2] * 0.7 };
      mp.shooter = from;
      const res = resolveShot(def, ox, oy, oz, dirs, muzzle, false);
      mp.shooter = '';
      ctx.alert(rp, def.noise * TAC().noise);
      if (res.hit) net.game('to', { a: 'hit', h: res.head ? 1 : 0 }, from);
      break;
    }
    default: break;
  }
}
function handleTo(d) {
  if (!d || !mp || state === 'results') return;
  if (d.a === 'hurt') damagePlayer(Math.min(60, Math.max(0, num(d.d))));
  else if (d.a === 'revive') reviveLocal();
  else if (d.a === 'heal') healLocal(Math.min(60, num(d.v)));
  else if (d.a === 'ammo') { loadout.refill(); ui.setWeapon(loadout); audio.reload(); }
  else if (d.a === 'hit') { ui.hitmark(!!d.h); audio.hit(); }
  else if (d.a === 'notify') ui.notify(String(d.text || '').slice(0, 80), 'ok', 2000);
}
function handleEv(d) {
  if (!d || !mp || mp.host) return;
  switch (d.a) {
    case 'say': showSay(String(d.n).slice(0, 16), String(d.t).slice(0, 120), { x: num(d.x), y: num(d.y), z: num(d.z) }, d.k); break;
    case 'notify': ui.notify(String(d.text).slice(0, 100), d.type || '', num(d.ms, 3000)); if (d.snd === 'success') audio.success(); else if (d.snd === 'radio') audio.radio(); break;
    case 'shot':
      if (WEAPONS[d.w] && Array.isArray(d.f) && Array.isArray(d.e)) {
        playShotFx(d.w, { x: num(d.f[0]), y: num(d.f[1]), z: num(d.f[2]) }, d.e.slice(0, 12).map(e => [num(e[0]), num(e[1]), num(e[2]), e[3]]), d.p === net.pid, !!d.q);
      }
      break;
    case 'flick': flicker = 1.4; break;
    case 'flash': if (Array.isArray(d.o) && Array.isArray(d.v)) flashFx(d.o.map(n => num(n)), d.v.map(n => num(n)), false); break;
    case 'power': power.off = !!d.off; ui.notify(d.off ? 'Le courant est coupé.' : 'Le courant est rétabli.', '', 2500); break;
    case 'end': if (d.r && mission) { mission.over = true; endMission(d.r); } break;
    default: break;
  }
}
function handleGame(m) {
  if (!mp) return;
  switch (m.k) {
    case 'state': handleState(m.from, m.d); break;
    case 'snap': if (!mp.host && state !== 'results') applySnap(m.d || {}); break;
    case 'ev': handleEv(m.d); break;
    case 'req': if (mp.host) handleReq(m.from, m.d); break;
    case 'to': handleTo(m.d); break;
    case 'radio': {
      const who = mp.info.members.find(x => x.pid === m.from);
      if (!who || !m.d) break;
      audio.radio(); ui.radioIndicator(who.name);
      ui.subtitle('RADIO · ' + who.name, String(m.d.t || '').slice(0, 80), 2500);
      break;
    }
    default: break;
  }
}
// Appelé à chaque image pendant une partie multijoueur
function mpTick(dt) {
  mp.stateT += dt; mp.snapT += dt; mp.uiT += dt;
  if (mp.stateT >= 1 / 15) { mp.stateT = 0; sendState(); }
  if (mp.host) {
    if (mp.snapT >= 0.1) { mp.snapT = 0; net.game('snap', buildSnap()); }
    for (const r of mp.remotes.values()) {   // bruit des pas des coéquipiers
      if (!r.fresh || r.dead) continue;
      const acc = (mp.stepAcc.get(r.pid) || 0) + r.speed * dt;
      if (r.speed > 3.5 && acc > 1.7) { ctx.alert(r.pos, 7 * TAC().step); mp.stepAcc.set(r.pid, 0); } else mp.stepAcc.set(r.pid, acc);
    }
    const ev = mission.update(dt, playersList(), world, teamOf);
    if (ev) gameEvent(ev);
    if (!mission.def.heist && !mission.def.pvp) commsTick();
    if (!mission.def.pvp && !mission.over && playersList().every(p => p.dead)) mission.fail("Toute l'équipe est hors combat.");
  } else {
    mission.elapsed += dt;
    const lost = performance.now() - mp.lastSnap > 6000;
    if (lost !== mp.warned) {
      mp.warned = lost;
      const el = $('net-warn');
      el.textContent = 'Connexion avec le chef d\'équipe perdue…';
      el.classList.toggle('hidden', !lost);
    }
  }
}

let last = performance.now() / 1000, accT = 0, accF = 0;
function frame(tms) {
  requestAnimationFrame(frame);
  const now = tms / 1000;
  let dt = now - last;
  const cap = settings.fpsCap;
  if (cap && dt < 1 / cap - 0.002) return;
  last = now;
  dt = Math.min(dt, 0.05);

  if (state === 'playing' || (state === 'paused' && mp)) {
    const live = state === 'playing';
    const climbing = !!player.trav && player.trav.kind === 'climb';
    const canAct = live && !player.dead && !climbing && !gadgets.drone.active;
    player.invuln = Math.max(0, (player.invuln || 0) - dt);
    player.recoil = (player.recoil || 0) * Math.exp(-dt * 7);
    player.heat = Math.max(0, (player.heat || 0) - dt * 1.6);
    player.aiming = canAct && controls.isDown('aim') && !loadout.reloading;
    player.speedMul = player.aiming ? 0.6 : 1;
    aimK += ((player.aiming ? 1 : 0) - aimK) * Math.min(1, dt * 12);
    controls.aimScale = 1 - 0.4 * aimK;
    flashT = Math.max(0, flashT - dt);
    fireAnim = Math.max(0, fireAnim - dt);
    player.char.setPose(player.dead ? 'cower' : climbing ? 'handsup' : player.aiming || fireAnim > 0 ? 'aim' : 'ready');

    player.update(dt, canAct ? controls : gadgets.drone.active ? { ...NOCTRL } : NOCTRL);

    const res = loadout.update(dt, canAct && controls.isDown('fire'));
    if (res === 'fire') { playerShoot(); fireAnim = 0.6; ui.setWeapon(loadout); }
    else if (res === 'dry') audio.dry();
    else if (res === 'reloaded') ui.setWeapon(loadout);

    updateEntities(dt);
    if (mp) mpTick(dt);
    else {
      const ev = mission.update(dt, player, world);
      if (ev) gameEvent(ev);
      if (!mission.def.heist) commsTick();
    }
    if (mission.over) endMission();
    if (state === 'playing' || state === 'paused') {
      current = live && !player.dead && !player.trav ? findInteractable() : null;
      if (player.trav?.kind === 'cable') ui.setPrompt('Suspendu : avancer / reculer = monter / descendre · Interagir = entrer');
      else ui.setPrompt(current ? `[${controls.label(controls.bind.interact)}] ${current.text}` : '');
      updateCamera(dt);
      updateViewmodel(dt);
      if (gadgets.drone.active) for (const k in vms) vms[k].visible = false;
      uiAcc += dt; mmAcc += dt; hudAcc += dt;
      if (uiAcc > 0.25) { uiAcc = 0; ui.setTimer(mission.remaining); ui.setObjectives(mission.objectives()); if (mp) refreshTeam(); }
      if (mmAcc > 0.1) { mmAcc = 0; ui.drawMinimap(world, player, hostages, mission.hacked || gadgets.drone.marked.size ? enemies.map(e => !mission.hacked && !gadgets.drone.marked.has(e) ? e : ({ pos: e.pos, level: e.level, downed: e.downed, canSee: true, state: e.downed ? e.state : 'combat' })) : enemies, mp ? [...mp.remotes.values()].filter(m => !mission.def.pvp || teamOf(m) === teamOf(player)) : []); }
      if (hudAcc > 0.2) { hudAcc = 0; ui.setWeapon(loadout); }
    }
  } else if (state === 'results' && player) {
    player.update(dt, { consumeLook: () => ({ x: 0, y: 0 }), move: () => ({ x: 0, y: 0 }), isDown: () => false });
    updateEntities(dt);
    orbit += dt * 0.6;
    const px = player.pos.x, py = player.pos.y + 1.2, pz = player.pos.z;
    camera.rotation.order = 'XYZ';
    camera.position.set(px + Math.sin(orbit) * 3.4, py + 0.4, pz + Math.cos(orbit) * 3.4);
    camera.lookAt(px, py, pz);
    player.char.group.visible = true;
  } else if (world) {
    const f = world.footprint;
    const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2, rad = Math.max(f.x1 - f.x0, f.z1 - f.z0) * 1.1 + 12;
    orbit += dt * 0.12;
    camera.rotation.order = 'XYZ';
    camera.position.set(cx + Math.sin(orbit) * rad, 15, cz + Math.cos(orbit) * rad);
    camera.lookAt(cx, 2, cz);
    for (const k in vms) vms[k].visible = false;
    world.update(dt);
  }

  if (ui.current === 'inventory' && armory) { armory.pivot.rotation.y += dt * 0.7; armory.r.render(armory.sc, armory.cam); }
  if (state === 'playing' || state === 'paused') {
    if (authority() && power.off) { power.t -= dt; if (power.t <= 0) { setPower(false); notifyAll('Le courant est rétabli.', '', 2500); } }
    const k = power.off ? 0.12 : 1;
    for (const l of world.lights) { if (l.base === undefined) l.base = l.light.intensity; l.light.intensity = l.base * k; }
  }
  if (flicker > 0) {
    flicker -= dt;
    const base = baseHemi() * (power.off ? 0.45 : 1);
    hemi.intensity = flicker > 0 ? base * (Math.random() < 0.5 ? 0.3 : 1) : base;
  } else if (power.off || hemi.intensity !== baseHemi()) hemi.intensity = baseHemi() * (power.off ? 0.45 : 1);
  gadgets.tick(dt, { playing: state === 'playing', world, player, enemies, controls });
  if (gadgets.drone.active) player.char.group.visible = true;
  immersion.tick(dt, { playing: state === 'playing', world, player, mission, loadout });
  renderer.render(scene, camera);

  accT += dt; accF++;
  if (accT > 2) {
    const fps = accF / accT;
    if (settings.adaptive && state === 'playing') {
      const target = cap || 60;
      if (fps < target * 0.8 && resScale > 0.7) { resScale = Math.max(0.7, resScale - 0.1); applyRes(); }
      else if (fps > target * 0.95 && resScale < 1) { resScale = Math.min(1, resScale + 0.1); applyRes(); }
    }
    accT = 0; accF = 0;
  }
}

// --- actions de menu ----------------------------------------------------------------
function applySettingsToUI() {
  $('set-quality').value = settings.quality;
  $('set-fps').value = String(settings.fpsCap);
  $('set-adaptive').checked = settings.adaptive;
  $('set-brightness').value = settings.brightness;
  $('set-fov').value = settings.fov;
  $('set-volume').value = settings.volume;
  $('set-sens').value = settings.sens;
  $('set-senst').value = settings.sensTouch;
  $('set-touch').value = settings.touch;
}
function bindSettings() {
  const on = (id, fn) => $(id).addEventListener('input', e => { fn(e.target); saveSettings(settings); });
  on('set-quality', t => { settings.quality = t.value; resScale = 1; applyQuality(); });
  on('set-fps', t => { settings.fpsCap = parseInt(t.value, 10); });
  on('set-adaptive', t => { settings.adaptive = t.checked; if (!t.checked) { resScale = 1; applyRes(); } });
  on('set-brightness', t => { settings.brightness = parseFloat(t.value); hemi.intensity = baseHemi(); });
  on('set-fov', t => { settings.fov = parseInt(t.value, 10); lastFov = 0; });
  on('set-volume', t => { settings.volume = parseFloat(t.value); audio.setVolume(settings.volume); });
  on('set-sens', t => { settings.sens = parseFloat(t.value); controls.sens = settings.sens; });
  on('set-senst', t => { settings.sensTouch = parseFloat(t.value); controls.sensTouch = settings.sensTouch; });
  on('set-touch', t => { settings.touch = t.value; });
}

function handleAction(a, d) {
  if (a.startsWith('mp-') && a !== 'mp-back' && a !== 'mp-copy' && net.status !== 'online') { ui.mpError('Pas encore connecté au serveur… patientez quelques secondes.'); return; }
  switch (a) {
    case 'start':
      profile.name = ($('in-name').value || '').trim().slice(0, 16) || 'Opérateur';
      saveProfile(profile);
      state = 'menu';
      audio.musicMenu(true);
      ui.renderProfile(profile);
      ui.show('main');
      if (pendingJoin) startMP();
      break;
    case 'goto':
      if (d.target === 'settings') {
        settingsBack = state === 'paused' ? 'pause' : 'main';
        applySettingsToUI(); ui.renderBindings(controls);
      }
      if (d.target === 'missions') ui.renderMissions(MISSIONS, selMission, selDiff, selTactic);
      if (d.target === 'main') ui.renderProfile(profile);
      if (d.target === 'mp') { startMP(); break; }
      if (d.target === 'create') fillCreate();
      if (d.target === 'custom') ui.renderCustom(profile.look, PALETTES);
      if (d.target === 'inventory') openArmory();
      if (d.target === 'profile') ui.renderProfileScreen(profile, getToken());
      ui.show(d.target);
      break;
    case 'settings-back': controls.cancelCapture(); ui.show(settingsBack); break;
    case 'pick-mission': selMission = d.id; ui.renderMissions(MISSIONS, selMission, selDiff, selTactic); break;
    case 'pick-diff': selDiff = d.key; ui.renderMissions(MISSIONS, selMission, selDiff, selTactic); break;
    case 'pick-tactic': selTactic = d.key; ui.renderMissions(MISSIONS, selMission, selDiff, selTactic); break;
    case 'brief-next': briefNext(); break;
    case 'brief-skip': beginPlay(); break;
    case 'arm-pick': armSel = d.id; armoryRefresh(); break;
    case 'arm-att': {
      const cur = { ...attOf(armSel) };
      cur[d.slot] = d.slot === 'skin' ? parseInt(d.value, 10) : d.value;
      profile.loadout[armSel] = cleanAtt(armSel, cur);
      saveProfile(profile); armoryRefresh();
      break;
    }
    case 'mp-team': net.send({ t: 'team', team: d.team }); break;
    case 'mp-vote': net.send({ t: 'vote', tactic: d.tactic }); break;
    case 'launch': case 'replay': launch(); break;
    case 'resume': resume(); break;
    case 'quit': if (mp) net.send({ t: 'leave' }); toMenu(); break;
    case 'menu': toMenu(); break;
    case 'mp-back': backToLobby(); break;
    case 'mp-refresh': net.send({ t: 'rooms' }); break;
    case 'mp-create':
      net.send({ t: 'create', name: $('cr-name').value, mission: $('cr-mission').value, difficulty: $('cr-diff').value, isPrivate: $('cr-private').checked });
      break;
    case 'mp-join-code': { const c = ($('mp-code').value || '').trim().toUpperCase(); if (c) net.send({ t: 'join', code: c }); break; }
    case 'mp-join': net.send({ t: 'join', code: d.code }); break;
    case 'mp-leave': net.send({ t: 'leave' }); break;
    case 'mp-ready': { const me = room && room.members.find(m => m.pid === net.pid); net.send({ t: 'ready', ready: !(me && me.ready) }); break; }
    case 'mp-start': net.send({ t: 'start' }); break;
    case 'mp-kick': net.send({ t: 'kick', pid: d.pid }); break;
    case 'mp-copy': {
      if (!room) break;
      const link = `${location.origin}/?room=${room.code}`;
      const done = () => { $('lobby-copied').textContent = 'Lien copié !'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, () => { $('lobby-copied').textContent = link; });
      else $('lobby-copied').textContent = link;
      break;
    }
    case 'look-set':
      profile.look[d.field] = parseInt(d.value, 10);
      saveProfile(profile); net.send({ t: 'setLook', look: profile.look }); ui.renderCustom(profile.look, PALETTES);
      break;
    case 'token-copy': { const el = $('token-show'); el.select(); try { navigator.clipboard.writeText(el.value); } catch { document.execCommand && document.execCommand('copy'); } break; }
    case 'token-import': {
      const t = ($('token-in').value || '').trim();
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(t)) { $('token-msg').textContent = 'Code invalide.'; break; }
      setToken(t); adoptServer = true; $('token-msg').textContent = 'Profil récupéré : reconnexion…';
      net.disconnect(); net.connect();
      break;
    }
    case 'chat-open': openChat(); break;
    case 'reset-binds': controls.resetBindings(); ui.renderBindings(controls); break;
    case 'edit-touch':
      ui.show(null);
      mobile.startEdit(() => { ui.show('settings'); });
      break;
    default: break;
  }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  audio.resume(); audio.click();
  handleAction(b.dataset.action, b.dataset);
});
// le premier clic sur le jeu (tir) active aussi l'audio
canvas.addEventListener('mousedown', () => audio.resume());

// iPad : empêche le défilement / zoom pendant le jeu
document.addEventListener('touchmove', e => { if (state === 'playing' || mobile.editing) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault());
addEventListener('resize', applyRes);
addEventListener('orientationchange', () => setTimeout(applyRes, 200));
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// --- armurerie : aperçu 3D de l'arme -------------------------------------------------------
let armSel = WEAPON_ORDER[0], armory = null;
function openArmory() {
  if (!armory) {
    const c = $('arm-canvas');
    const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });
    r.setSize(480, 260, false);
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.3));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(2, 3, 2); sc.add(dl);
    const cam = new THREE.PerspectiveCamera(28, 480 / 260, 0.1, 20);
    cam.position.set(0.2, 0.28, 2.1); cam.lookAt(0, 0, 0);
    const pivot = new THREE.Group(); sc.add(pivot);
    armory = { r, sc, cam, pivot, gun: null };
  }
  armoryRefresh();
}
function armoryRefresh() {
  ui.renderArmory(armSel, profile.loadout);
  const a = armory;
  if (!a) return;
  if (a.gun) a.pivot.remove(a.gun);
  a.gun = buildGun(armSel, attOf(armSel));
  const zc = (a.gun.userData.muzzleZ + 0.3) / 2;
  a.gun.position.set(0, -0.02, -zc);
  a.gun.rotation.y = 0;
  a.pivot.add(a.gun);
  a.pivot.position.set(0, 0, 0);
  const span = Math.abs(a.gun.userData.muzzleZ) + 0.3;
  a.cam.position.set(0.2, 0.3, 1.2 + span * 1.25);
  a.cam.lookAt(0, 0, 0);
}

// --- multijoueur : salons, chat, réseau --------------------------------------------------
function fillCreate() {
  $('cr-mission').innerHTML = MISSIONS.map(m => `<option value="${m.id}">${m.title}</option>`).join('');
  $('cr-diff').innerHTML = Object.entries(DIFFICULTIES).map(([k, d]) => `<option value="${k}" ${k === 'normal' ? 'selected' : ''}>${d.label}</option>`).join('');
  if (!$('cr-name').value) $('cr-name').value = `Salon de ${profile.name}`;
}
function startMP() {
  net.connect();
  ui.mpError('');
  ui.setNetStatus(net.status, net.transport, net.rtt);
  if (room) { ui.renderLobby(room, net.pid, MISSIONS, DIFFICULTIES); ui.show('lobby'); }
  else { ui.show('mp'); net.send({ t: 'rooms' }); }
}
function openChat() {
  if (!mp || chatOpen || state !== 'playing') return;
  chatOpen = true;
  controls.enabled = false; controls.down.clear(); controls.mouse = [false, false, false];
  controls.releaseLock();
  mobile.setVisible(false);
  $('chat-box').classList.remove('hidden');
  $('chat-in').value = '';
  $('chat-in').focus();
}
function closeChat(silent = false) {
  if (!chatOpen) return;
  chatOpen = false;
  $('chat-box').classList.add('hidden');
  $('chat-in').blur();
  if (silent || state !== 'playing') return;
  controls.enabled = true;
  if (isTouch()) mobile.setVisible(true); else controls.requestLock();
}
$('chat-box').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('chat-in').value.trim();
  if (t) net.send({ t: 'chat', text: t });
  closeChat();
});
$('chat-in').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeChat(); } e.stopPropagation(); });
$('lobby-chat-form').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('lobby-chat-in').value.trim();
  if (t) net.send({ t: 'chat', text: t });
  $('lobby-chat-in').value = '';
});
addEventListener('keydown', e => {
  if (e.code === 'Enter' && mp && state === 'playing' && !chatOpen && document.activeElement === document.body) { e.preventDefault(); openChat(); }
});
document.addEventListener('change', e => {
  const id = e.target.id;
  if (id === 'lobby-mission') net.send({ t: 'config', mission: e.target.value });
  else if (id === 'lobby-diff') net.send({ t: 'config', difficulty: e.target.value });
  else if (id === 'lobby-private') net.send({ t: 'config', isPrivate: e.target.checked });
  else if (id === 'look-helmet') { profile.look.helmet = e.target.checked; saveProfile(profile); net.send({ t: 'setLook', look: profile.look }); }
});

function mergeServerProfile(p, force) {
  if (!p) return;
  if (!force && !(p.xp >= profile.xp)) return;
  profile.xp = p.xp; profile.missionsDone = p.missionsDone; profile.stats = { ...profile.stats, ...p.stats }; profile.history = p.history || [];
  if (force) { profile.name = p.name || profile.name; if (p.look) profile.look = { ...profile.look, ...p.look }; }
  saveProfile(profile);
}
net.hello = () => ({ name: profile.name, look: profile.look });
net.onStatus = (st, tr) => {
  ui.setNetStatus(st, tr, net.rtt);
  if (mp && st === 'offline') { const el = $('net-warn'); el.textContent = 'Connexion perdue — reconnexion…'; el.classList.remove('hidden'); }
};
net.on('welcome', m => {
  mergeServerProfile(m.profile, adoptServer); adoptServer = false;
  ui.renderProfile(profile);
  if (pendingJoin) { net.send({ t: 'join', code: pendingJoin }); pendingJoin = null; }
  if (mp) $('net-warn').classList.add('hidden');
  else if (ui.current === 'mp') net.send({ t: 'rooms' });
});
net.on('pong', () => ui.setNetStatus(net.status, net.transport, net.rtt));
net.on('rooms', m => ui.renderRooms(m.rooms || [], MISSIONS, DIFFICULTIES));
net.on('room', m => {
  room = m.room;
  ui.mpError('');
  if (!mp && ['mp', 'create', 'lobby'].includes(ui.current)) {
    ui.renderLobby(room, net.pid, MISSIONS, DIFFICULTIES);
    if (ui.current !== 'lobby') { $('lobby-chat').innerHTML = ''; ui.show('lobby'); }
  }
});
net.on('left', m => {
  room = null;
  if (!mp) { ui.show('mp'); ui.mpError(m.kicked ? 'Vous avez été exclu du salon.' : ''); net.send({ t: 'rooms' }); }
});
net.on('sys', m => { ui.addChat($('lobby-chat'), '', m.text, true); });
net.on('error', m => { ui.mpError(m.msg); if (mp) ui.notify(m.msg, 'bad', 3000); });
net.on('chat', m => {
  ui.addChat($('lobby-chat'), m.name, m.text);
  if (mp) ui.chatFeed(m.name, m.text);
});
net.on('start', m => { if (state === 'loading' || (mp && state !== 'results')) return; launch(m); });
net.on('resume', m => {
  if ((mp && state !== 'results') || state === 'loading') return;
  if (m.host === net.pid) {   // le chef a perdu sa simulation (page rechargée) : on annule la partie
    net.send({ t: 'endrun', summary: { success: false, reason: 'Le chef a perdu sa partie.' } });
    return;
  }
  launch(m);
});
net.on('ended', m => {
  if (!mp) return;
  if (m.aborted) { backToLobby(); ui.mpError(m.reason || 'Mission annulée.'); return; }
  if (state === 'playing' || state === 'paused') {   // fin de partie manquée (instantané perdu)
    mission.over = true; mission.success = !!(m.summary && m.summary.success); mission.failReason = (m.summary && m.summary.reason) || '';
    endMission();
  }
});
net.on('profile', m => {
  mergeServerProfile(m.profile, true);
  if (state === 'results') {
    ui.notify(`+${m.gained} XP (enregistré sur le serveur)`, 'ok', 4000);
    if (m.levelAfter > m.levelBefore) ui.notify(`NIVEAU ${m.levelAfter} ATTEINT !`, 'ok', 4000);
  }
});
net.on('g', handleGame);

// --- démarrage ----------------------------------------------------------------------
bindSettings();
$('in-name').value = profile.name;
buildWorld('house');
ui.show('start');
requestAnimationFrame(frame);

// Aide au test (uniquement avec ?debug dans l'adresse)
try {
  if (location.search.includes('debug')) window.__ss = { get world() { return world; }, get player() { return player; }, get mission() { return mission; }, get mp() { return mp; }, get loadout() { return loadout; }, get enemies() { return enemies; }, get ctx() { return ctx; }, power };
} catch { /* ignoré */ }
