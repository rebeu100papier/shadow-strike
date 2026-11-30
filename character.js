import * as THREE from 'three';

const lam = c => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// Personnage low-poly. Origine aux pieds, regarde vers -Z.
export class Character {
  constructor(o = {}) {
    const skin = lam(o.skin ?? 0xd2a47c);
    const uni = lam(o.uniform ?? 0x3a4a5c);
    const pants = lam(o.pants ?? o.uniform ?? 0x2b3440);
    const boots = lam(0x16181a);
    const hair = lam(o.hair ?? 0x3b2a1e);
    const dark = lam(0x111111);

    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.upper = new THREE.Group();
    this.upper.position.y = 0.9;
    this.body.add(this.upper);

    this.upper.add(box(0.5, 0.6, 0.28, uni, 0, 0.3, 0));
    if (o.vest != null) this.upper.add(box(0.54, 0.42, 0.32, lam(o.vest), 0, 0.34, 0));

    this.head = new THREE.Group();
    this.head.position.set(0, 0.62, 0);
    this.upper.add(this.head);
    this.head.add(box(0.24, 0.26, 0.24, skin, 0, 0.13, 0));
    this.head.add(box(0.045, 0.045, 0.01, dark, -0.055, 0.15, -0.122));
    this.head.add(box(0.045, 0.045, 0.01, dark, 0.055, 0.15, -0.122));
    this.mouth = box(0.09, 0.02, 0.01, dark, 0, 0.05, -0.122);
    this.head.add(this.mouth);
    if (o.helmet) {
      this.head.add(box(0.29, 0.11, 0.29, lam(o.helmetColor ?? 0x20242a), 0, 0.27, 0));
    } else {
      this.head.add(box(0.26, 0.08, 0.26, hair, 0, 0.26, 0));
      if (o.longHair) this.head.add(box(0.26, 0.22, 0.06, hair, 0, 0.14, 0.11));
    }

    this.lArm = new THREE.Group();
    this.rArm = new THREE.Group();
    this.lArm.position.set(-0.33, 0.55, 0);
    this.rArm.position.set(0.33, 0.55, 0);
    for (const a of [this.lArm, this.rArm]) {
      a.add(box(0.14, 0.6, 0.14, uni, 0, -0.3, 0));
      a.add(box(0.12, 0.12, 0.12, skin, 0, -0.65, 0));
      this.upper.add(a);
    }
    this.handSlot = new THREE.Group();
    this.handSlot.position.set(0, -0.66, 0);
    this.handSlot.rotation.x = -Math.PI / 2;
    this.rArm.add(this.handSlot);
    this.weapon = null;
    this.lLeg = new THREE.Group();
    this.rLeg = new THREE.Group();
    this.lLeg.position.set(-0.13, 0.9, 0);
    this.rLeg.position.set(0.13, 0.9, 0);
    for (const l of [this.lLeg, this.rLeg]) {
      l.add(box(0.18, 0.9, 0.2, pants, 0, -0.45, 0));
      l.add(box(0.2, 0.14, 0.28, boots, 0, -0.83, -0.04));
      this.body.add(l);
    }

    this.cur = { lArm: 0, rArm: 0, lLeg: 0, rLeg: 0, lArmZ: 0.05, rArmZ: 0.05, crouch: 0, lean: 0, headX: 0 };
    this.phase = 0;
    this.time = Math.random() * 10;
    this.pose = 'idle';
    this.overlay = null;
    this.expr = 'neutral';
  }

  setPose(p) { this.pose = p; }
  setWeapon(mesh) {
    if (this.weapon) this.handSlot.remove(this.weapon);
    this.weapon = mesh || null;
    if (mesh) this.handSlot.add(mesh);
  }
  flash(name, dur = 0.6) { this.overlay = { name, t: dur }; }
  setExpression(e) {
    if (e === this.expr) return;
    this.expr = e;
    if (e === 'scared') { this.mouth.scale.set(0.7, 3.5, 1); this.mouth.position.y = 0.045; }
    else if (e === 'happy') { this.mouth.scale.set(1.4, 1.2, 1); this.mouth.position.y = 0.055; }
    else { this.mouth.scale.set(1, 1, 1); this.mouth.position.y = 0.05; }
  }

  update(dt, { speed = 0, crouch = 0, aim = 0 } = {}) {
    this.time += dt;
    const moving = speed > 0.15;
    const amp = moving ? Math.min(speed / 4.6, 1) * 0.85 + 0.1 : 0;
    this.phase += dt * (2.5 + speed * 1.8);
    const sw = Math.sin(this.phase) * amp;
    const br = Math.sin(this.time * 1.6) * 0.03;
    const t = {
      lArm: -sw * 0.9 + (moving ? 0 : br), rArm: sw * 0.9 + (moving ? 0 : -br),
      lLeg: sw, rLeg: -sw, lArmZ: 0.05, rArmZ: 0.05,
      crouch, lean: moving ? 0.06 + speed * 0.015 : 0, headX: 0
    };
    switch (this.pose) {
      case 'handsup':
        t.lArm = t.rArm = 2.75; t.lArmZ = t.rArmZ = 0.25; t.lean = 0;
        break;
      case 'cower':
        t.lArm = t.rArm = 2.4; t.lArmZ = t.rArmZ = 0.6; t.crouch = 1; t.headX = 0.4;
        break;
      case 'ready':
        t.rArm = 0.95; t.lArm = 0.8; t.lArmZ = 0.05;
        break;
      case 'aim':
        t.rArm = 1.5 + aim; t.lArm = 1.38 + aim; t.lean = Math.max(t.lean, 0.05);
        break;
      case 'surrender':
        t.lArm = t.rArm = 2.75; t.lArmZ = t.rArmZ = 0.25; t.crouch = 1; t.lean = 0;
        break;
      case 'cuffed':
        t.lArm = t.rArm = 0.25; t.lArmZ = t.rArmZ = -0.15; t.crouch = 1; t.headX = 0.35; t.lean = 0;
        break;
      case 'victory':
        t.lArm = 2.8 + Math.sin(this.time * 7) * 0.25;
        t.rArm = 2.8 - Math.sin(this.time * 7) * 0.25;
        t.lArmZ = t.rArmZ = 0.35; t.lean = 0;
        break;
      default: break;
    }
    if (this.overlay) {
      this.overlay.t -= dt;
      if (this.overlay.name === 'interact') { t.rArm = 1.5; t.rArmZ = 0.1; }
      else if (this.overlay.name === 'radio') { t.rArm = 2.35; t.rArmZ = -0.15; }
      else if (this.overlay.name === 'hit') { t.lean = -0.4; t.headX = -0.2; }
      else if (this.overlay.name === 'kick') { t.rLeg = -1.5; t.lean = 0.12; t.lArm = 0.5; t.rArm = 0.5; }
      else if (this.overlay.name === 'shoot') { t.rArm += 0.18; t.lArm += 0.1; }
      if (this.overlay.t <= 0) this.overlay = null;
    }
    t.lLeg += 0.75 * t.crouch;
    t.rLeg += 0.75 * t.crouch;
    t.lean += 0.35 * t.crouch;

    const k = 1 - Math.exp(-14 * dt);
    const c = this.cur;
    for (const key in t) c[key] += (t[key] - c[key]) * k;

    this.body.position.y = -0.38 * c.crouch;
    this.upper.rotation.x = -c.lean;
    this.lArm.rotation.set(c.lArm, 0, -c.lArmZ);
    this.rArm.rotation.set(c.rArm, 0, c.rArmZ);
    this.lLeg.rotation.x = c.lLeg;
    this.rLeg.rotation.x = c.rLeg;
    this.head.rotation.x = c.headX;
    const trembling = this.pose === 'handsup' || this.pose === 'cower' || this.pose === 'surrender';
    this.body.rotation.z = trembling ? Math.sin(this.time * 24) * 0.015 : 0;
  }
}
