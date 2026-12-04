import * as THREE from 'three';
import { Character } from './character.js';

export class Player {
  constructor(world, spawn, look = {}) {
    this.world = world;
    this.pos = new THREE.Vector3(spawn.x, spawn.y || 0, spawn.z);
    this.yaw = spawn.yaw || 0;
    this.pitch = 0;
    this.vy = 0;
    this.grounded = true;
    this.radius = 0.35;
    this.speed = 0;
    this.crouchAmt = 0;
    this.thirdPerson = false;
    this.allowJump = true;
    this.speedMul = 1;
    this.health = 100;
    this.dead = false;
    this.aiming = false;
    this.jumpReq = false;
    this.trav = null;
    this.trail = [{ x: this.pos.x, z: this.pos.z, y: this.pos.y }];
    this.stepDist = 0;
    this.onStep = null;
    this.bobPhase = 0;
    this.char = new Character({ uniform: look.uniform ?? 0x2f3b4d, pants: 0x232b36, vest: look.vest ?? 0x1d1f22, helmet: look.helmet !== false, helmetColor: look.helmetColor, skin: 0xd2a47c });
  }

  get level() { return this.world.levelOf(this.pos.y); }
  get eyeHeight() { return 1.65 - 0.55 * this.crouchAmt; }
  forward() { return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }

  // Escalade / rappel / tyrolienne : trajet automatique entre deux points
  startTraverse(t, from, to) {
    const dist = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    this.trav = { kind: t.kind, def: t, y: from.y, from: { ...from }, to: { ...to }, t: 0, dur: Math.max(0.8, dist / (t.speed || 3)) };
    this.vy = 0; this.grounded = false; this.crouchAmt = 0;
  }
  stepTraverse(dt) {
    const v = this.trav;
    v.t += dt;
    const k = Math.min(1, v.t / v.dur);
    const e = v.kind === 'zip' ? k * k * (3 - 2 * k) * 0.4 + k * 0.6 : k;
    this.pos.set(v.from.x + (v.to.x - v.from.x) * e, v.from.y + (v.to.y - v.from.y) * e - (v.kind === 'zip' ? Math.sin(Math.PI * k) * 0.3 : 0), v.from.z + (v.to.z - v.from.z) * e);
    this.speed = 0; this.vy = 0;
    this.bobPhase += dt * 6;
    if (k >= 1) { this.pos.set(v.to.x, v.to.y, v.to.z); this.trav = null; this.grounded = true; }
    this.char.group.visible = this.thirdPerson;
    this.char.group.position.copy(this.pos);
    this.char.group.rotation.y = this.yaw;
    this.char.update(dt, { speed: 0, crouch: 0, aim: this.pitch });
  }

  update(dt, controls) {
    const look = controls.consumeLook();
    this.yaw -= look.x;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - look.y));

    if (this.trav && this.trav.kind === 'cable') {
      const c = this.trav.def, mv = controls.move();
      this.trav.y = Math.max(0, Math.min(c.a.y - 0.4, this.trav.y + mv.y * c.speed * dt));
      this.pos.set(c.b.x, this.trav.y, c.b.z);
      this.speed = 0; this.vy = 0; this.grounded = false;
      this.char.group.visible = this.thirdPerson;
      this.char.group.position.copy(this.pos);
      this.char.group.rotation.y = this.yaw;
      this.char.update(dt, { speed: 0, crouch: 0.6, aim: this.pitch });
      return;
    }
    if (this.trav) { this.stepTraverse(dt); return; }
    const mv = controls.move();
    const crouching = controls.isDown('crouch');
    const mag = Math.hypot(mv.x, mv.y);
    const running = controls.isDown('run') && !crouching && mag > 0.1;
    const sp = (crouching ? 1.5 : running ? 4.6 : 2.8) * this.speedMul;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const dx = (fx * mv.y + rx * mv.x) * sp * dt;
    const dz = (fz * mv.y + rz * mv.x) * sp * dt;
    const moved = this.world.move(this, dx, dz);
    this.speed = dt > 0 ? moved / dt : 0;

    if (this.jumpReq && this.allowJump && !crouching) this.world.jump(this);
    this.jumpReq = false;
    this.world.settle(this, dt);

    this.crouchAmt += ((crouching ? 1 : 0) - this.crouchAmt) * Math.min(1, dt * 10);

    const last = this.trail[this.trail.length - 1];
    if (Math.hypot(this.pos.x - last.x, this.pos.z - last.z) > 0.7 || Math.abs(this.pos.y - last.y) > 0.8) {
      this.trail.push({ x: this.pos.x, z: this.pos.z, y: this.pos.y });
    }

    if (this.grounded && this.speed > 0.5) {
      this.stepDist += moved;
      this.bobPhase += moved * 2.4;
      const stride = running ? 1.7 : crouching ? 1.3 : 1.2;
      if (this.stepDist > stride) {
        this.stepDist = 0;
        if (this.onStep) this.onStep(running, crouching);
      }
    }

    this.char.group.visible = this.thirdPerson;
    this.char.group.position.copy(this.pos);
    this.char.group.rotation.y = this.yaw;
    this.char.update(dt, { speed: this.speed, crouch: this.crouchAmt, aim: this.pitch });
  }
}
