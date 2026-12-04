// Immersion : échos de tir, pas selon le sol, ambiance, pluie, secousses, éclairs, douilles, cœur.
import * as THREE from 'three';

export function createImmersion({ audio, camera, scene, vmRoot }) {
  let indoor = false, surface = 'tile';
  // --- sons ---------------------------------------------------------------------------
  const shot = audio.shot.bind(audio);
  audio.shot = (id, gain = 1, pan = 0) => {
    shot(id, gain, pan);
    const big = id === 'shotgun' || id === 'dmr' ? 1.4 : 1;
    // réverbération : courte et sèche dedans, longue dehors
    const echoes = indoor ? [[0.05, 0.14, 1400], [0.11, 0.08, 900], [0.19, 0.04, 600]] : [[0.22, 0.07, 700], [0.46, 0.035, 450]];
    for (const [delay, g, freq] of echoes) audio.noise(0.18 * big, { gain: g * gain * big, freq, delay, pan: -pan });
    audio.tone(70, 0.12 * big, { gain: 0.16 * gain, slideTo: 35, pan });
  };
  const step = audio.step.bind(audio);
  audio.step = (run, crouch) => {
    step(run, crouch);
    const g = crouch ? 0.02 : run ? 0.09 : 0.05;
    if (surface === 'wood') audio.tone(130 + Math.random() * 40, 0.07, { type: 'triangle', gain: g });
    else if (surface === 'metal') audio.tone(520 + Math.random() * 120, 0.09, { type: 'square', gain: g * 0.4 });
    else if (surface === 'tile') audio.noise(0.025, { gain: g, freq: 2600, type: 'highpass' });
    else audio.noise(0.1, { gain: g * 1.4, freq: 1500, type: 'bandpass' });   // gravier / herbe
    if (run) audio.noise(0.05, { gain: 0.025, freq: 4000, type: 'highpass', delay: 0.06 });   // équipement
  };

  // --- éclair de tir ------------------------------------------------------------------
  const flash = new THREE.PointLight(0xffc060, 0, 9, 2);
  flash.position.set(0.2, -0.1, -1);
  camera.add(flash);

  // --- douilles -----------------------------------------------------------------------
  const brass = new THREE.MeshLambertMaterial({ color: 0xc9a24a });
  const shellGeo = new THREE.BoxGeometry(0.018, 0.018, 0.05);
  const shells = Array.from({ length: 24 }, () => {
    const m = new THREE.Mesh(shellGeo, brass);
    m.visible = false; scene.add(m);
    return { m, v: new THREE.Vector3(), t: 0, floor: 0, hit: true };
  });
  let next = 0;
  function eject(player) {
    const s = shells[next++ % shells.length];
    const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw), fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    s.m.position.set(player.pos.x + rx * 0.2 + fx * 0.4, player.pos.y + player.eyeHeight - 0.15, player.pos.z + rz * 0.2 + fz * 0.4);
    s.v.set(rx * (1.2 + Math.random()), 1.4 + Math.random(), rz * (1.2 + Math.random()));
    s.floor = player.pos.y + 0.03; s.t = 4; s.hit = false; s.m.visible = true;
  }

  // --- pluie (cartes de nuit, dehors) ---------------------------------------------------
  const N = 900;
  const drops = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const x = (Math.random() - 0.5) * 30, y = Math.random() * 12, z = (Math.random() - 0.5) * 30;
    drops.set([x, y, z, x, y + 0.35, z], i * 6);
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(drops, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x9db4d0, transparent: true, opacity: 0.35 }));
  rain.frustumCulled = false; rain.visible = false;
  scene.add(rain);
  // la pluie ne tombe pas à l'intérieur du bâtiment
  function rainTick(dt, world) {
    const f = world.footprint, cx = camera.position.x, cz = camera.position.z;
    for (let i = 0; i < N; i++) {
      const k = i * 6;
      let y = drops[k + 1] - dt * 14;
      if (y < 0) y += 12;
      drops[k + 1] = y;
      const x = drops[k] + cx, z = drops[k + 2] + cz;
      const covered = x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1 && y < world.roof.y + 0.3;
      drops[k + 4] = covered ? y : y + 0.35;
    }
    rain.position.set(cx, 0, cz);
    rainGeo.attributes.position.needsUpdate = true;
  }

  // --- boucle -----------------------------------------------------------------------------
  let trauma = 0, lastHp = 100, lastMag = null, lastWeapon = '', lastYaw = 0, lastPitch = 0, beat = 0, amb = 1, siren = 0, thunder = 20, sway = 0, swayY = 0;
  function tick(dt, { playing, world, player, mission, loadout }) {
    if (!playing || !player || !world) {
      rain.visible = false; flash.intensity = 0; lastMag = null; lastHp = 100; trauma = 0;
      for (const s of shells) s.m.visible = false;
      return;
    }
    indoor = !!world.roomAt(player.pos.x, player.pos.z, player.pos.y);
    const wooden = /Salon|Chambre|Salle à manger|Direction|Bureau/;
    const room = world.roomAt(player.pos.x, player.pos.z, player.pos.y);
    surface = !room ? (player.pos.y > 2 ? 'metal' : 'gravel') : wooden.test(room.name) ? 'wood' : 'tile';

    // tir du joueur : éclair, douille, secousse
    const cur = loadout.cur;
    if (lastWeapon === cur.def.id && lastMag !== null && cur.mag < lastMag) {
      flash.intensity = cur.def.suppressed ? 4 : 28;
      trauma = Math.min(1, trauma + (cur.def.id === 'shotgun' || cur.def.id === 'dmr' ? 0.45 : 0.16));
      eject(player);
    }
    lastWeapon = cur.def.id; lastMag = cur.mag;
    flash.intensity *= Math.exp(-dt * 35);

    // blessure
    if (player.health < lastHp) { trauma = Math.min(1, trauma + 0.7); audio.noise(0.3, { gain: 0.12, freq: 500 }); }
    lastHp = player.health;
    trauma = Math.max(0, trauma - dt * 2.2);
    const k = trauma * trauma * 0.05;
    camera.rotation.x += (Math.random() - 0.5) * k;
    camera.rotation.y += (Math.random() - 0.5) * k;
    camera.rotation.z += (Math.random() - 0.5) * k;

    // l'arme suit le regard avec un léger retard, et respire
    const dy = Math.atan2(Math.sin(player.yaw - lastYaw), Math.cos(player.yaw - lastYaw)), dp = player.pitch - lastPitch;
    lastYaw = player.yaw; lastPitch = player.pitch;
    const calm = player.aiming ? 0.2 : 1, t = performance.now() / 1000;
    sway += (Math.max(-0.04, Math.min(0.04, dy * 0.6)) - sway) * Math.min(1, dt * 9);
    swayY += (Math.max(-0.03, Math.min(0.03, -dp * 0.5)) - swayY) * Math.min(1, dt * 9);
    vmRoot.position.set(sway * calm, (swayY + Math.sin(t * 1.7) * 0.003) * calm, 0);

    // cœur qui bat quand la vie est basse
    beat -= dt;
    if (!player.dead && player.health < 40 && beat <= 0) {
      beat = 0.5 + player.health / 90;
      audio.tone(55, 0.12, { gain: 0.3, slideTo: 38 });
      audio.tone(48, 0.1, { gain: 0.2, slideTo: 34, delay: 0.17 });
    }

    // ambiance
    const night = world.sky.hemi < 1.05;
    rain.visible = night;
    if (night) {
      rainTick(dt, world);
      thunder -= dt;
      if (thunder <= 0) { thunder = 25 + Math.random() * 35; audio.noise(2.2, { gain: indoor ? 0.1 : 0.22, freq: 130 }); }
    }
    amb -= dt;
    if (amb <= 0) {
      amb = 0.45;
      if (night) audio.noise(0.6, { gain: indoor ? 0.012 : 0.05, freq: indoor ? 700 : 3500, type: indoor ? 'lowpass' : 'bandpass' });
      else if (!indoor) audio.noise(0.6, { gain: 0.025, freq: 220 });   // circulation
    }
    siren -= dt;
    if (mission && mission.alarm && siren <= 0) {
      siren = 1.3;
      const g = indoor ? 0.02 : 0.055;
      audio.tone(620, 0.65, { type: 'triangle', gain: g, slideTo: 920 });
      audio.tone(920, 0.65, { type: 'triangle', gain: g, slideTo: 620, delay: 0.65 });
    }

    for (const s of shells) {
      if (!s.m.visible) continue;
      s.t -= dt;
      if (s.t <= 0) { s.m.visible = false; continue; }
      if (s.hit) continue;
      s.v.y -= 9.8 * dt;
      s.m.position.x += s.v.x * dt; s.m.position.y += s.v.y * dt; s.m.position.z += s.v.z * dt;
      s.m.rotation.x += dt * 14; s.m.rotation.z += dt * 9;
      if (s.m.position.y <= s.floor) {
        s.m.position.y = s.floor; s.hit = true;
        audio.tone(3200 + Math.random() * 900, 0.05, { gain: 0.025 });
      }
    }
  }
  return { tick };
}
