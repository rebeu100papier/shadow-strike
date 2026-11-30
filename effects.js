import * as THREE from 'three';

// Effets visuels légers : traînées de balles et étincelles d'impact (objets réutilisés, aucune allocation en jeu).
export class Effects {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.tracers = [];
    this.sparks = [];
    const tm = new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.85 });
    const sm = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 1), tm);
      m.visible = false;
      this.group.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), sm);
      m.visible = false;
      this.group.add(m);
      this.sparks.push({ mesh: m, life: 0 });
    }
    this.ti = 0; this.si = 0;
  }

  tracer(a, b) {
    const t = this.tracers[this.ti++ % this.tracers.length];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.2) return;
    t.mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    t.mesh.scale.set(1, 1, d);
    t.mesh.lookAt(b.x, b.y, b.z);
    t.mesh.visible = true;
    t.life = 0.06;
  }

  spark(p) {
    const s = this.sparks[this.si++ % this.sparks.length];
    s.mesh.position.set(p.x, p.y, p.z);
    s.mesh.visible = true;
    s.life = 0.12;
  }

  update(dt) {
    for (const t of this.tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.mesh.visible = false; }
    for (const s of this.sparks) if (s.life > 0) { s.life -= dt; if (s.life <= 0) s.mesh.visible = false; }
  }
}
