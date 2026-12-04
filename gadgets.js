// Grenades éblouissantes et drone d'observation.
import * as THREE from 'three';
import { worldRay } from './combat.js';

export const FLASH_MAX = 2;

export function createGadgets({ scene, camera, audio, notify }) {
  const white = document.createElement('div');
  white.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:15';
  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:16;pointer-events:none;color:#8fd8ff;font:700 13px sans-serif;text-shadow:0 1px 3px #000;display:none';
  document.body.append(white, hud);
  const ballGeo = new THREE.BoxGeometry(0.09, 0.13, 0.09), ballMat = new THREE.MeshLambertMaterial({ color: 0x3a4a3a });
  let balls = [], blind = 0;
  const drone = { active: false, battery: 25, pos: new THREE.Vector3(), yaw: 0, pitch: 0, radius: 0.22, marked: new Set(), mesh: null };

  function throwFlash(world, o, v, onBoom) {
    const mesh = new THREE.Mesh(ballGeo, ballMat);
    mesh.position.set(o[0], o[1], o[2]);
    scene.add(mesh);
    balls.push({ world, mesh, v: new THREE.Vector3(v[0], v[1], v[2]), t: 1.6, onBoom });
  }
  const sees = (world, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 0.01;
    return worldRay(world, a.x, a.y, a.z, dx / d, dy / d, dz / d, d) >= d - 0.3;
  };
  function stepBall(b, dt) {
    const p = b.mesh.position, w = b.world;
    b.v.y -= 9.8 * dt;
    for (const axis of ['x', 'z']) {
      const n = p[axis] + b.v[axis] * dt;
      const x = axis === 'x' ? n : p.x, z = axis === 'z' ? n : p.z;
      if (w.colliders.some(c => c.active && x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && p.y > c.minY && p.y < c.maxY)) b.v[axis] *= -0.4;
      else p[axis] = n;
    }
    const floor = w.groundHeight(p.x, p.z, p.y) + 0.07;
    p.y += b.v.y * dt;
    if (p.y < floor) { p.y = floor; b.v.y *= -0.35; b.v.x *= 0.7; b.v.z *= 0.7; }
    b.mesh.rotation.x += dt * 9;
  }
  function boom(b, player) {
    const p = b.mesh.position;
    const eye = { x: player.pos.x, y: player.pos.y + player.eyeHeight, z: player.pos.z };
    const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
    audio.noise(0.5, { gain: Math.max(0.1, 0.8 - d * 0.04), freq: 3500 });
    audio.tone(70, 0.4, { gain: 0.3, slideTo: 30 });
    const at = { x: p.x, y: p.y + 0.3, z: p.z };
    if (d < 9 && sees(b.world, eye, at)) {
      const facing = (-(p.x - eye.x) * Math.sin(player.yaw) - (p.z - eye.z) * Math.cos(player.yaw)) / (d || 1);
      blind = Math.max(blind, (facing > 0.3 ? 2.8 : 0.7) * (1 - d / 12));
      audio.tone(3800, 1.8, { gain: 0.05 });
    }
    if (b.onBoom) b.onBoom(at, sees);
  }

  function toggleDrone(player) {
    if (drone.active) { stop(); return; }
    if (drone.battery < 5) { notify('Drone en recharge…'); return; }
    drone.active = true; drone.marked.clear();
    drone.pos.set(player.pos.x, player.pos.y + 1.4, player.pos.z);
    drone.yaw = player.yaw; drone.pitch = -0.15;
    if (!drone.mesh) {
      drone.mesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34), new THREE.MeshLambertMaterial({ color: 0x15171b }));
      scene.add(drone.mesh);
    }
    notify('Drone : avancer / regarder normalement, Saut = monter, Accroupi = descendre. Votre agent reste immobile !');
  }
  function stop() { drone.active = false; hud.style.display = 'none'; if (drone.mesh) drone.mesh.visible = false; }
  function flyTick(dt, world, player, enemies, controls) {
    if (player.dead) { stop(); return; }
    drone.battery -= dt;
    if (drone.battery <= 0) { drone.battery = 0; stop(); notify('Batterie du drone vide.'); return; }
    const look = controls.consumeLook();
    drone.yaw -= look.x;
    drone.pitch = Math.max(-1.3, Math.min(1.3, drone.pitch - look.y));
    const mv = controls.move(), sp = 3.5 * dt;
    const fx = -Math.sin(drone.yaw), fz = -Math.cos(drone.yaw), rx = Math.cos(drone.yaw), rz = -Math.sin(drone.yaw);
    // collisions à la hauteur du drone
    const probe = { pos: drone.pos.clone(), radius: drone.radius };
    probe.pos.y = drone.pos.y - 0.8;
    world.move(probe, (fx * mv.y + rx * mv.x) * sp, (fz * mv.y + rz * mv.x) * sp);
    drone.pos.x = probe.pos.x; drone.pos.z = probe.pos.z;
    const up = (controls.isDown('jump') ? 1 : 0) - (controls.isDown('crouch') ? 1 : 0);
    if (up) {
      const y = drone.pos.y + up * 2 * dt;
      const crossing = world.surfaces.some(s => s.h > 0.5 && drone.pos.x >= s.x0 && drone.pos.x <= s.x1 && drone.pos.z >= s.z0 && drone.pos.z <= s.z1 &&
        (s.h - 0.3 - drone.pos.y) * (s.h - 0.3 - y) <= 0);
      if (!crossing) drone.pos.y = Math.max(0.3, Math.min(8, y));
    }
    for (const e of enemies) {
      const t = { x: e.pos.x, y: e.pos.y + 1.2, z: e.pos.z };
      if (Math.hypot(t.x - drone.pos.x, t.z - drone.pos.z) < 11 && Math.abs(t.y - drone.pos.y) < 2.2 && sees(world, drone.pos, t)) drone.marked.add(e);
    }
    camera.rotation.order = 'YXZ';
    camera.position.copy(drone.pos);
    camera.rotation.set(drone.pitch, drone.yaw, 0);
    hud.style.display = 'block';
    hud.textContent = `DRONE · batterie ${Math.ceil(drone.battery)} s · suspects repérés : ${drone.marked.size}`;
  }

  function tick(dt, { playing, world, player, enemies, controls }) {
    if (!playing || !world || !player) {
      for (const b of balls) scene.remove(b.mesh);
      balls = []; blind = 0; white.style.opacity = 0; stop();
      return;
    }
    for (const b of balls) { b.t -= dt; stepBall(b, dt); if (b.t <= 0) { scene.remove(b.mesh); boom(b, player); } }
    balls = balls.filter(b => b.t > 0);
    blind = Math.max(0, blind - dt);
    white.style.opacity = Math.min(1, blind);
    if (drone.active) flyTick(dt, world, player, enemies, controls);
    else drone.battery = Math.min(25, drone.battery + dt * 0.6);
  }
  const reset = () => { stop(); drone.battery = 25; drone.marked.clear(); };
  return { tick, throwFlash, toggleDrone, drone, reset };
}
