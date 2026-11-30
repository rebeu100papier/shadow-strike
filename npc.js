import * as THREE from 'three';
import { Character } from './character.js';

export function turn(cur, target, k) {
  const d = ((target - cur + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return cur + d * k;
}

// Base des personnages non-joueurs : déplacement avec collisions, marches, anti-blocage.
export class NPC {
  constructor(world, o) {
    this.world = world;
    this.pos = new THREE.Vector3(o.x, o.y || 0, o.z);
    this.yaw = o.yaw || 0;
    this.vy = 0;
    this.grounded = true;
    this.radius = 0.32;
    this.speed = 0;
    this.stuck = 0;
    this.crouch = 0;
    this.char = new Character(o.look || {});
    this.char.group.position.copy(this.pos);
    world.group.add(this.char.group);
  }

  get level() { return this.world.levelOf(this.pos.y); }

  // Se rend vers (x,z,lvl) en suivant un chemin A*. Renvoie true une fois arrivé.
  goTo(ctx, x, z, lvl, speed, dt, live = false) {
    // Sur un escalier : on le termine d'abord dans le bon sens (évite de glisser contre les parois)
    const rp = this.world.rampAt(this.pos.x, this.pos.z);
    if (rp) {
      const up = rp.h1 > rp.h0;
      const goUp = lvl >= this.world.levelOf(Math.max(rp.h0, rp.h1));
      const ex = (goUp === up) ? rp.x1 + 0.6 : rp.x0 - 0.6;
      this.path = null; this.tgt = null;
      this.moveToward(ex, (rp.z0 + rp.z1) / 2, speed, dt);
      return false;
    }
    if (!this.tgt || this.tgt.lvl !== lvl || Math.hypot(this.tgt.x - x, this.tgt.z - z) > (live ? 1.2 : 0.6)) {
      this.tgt = { x, z, lvl };
      this.path = null;
    }
    this.repath = (this.repath || 0) - dt;
    if (!this.path || (live && this.repath <= 0)) {
      this.path = ctx.nav.findPath(this.pos.x, this.pos.z, this.level, x, z, lvl);
      this.pi = 0;
      this.repath = 0.8 + Math.random() * 0.3;
      if (!this.path) this.path = [{ x, z, lvl }];
    }
    const wp = this.path[this.pi];
    if (!wp) return Math.hypot(x - this.pos.x, z - this.pos.z) < 0.6;
    const d = this.moveToward(wp.x, wp.z, speed, dt);
    if (d < 0.3) this.pi++;
    this.doorT = (this.doorT || 0) - dt;
    if (this.doorT <= 0) { this.doorT = 0.25; this.openDoors(ctx, wp); }
    if (this.stuck > 0.5) {
      this.openDoors(ctx, wp, true);
      if (this.stuck > 1.3) { this.path = null; this.stuck = 0; return false; }
    }
    return !!this.path && this.pi >= this.path.length && Math.hypot(x - this.pos.x, z - this.pos.z) < 0.9;
  }

  openDoors(ctx, wp, force = false) {
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z;
    const dl = Math.hypot(dx, dz) || 1;
    for (const d of this.world.doors) {
      if (d.open || Math.abs(d.y - this.pos.y) > 1.5) continue;
      const ex = d.cx - this.pos.x, ez = d.cz - this.pos.z;
      const dd = Math.hypot(ex, ez);
      if (dd > (force ? 1.6 : 1.25)) continue;
      if ((ex * dx + ez * dz) / (dd * dl + 1e-6) < 0.2 && !force) continue;
      d.toggle();
      ctx.onDoor(d, this);
      return;
    }
  }

  faceToward(x, z, dt, rate = 6) {
    const dx = x - this.pos.x, dz = z - this.pos.z;
    if (Math.hypot(dx, dz) < 0.01) return;
    this.yaw = turn(this.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * rate));
  }

  // Avance vers (tx,tz); renvoie la distance restante
  moveToward(tx, tz, speed, dt) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) { this.stuck = 0; return d; }
    const step = Math.min(speed * dt, d);
    const moved = this.world.move(this, dx / d * step, dz / d * step);
    this.speed = moved / Math.max(dt, 1e-4);
    this.yaw = turn(this.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 8));
    this.stuck = moved < step * 0.3 ? this.stuck + dt : 0;
    return d;
  }

  sync(dt) {
    this.world.settle(this, dt);
    this.char.group.position.copy(this.pos);
    this.char.group.rotation.y = this.yaw;
    this.char.update(dt, { speed: this.speed, crouch: this.crouch, aim: this.aimPitch || 0 });
  }
}
