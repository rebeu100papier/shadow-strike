// Marionnettes : représentation à l'écran d'entités simulées ailleurs (hôte de la partie ou autre joueur).
import * as THREE from 'three';
import { Character } from './character.js';
import { buildGun } from './weapons.js';
import { LOOKS as ENEMY_LOOKS } from './enemy.js';
import { LOOKS as HOSTAGE_LOOKS } from './hostage.js';

export const ENEMY_STATES = ['guard', 'patrol', 'investigate', 'combat', 'search', 'return', 'surrender', 'cuffed'];
export const HOSTAGE_STATES = ['scared', 'follow', 'hold', 'safe'];
export const enemyCode = s => Math.max(0, ENEMY_STATES.indexOf(s));
export const hostageCode = s => Math.max(0, HOSTAGE_STATES.indexOf(s));

function nameTag(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 12, 256, 40);
    g.fillStyle = '#e4ebe6'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 128, 33);
  }
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.2, 0.3, 1);
  sp.position.y = 2.15;
  return sp;
}

// Base : se déplace en douceur vers la dernière position reçue.
class Puppet {
  constructor(world, look) {
    this.world = world;
    this.pos = new THREE.Vector3();
    this.goal = new THREE.Vector3();
    this.yaw = 0; this.goalYaw = 0;
    this.speed = 0;
    this.crouch = 0;
    this.aimPitch = 0;
    this.fresh = false;
    this.char = new Character(look || {});
    world.group.add(this.char.group);
  }
  get level() { return this.world.levelOf(this.pos.y); }
  push(x, y, z, yaw) {
    this.goal.set(x, y, z); this.goalYaw = yaw;
    if (!this.fresh) { this.pos.copy(this.goal); this.yaw = yaw; this.fresh = true; }
  }
  smooth(dt) {
    const before = this.pos.clone();
    if (this.pos.distanceTo(this.goal) > 5) this.pos.copy(this.goal);
    else this.pos.lerp(this.goal, 1 - Math.exp(-12 * dt));
    let dy = ((this.goalYaw - this.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    this.yaw += dy * Math.min(1, dt * 12);
    const mv = Math.hypot(this.pos.x - before.x, this.pos.z - before.z) / Math.max(dt, 1e-4);
    this.speed += (Math.min(mv, 6) - this.speed) * Math.min(1, dt * 8);
    if (this.speed < 0.2) this.speed = 0;
    this.char.group.position.copy(this.pos);
    this.char.group.rotation.y = this.yaw;
  }
  dispose() { this.world.group.remove(this.char.group); }
}

export class EnemyPuppet extends Puppet {
  constructor(world, def) {
    super(world, ENEMY_LOOKS[(def.variant ?? 0) % ENEMY_LOOKS.length]);
    this.name = 'Suspect';
    this.weaponId = def.weapon || 'pistol';
    this.state = 'guard';
    this.canSee = false;
    this.pos.set(def.x, (def.level || 0) * 3, def.z);
    this.goal.copy(this.pos);
    this.yaw = this.goalYaw = def.yaw ?? 0;
    this.char.setWeapon(buildGun(this.weaponId));
    this.char.setPose('ready');
  }
  get active() { return this.state !== 'surrender' && this.state !== 'cuffed'; }
  get downed() { return !this.active; }
  setState(code, seeing) {
    const s = ENEMY_STATES[code] || 'guard';
    this.canSee = !!seeing;
    if (s === this.state) return;
    this.state = s;
    if (s === 'surrender') { this.char.setWeapon(null); this.char.setPose('surrender'); this.char.setExpression('scared'); }
    else if (s === 'cuffed') this.char.setPose('cuffed');
    else this.char.setPose(s === 'combat' ? 'aim' : 'ready');
  }
  update(dt) { this.smooth(dt); this.char.update(dt, { speed: this.speed, crouch: 0, aim: 0 }); }
}

export class HostagePuppet extends Puppet {
  constructor(world, def) {
    super(world, HOSTAGE_LOOKS[def.variant % HOSTAGE_LOOKS.length]);
    this.name = def.name;
    this.state = 'scared';
    this.pos.set(def.x, def.level * 3, def.z);
    this.goal.copy(this.pos);
    this.char.setPose('cower');
    this.char.setExpression('scared');
  }
  setState(code) {
    const s = HOSTAGE_STATES[code] || 'scared';
    if (s === this.state) return;
    this.state = s;
    if (s === 'scared') { this.char.setPose('cower'); this.char.setExpression('scared'); }
    else { this.char.setPose('idle'); this.char.setExpression(s === 'safe' ? 'happy' : 'neutral'); }
  }
  update(dt) { this.smooth(dt); this.char.update(dt, { speed: this.speed, crouch: 0, aim: 0 }); }
}

// Autre joueur. `pos` / `yaw`... sont les dernières valeurs reçues (utilisées par la simulation de l'hôte),
// l'affichage est lissé séparément.
export class RemotePlayer extends Puppet {
  constructor(world, info) {
    const look = info.look || {};
    super(world, { uniform: look.uniform, pants: 0x232b36, vest: look.vest, helmet: look.helmet !== false, helmetColor: look.helmetColor, skin: 0xd2a47c });
    this.pid = info.pid;
    this.name = info.name;
    this.slot = info.slot || 0;
    this.pitch = 0;
    this.crouchAmt = 0;
    this.dead = false;
    this.health = 100;
    this.aiming = false;
    this.weaponId = null;
    this.lastRx = performance.now();
    this.trail = [];
    this.shown = new THREE.Vector3();
    this.tag = nameTag(info.name);
    this.char.group.add(this.tag);
    this.isRemote = true;
  }
  get level() { return this.world.levelOf(this.pos.y); }
  forward() { return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }
  // s = { x, y, z, a (yaw), p (pitch), c (accroupi 0..1), v (vitesse), w (arme), h (vie), d (à terre), q (vise) }
  apply(s) {
    this.lastRx = performance.now();
    this.pos.set(s.x, s.y, s.z);
    this.yaw = s.a; this.pitch = s.p || 0;
    this.crouchAmt = s.c || 0;
    this.speed = s.v || 0;
    this.health = s.h ?? 100;
    this.aiming = !!s.q;
    const dead = !!s.d;
    if (dead !== this.dead) { this.dead = dead; this.char.setPose(dead ? 'cower' : 'ready'); }
    if (s.w && s.w !== this.weaponId) { this.weaponId = s.w; this.char.setWeapon(buildGun(s.w)); }
    this.goal.copy(this.pos); this.goalYaw = s.a;
    if (!this.fresh) { this.shown.copy(this.pos); this.fresh = true; }
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(this.pos.x - last.x, this.pos.z - last.z) > 0.7 || Math.abs(this.pos.y - last.y) > 0.8) {
      this.trail.push({ x: this.pos.x, z: this.pos.z, y: this.pos.y });
      if (this.trail.length > 400) this.trail.shift();
    }
  }
  update(dt) {
    if (!this.fresh) { this.char.group.visible = false; return; }
    this.char.group.visible = true;
    if (this.shown.distanceTo(this.pos) > 6) this.shown.copy(this.pos);
    else this.shown.lerp(this.pos, 1 - Math.exp(-14 * dt));
    this.char.group.position.copy(this.shown);
    this.char.group.rotation.y = this.yaw;
    if (!this.dead) this.char.setPose(this.aiming ? 'aim' : 'ready');
    this.char.update(dt, { speed: this.speed, crouch: this.crouchAmt, aim: this.pitch });
  }
}
