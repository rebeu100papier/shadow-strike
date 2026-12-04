import * as THREE from 'three';

export const FH = 3;          // hauteur d'un étage
const T = 0.2;                // épaisseur des murs
const DOOR_H = 2.1;
const GRAVITY = 22;
const lam = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, ...extra });

function labelSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 64px sans-serif';
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(5, 1.25, 1);
  return s;
}

export class Door {
  constructor(world, o) {
    this.axis = o.axis;
    this.level = o.level;
    this.y = o.level * FH;
    this.open = false;
    this.angle = 0;
    const w = o.w, s0 = o.c - w / 2;
    this.pivot = new THREE.Group();
    const mat = lam(0x8a5a33);
    let panel, col;
    if (o.axis === 'x') {
      this.pivot.position.set(s0, this.y, o.fixed);
      panel = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, DOOR_H, 0.06), mat);
      panel.position.set((w - 0.04) / 2 + 0.02, DOOR_H / 2, 0);
      this.cx = o.c; this.cz = o.fixed; this.openAngle = -Math.PI / 2;
      col = { minX: s0, maxX: s0 + w, minZ: o.fixed - 0.05, maxZ: o.fixed + 0.05 };
    } else {
      this.pivot.position.set(o.fixed, this.y, s0);
      panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, DOOR_H, w - 0.04), mat);
      panel.position.set(0, DOOR_H / 2, (w - 0.04) / 2 + 0.02);
      this.cx = o.fixed; this.cz = o.c; this.openAngle = Math.PI / 2;
      col = { minX: o.fixed - 0.05, maxX: o.fixed + 0.05, minZ: s0, maxZ: s0 + w };
    }
    panel.castShadow = true;
    this.pivot.add(panel);
    world.group.add(this.pivot);
    this.collider = { ...col, minY: this.y, maxY: this.y + DOOR_H, active: true, kind: 'door', draw: true };
    world.colliders.push(this.collider);
  }
  toggle() { if (this.broken) return false; this.open = !this.open; this.collider.active = !this.open; return true; }
  // Coup de pied : la porte est enfoncée (reste ouverte, ne se referme plus)
  kick() {
    if (this.broken) return false;
    this.broken = true; this.open = true; this.collider.active = false; this.angle += (this.openAngle > 0 ? 0.25 : -0.25);
    return true;
  }
  update(dt) {
    const target = this.open ? this.openAngle * (this.broken ? 1.35 : 1) : 0;
    this.angle += (target - this.angle) * Math.min(1, dt * (this.broken ? 14 : 6));
    this.pivot.rotation.y = this.angle;
  }
}

export class World {
  constructor() {
    this.group = new THREE.Group();
    this.colliders = [];
    this.doors = [];
    this.surfaces = [];
    this.ramps = [];
    this.rooms = [];
    this.lights = [];
    this.levels = 1;
    this.props = [];        // objets interactifs (documents, soins, munitions, disjoncteur, radio)
    this.traversals = [];   // escalades, rappels, tyroliennes
    this.wallH = FH;
    this.safeZone = null;
    this.supply = null;
    this.spawn = { x: 0, y: 0, z: 0, yaw: 0 };
    this.bounds = { minX: -18, maxX: 38, minZ: -18, maxZ: 38 };
    this.navBounds = { x0: -6, x1: 26, z0: -6, z1: 30 };
    this.footprint = { x0: 0, x1: 20, z0: 0, z1: 18 };
    this.minimap = { x0: -1, z0: -1, w: 22, h: 27 };
    this.roof = { y: 6, x0: -0.3, x1: 20.3, z0: -0.3, z1: 18.3 };
    this.sky = { bg: 0x24324c, fog: 0x24324c, fogNear: 45, fogFar: 130, hemi: 1, sun: 1 };
  }

  levelOf(y) { return Math.max(0, Math.min(this.levels - 1, Math.round(y / FH))); }

  addBox(x0, x1, y0, y1, z0, z1, mat, o = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = o.cast !== false;
    m.receiveShadow = true;
    this.group.add(m);
    if (o.collide === false) return null;
    const c = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y0, maxY: y1, active: true, kind: o.kind || 'wall', draw: !!o.draw };
    this.colliders.push(c);
    return c;
  }

  addLight(x, y, z, tier, color = 0xffe2b0, intensity = 35, dist = 11) {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    this.group.add(l);
    this.lights.push({ light: l, tier });
  }

  // Mur le long de l'axe 'x' (z fixe) ou 'z' (x fixe), avec ouvertures (portes / fenêtres / passages).
  // Les murs d'un étage qui en a un au-dessus s'arrêtent sous la dalle (évite les faces superposées qui scintillent).
  wall(axis, fixed, a0, a1, level, openings, mat, glass) {
    const yb = level * FH;
    const top = yb + this.wallH - (level < this.levels - 1 ? 0.2 : 0);
    const seg = (s0, s1, y0, y1, draw) => {
      if (s1 - s0 < 0.01) return;
      const o = { kind: 'wall', draw: draw ?? (y0 <= yb + 0.01) };
      if (axis === 'x') this.addBox(s0, s1, y0, y1, fixed - T / 2, fixed + T / 2, mat, o);
      else this.addBox(fixed - T / 2, fixed + T / 2, y0, y1, s0, s1, mat, o);
    };
    const ops = [...openings].sort((p, q) => p.c - q.c);
    let cur = a0;
    for (const o of ops) {
      const s0 = o.c - o.w / 2, s1 = o.c + o.w / 2;
      seg(cur, s0, yb, top);
      if (o.type === 'window') {
        seg(s0, s1, yb, yb + 1.0);
        seg(s0, s1, yb + 2.1, top, false);
        const go = { kind: 'glass', draw: true, cast: false };
        if (axis === 'x') this.addBox(s0, s1, yb + 1.0, yb + 2.1, fixed - 0.03, fixed + 0.03, glass, go);
        else this.addBox(fixed - 0.03, fixed + 0.03, yb + 1.0, yb + 2.1, s0, s1, glass, go);
      } else {
        seg(s0, s1, yb + DOOR_H + 0.1, top, false);
        if (o.type === 'door') this.doors.push(new Door(this, { axis, fixed, c: o.c, w: o.w, level }));
      }
      cur = s1;
    }
    seg(cur, a1, yb, top);
  }

  // t = { kind: 'climb'|'zip'|'rappel', name, a, b (points {x,y,z}), bidir, speed, vis: {x, z, axis} }
  addTraversal(t) {
    this.traversals.push(t);
    const rope = lam(0xe2a13a), post = lam(0x40454c);
    const col = { collide: false, cast: false };
    const hi = t.a.y > t.b.y ? t.a : t.b, lo = t.a.y > t.b.y ? t.b : t.a;
    if (t.kind === 'climb') {
      const v = t.vis, h = hi.y + 0.3;
      if (v.axis === 'x') this.addBox(v.x - 0.05, v.x + 0.05, 0, h, v.z - 0.25, v.z + 0.25, rope, col);
      else this.addBox(v.x - 0.25, v.x + 0.25, 0, h, v.z - 0.05, v.z + 0.05, rope, col);
      for (let y = 0.4; y < h; y += 0.45) {
        if (v.axis === 'x') this.addBox(v.x - 0.09, v.x + 0.09, y, y + 0.06, v.z - 0.3, v.z + 0.3, post, col);
        else this.addBox(v.x - 0.3, v.x + 0.3, y, y + 0.06, v.z - 0.09, v.z + 0.09, post, col);
      }
    } else {
      const A = t.a, B = t.b;
      this.addBox(A.x - 0.12, A.x + 0.12, A.y, A.y + 1.3, A.z - 0.12, A.z + 0.12, post, col);
      if (t.kind === 'zip') {
        this.addBox(B.x - 0.12, B.x + 0.12, B.y, B.y + 1.3, B.z - 0.12, B.z + 0.12, post, col);
        const len = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z);
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, len), rope);
        line.position.set((A.x + B.x) / 2, (A.y + B.y) / 2 + 1.25, (A.z + B.z) / 2);
        line.lookAt(new THREE.Vector3(B.x, B.y + 1.25, B.z));
        this.group.add(line);
      } else {
        this.addBox(A.x - 0.2, A.x + 0.2, A.y + 1.3, A.y + 1.36, A.z - 0.2, A.z + 0.2, rope, col);
      }
    }
    const lab = labelSprite({ climb: 'ESCALADE', zip: 'TYROLIENNE', rappel: 'RAPPEL', cable: 'CÂBLE' }[t.kind], '#ffd27a');
    lab.scale.set(2.6, 0.65, 1);
    lab.position.set(t.a.x, t.a.y + 2.2, t.a.z);
    this.group.add(lab);
  }

  // p = { kind: 'intel'|'medkit'|'ammo'|'breaker'|'lure', x, y, z }
  addProp(p) {
    const g = new THREE.Group();
    const b = (w, h, l, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), lam(c)); m.position.set(x, y, z); g.add(m); return m; };
    const t = {
      intel: ['DOCUMENTS', '#ffe08a', 'Récupérer les documents'],
      medkit: ['SOINS', '#9dffb0', 'Prendre la trousse de soins'],
      ammo: ['MUNITIONS', '#ffd27a', 'Prendre les munitions'],
      breaker: ['DISJONCTEUR', '#8fc8ff', 'Couper le courant'],
      lure: ['RADIO', '#ffb0b0', 'Allumer la radio (distraction)'],
      cash: ['ARGENT', '#9dffb0', 'Prendre le sac (30 000 $)'],
      till: ['CAISSE', '#9dffb0', 'Vider la caisse (15 000 $)'],
      cams: ['CAMÉRAS', '#8fc8ff', 'Pirater les caméras'],
      phone: ['TÉLÉPHONE', '#ffe08a', 'Négocier : libérer un otage (+75 s)'],
      mega: ['MÉGAPHONE', '#ffe08a', 'Négocier : bluffer (+30 s)']
    }[p.kind];
    if (p.kind === 'intel') { b(0.42, 0.14, 0.3, 0, 0.07, 0, 0x6b4a2e); b(0.44, 0.03, 0.12, 0, 0.15, 0, 0xe8c25a); b(0.06, 0.05, 0.04, 0, 0.12, 0.17, 0x222222); }
    else if (p.kind === 'medkit') { b(0.4, 0.24, 0.26, 0, 0.12, 0, 0xeeeeee); b(0.28, 0.06, 0.06, 0, 0.12, 0.14, 0xd9342b); b(0.06, 0.2, 0.06, 0, 0.12, 0.14, 0xd9342b); }
    else if (p.kind === 'ammo') { b(0.46, 0.22, 0.3, 0, 0.11, 0, 0x3b6b3f); b(0.48, 0.04, 0.32, 0, 0.24, 0, 0x2a4a2d); b(0.2, 0.08, 0.02, 0, 0.14, 0.16, 0xe8c25a); }
    else if (p.kind === 'breaker') { b(0.6, 0.8, 0.14, 0, 1.3, 0, 0x6d7279); b(0.5, 0.7, 0.04, 0, 1.3, 0.08, 0x3a3f45); b(0.08, 0.18, 0.05, 0, 1.35, 0.11, 0xd9342b); b(0.08, 0.18, 0.05, 0.14, 1.3, 0.11, 0x58c26a); }
    else { b(0.34, 0.2, 0.14, 0, 0.1, 0, 0x2b2e33); b(0.1, 0.1, 0.02, -0.08, 0.1, 0.08, 0x8a8f96); b(0.01, 0.2, 0.01, 0.12, 0.3, 0, 0x8a8f96); }
    g.position.set(p.x, p.y, p.z);
    if (p.kind === 'breaker' && p.rot) g.rotation.y = p.rot;
    const lab = labelSprite(t[0], t[1]);
    lab.scale.set(1.6, 0.4, 1);
    lab.position.set(0, p.kind === 'breaker' ? 2.0 : 0.75, 0);
    g.add(lab);
    this.group.add(g);
    this.props.push({ ...p, text: t[2], used: false, group: g });
  }

  addRamp(x0, x1, z0, z1, h0, h1, mat) {
    this.ramps.push({ x0, x1, z0, z1, h0, h1 });
    const N = 14;
    for (let i = 0; i < N; i++) {
      const xa = x0 + (x1 - x0) * i / N, xb = x0 + (x1 - x0) * (i + 1) / N;
      const top = h0 + (h1 - h0) * ((i + 0.5) / N);
      this.addBox(xa, xb, Math.min(0, top - 0.05), Math.max(top, 0.05), z0, z1, mat, { collide: false });
    }
  }

  rampAt(x, z) {
    for (const r of this.ramps) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r;
    return null;
  }

  groundHeight(x, z, y) {
    let best = -Infinity;
    const lim = y + 0.6;
    for (const s of this.surfaces) {
      if (s.h <= lim && s.h > best && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) best = s.h;
    }
    for (const r of this.ramps) {
      if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
        const h = r.h0 + (r.h1 - r.h0) * ((x - r.x0) / (r.x1 - r.x0));
        if (h <= lim && h > best) best = h;
      }
    }
    return best === -Infinity ? 0 : best;
  }

  resolve(e) {
    const r = e.radius;
    for (let pass = 0; pass < 3; pass++) {
      for (const c of this.colliders) {
        if (!c.active) continue;
        if (e.pos.y + 1.7 <= c.minY || e.pos.y + 0.3 >= c.maxY) continue;
        const cx = Math.max(c.minX, Math.min(e.pos.x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(e.pos.z, c.maxZ));
        const dx = e.pos.x - cx, dz = e.pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2), push = r - d;
          e.pos.x += dx / d * push;
          e.pos.z += dz / d * push;
        } else {
          const l = e.pos.x - c.minX, rr = c.maxX - e.pos.x, t = e.pos.z - c.minZ, b = c.maxZ - e.pos.z;
          const m = Math.min(l, rr, t, b);
          if (m === l) e.pos.x = c.minX - r;
          else if (m === rr) e.pos.x = c.maxX + r;
          else if (m === t) e.pos.z = c.minZ - r;
          else e.pos.z = c.maxZ + r;
        }
      }
    }
    const b = this.bounds;
    e.pos.x = Math.max(b.minX, Math.min(b.maxX, e.pos.x));
    e.pos.z = Math.max(b.minZ, Math.min(b.maxZ, e.pos.z));
  }

  // Déplace une entité {pos, radius}; renvoie la distance réellement parcourue
  move(e, dx, dz) {
    const ox = e.pos.x, oz = e.pos.z;
    e.pos.x += dx; e.pos.z += dz;
    this.resolve(e);
    return Math.hypot(e.pos.x - ox, e.pos.z - oz);
  }

  // Gravité, marches, rampes
  settle(e, dt) {
    if (e.vy === undefined) e.vy = 0;
    const g = this.groundHeight(e.pos.x, e.pos.z, e.pos.y);
    if (e.pos.y < g) { e.pos.y = g; if (e.vy < 0) e.vy = 0; }
    if (e.vy > 0) {
      e.pos.y += e.vy * dt;
      e.vy -= GRAVITY * dt;
      e.grounded = false;
      return;
    }
    const diff = e.pos.y - g;
    if (diff <= 0.35) { e.pos.y = g; e.vy = 0; e.grounded = true; }
    else {
      e.vy -= GRAVITY * dt;
      e.pos.y += e.vy * dt;
      if (e.pos.y <= g) { e.pos.y = g; e.vy = 0; e.grounded = true; } else e.grounded = false;
    }
  }

  jump(e, power = 6.2) {
    if (e.grounded) { e.vy = power; e.grounded = false; }
  }

  inSafeZone(x, z) {
    const s = this.safeZone;
    return !!s && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1;
  }

  roomAt(x, z, y) {
    if (y > (this.levels - 1) * FH + 1.2) return null;   // sur un toit
    const lvl = this.levelOf(y);
    for (const r of this.rooms) {
      if (r.level === lvl && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r;
    }
    return null;
  }

  // Premier obstacle sur un segment (fraction 0..1) - utilisé par la caméra 3e personne
  firstHit(ax, ay, az, bx, by, bz) {
    const rf = this.roof;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / 0.15));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t;
      for (const c of this.colliders) {
        if (!c.active || c.kind === 'furniture' || c.kind === 'tree') continue;
        if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ && y >= c.minY && y <= c.maxY) return (i - 1) / n;
      }
      if (y > rf.y + 0.1 && y < rf.y + 0.35 && x >= rf.x0 && x <= rf.x1 && z >= rf.z0 && z <= rf.z1) return (i - 1) / n;
    }
    return 1;
  }

  update(dt) { for (const d of this.doors) d.update(dt); }

  dispose() {
    this.group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of arr) { if (m.map) m.map.dispose(); m.dispose(); }
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Aides communes aux cartes
// ---------------------------------------------------------------------------
function addGround(w, color, cx, cz, floorBox) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), lam(color));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.02, cz); ground.receiveShadow = true;
  w.group.add(ground);
  w.addBox(floorBox.x0, floorBox.x1, -0.3, 0, floorBox.z0, floorBox.z1, lam(0x8a8780), { collide: false });
  w.surfaces.push({ x0: -80, x1: 120, z0: -80, z1: 120, h: 0 });
}

function addRoomFloors(w) {
  for (const r of w.rooms) {
    if (r.noFloor) continue;
    const y = r.level * FH;
    w.addBox(r.x0 + 0.05, r.x1 - 0.05, y, y + 0.03, r.z0 + 0.05, r.z1 - 0.05, lam(r.color), { collide: false, cast: false });
  }
}

function addSafeZone(w, x0, x1, z0, z1) {
  w.safeZone = { x0, x1, z0, z1 };
  const sz = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshBasicMaterial({ color: 0x2fa84a, transparent: true, opacity: 0.35 }));
  sz.rotation.x = -Math.PI / 2; sz.position.set((x0 + x1) / 2, 0.04, (z0 + z1) / 2);
  w.group.add(sz);
  const lab = labelSprite('ZONE SÛRE', '#7dff95');
  lab.position.set((x0 + x1) / 2, 2.8, (z0 + z1) / 2);
  w.group.add(lab);
}

function addSupply(w, x, z) {
  w.supply = { x, z };
  w.addBox(x - 0.5, x + 0.5, 0, 0.8, z - 0.35, z + 0.35, lam(0x3b6b3f), { kind: 'furniture' });
  w.addBox(x - 0.08, x + 0.08, 0.8, 0.84, z - 0.36, z + 0.36, lam(0xeeeeee), { collide: false, cast: false });
  w.addBox(x - 0.36, x + 0.36, 0.8, 0.84, z - 0.08, z + 0.08, lam(0xeeeeee), { collide: false, cast: false });
  const lab = labelSprite('MATÉRIEL', '#ffe08a');
  lab.scale.set(2.4, 0.6, 1);
  lab.position.set(x, 1.5, z);
  w.group.add(lab);
}

// Toit praticable : dalle + parapet (on y monte par escalade)
function addRoofDeck(w) {
  const r = w.roof, top = r.y + 0.25, t = 0.3, ph = 1.6;
  w.surfaces.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, h: top });
  const mat = lam(0x55585e);
  w.addBox(r.x0, r.x1, top, top + ph, r.z0, r.z0 + t, mat, { kind: 'wall' });
  w.addBox(r.x0, r.x1, top, top + ph, r.z1 - t, r.z1, mat, { kind: 'wall' });
  w.addBox(r.x0, r.x0 + t, top, top + ph, r.z0, r.z1, mat, { kind: 'wall' });
  w.addBox(r.x1 - t, r.x1, top, top + ph, r.z0, r.z1, mat, { kind: 'wall' });
}

function addRoof(w, mat) {
  const r = w.roof;
  w.addBox(r.x0, r.x1, r.y, r.y + 0.25, r.z0, r.z1, mat, { collide: false });
}

// ---------------------------------------------------------------------------
// CARTE 1 : MAISON (2 étages, 20 x 18 m)
// ---------------------------------------------------------------------------
export function buildHouse() {
  const w = new World();
  w.levels = 2;
  const M = {
    out: lam(0xd8cdb9), inn: lam(0xe9e4da), slab: lam(0xb59a78), roof: lam(0x6b3b32),
    wood: lam(0x9a6b3f), dark: lam(0x2c3036), black: lam(0x0c0d0f), sofa: lam(0x4a6a8a),
    bed: lam(0xa04a4a), white: lam(0xeeeeee), counter: lam(0xc9ccd0), stair: lam(0x8a7f72),
    trunk: lam(0x5a3d26), leaf: lam(0x2f5a34),
    glass: lam(0x9fd4ff, { transparent: true, opacity: 0.35 })
  };
  addGround(w, 0x4f6b44, 10, 9, { x0: 0, x1: 20, z0: 0, z1: 18 });

  const R = (id, name, level, x0, x1, z0, z1, color, noFloor = false) => w.rooms.push({ id, name, level, x0, x1, z0, z1, color, noFloor });
  R('salon', 'Salon', 0, 0, 10, 0, 7, 0xa07850);
  R('cuisine', 'Cuisine', 0, 10, 20, 0, 7, 0xc8c4b8);
  R('couloir0', 'Couloir', 0, 0, 20, 7, 9, 0x8a7f72);
  R('salle', 'Salle à manger', 0, 0, 11, 9, 18, 0x9a7a55);
  R('escalier', 'Escalier', 0, 11, 20, 9, 18, 0x777777);
  R('chambre1', 'Chambre 1', 1, 0, 10, 0, 7, 0x7a8fa6);
  R('chambre2', 'Chambre 2', 1, 10, 20, 0, 7, 0x8a7a9a);
  R('couloir1', 'Couloir (étage)', 1, 0, 20, 7, 9, 0x9b8a72);
  R('chambre3', 'Chambre 3', 1, 0, 11, 9, 18, 0x8fa68a);
  R('palier', 'Palier', 1, 11, 20, 9, 18, 0x9b8a72, true);
  addRoomFloors(w);

  // dalle de l'étage (trou d'escalier x 12..17, z 10..13), débordant sous les murs extérieurs
  const slabs = [
    [-0.1, 20.1, -0.1, 10], [-0.1, 12, 10, 13], [17, 20.1, 10, 13], [-0.1, 20.1, 13, 18.1]
  ];
  for (const [x0, x1, z0, z1] of slabs) {
    w.addBox(x0, x1, FH - 0.2, FH, z0, z1, M.slab, { collide: false });
    w.surfaces.push({ x0, x1, z0, z1, h: FH });
  }
  addRoof(w, M.roof);

  // escalier + parois de la cage
  w.addRamp(12, 17, 10, 13, 0, FH, M.stair);
  w.addBox(12, 17, 0, 4.2, 9.9, 10.1, M.inn, { kind: 'wall', draw: true });
  w.addBox(12, 17, 0, 4.2, 13, 13.2, M.inn, { kind: 'wall', draw: true });
  w.addBox(11.9, 12.1, FH, 4.1, 10, 13, M.inn, { kind: 'wall', draw: true });

  // murs extérieurs (rez + étage)
  for (const lvl of [0, 1]) {
    const door = lvl === 0;
    w.wall('x', 0, 0, 20, lvl, [3, 7, 13, 17].map(c => ({ c, w: 1.4, type: 'window' })), M.out, M.glass);
    w.wall('x', 18, 0, 20, lvl, door
      ? [{ c: 5, w: 1.4, type: 'door' }, { c: 9, w: 1.4, type: 'window' }, { c: 14, w: 1.4, type: 'window' }, { c: 18, w: 1.4, type: 'window' }]
      : [{ c: 2, w: 1.4, type: 'window' }, { c: 6, w: 1.4, type: 'window' }, { c: 9, w: 1.4, type: 'window' }, { c: 14, w: 1.4, type: 'window' }, { c: 18, w: 1.4, type: 'window' }], M.out, M.glass);
    w.wall('z', 0, 0, 18, lvl, [{ c: 3.5, w: 1.4, type: 'window' }, { c: 13.5, w: 1.4, type: 'window' }], M.out, M.glass);
    w.wall('z', 20, 0, 18, lvl, door
      ? [{ c: 3.5, w: 1.4, type: 'window' }, { c: 15.5, w: 1.2, type: 'door' }]
      : [{ c: 3.5, w: 1.4, type: 'window' }, { c: 15.5, w: 1.4, type: 'window' }], M.out, M.glass);
  }

  // cloisons rez-de-chaussée
  w.wall('x', 7, 0, 20, 0, [{ c: 5, w: 1.1, type: 'door' }, { c: 15, w: 1.1, type: 'door' }], M.inn);
  w.wall('x', 9, 0, 20, 0, [{ c: 5, w: 1.1, type: 'door' }, { c: 11.6, w: 1.0, type: 'opening' }], M.inn);
  w.wall('z', 10, 0, 7, 0, [{ c: 3.5, w: 1.4, type: 'opening' }], M.inn);
  w.wall('z', 11, 9, 18, 0, [{ c: 11.5, w: 1.2, type: 'door' }], M.inn);
  // cloisons étage
  w.wall('x', 7, 0, 20, 1, [{ c: 5, w: 1.1, type: 'door' }, { c: 15, w: 1.1, type: 'door' }], M.inn);
  w.wall('x', 9, 0, 11, 1, [{ c: 5, w: 1.1, type: 'door' }], M.inn);
  w.wall('z', 10, 0, 7, 1, [], M.inn);
  w.wall('z', 11, 9, 18, 1, [], M.inn);

  const furn = (cx, cz, fw, fd, h, mat, level = 0, y0 = 0) => {
    const yb = level * FH + y0;
    w.addBox(cx - fw / 2, cx + fw / 2, yb, yb + h, cz - fd / 2, cz + fd / 2, mat, { kind: 'furniture' });
  };
  // salon
  furn(3, 6.2, 3, 0.9, 0.9, M.sofa);
  furn(3.5, 4, 1.4, 0.9, 0.45, M.wood);
  furn(5, 0.5, 2, 0.5, 0.6, M.dark);
  furn(5, 0.4, 1.4, 0.1, 0.8, M.black, 0, 0.6);
  furn(0.4, 2.5, 0.5, 2.2, 2.0, M.wood);
  // cuisine
  furn(15, 0.5, 8, 0.7, 0.9, M.counter);
  furn(14.5, 3.5, 3, 1, 0.9, M.counter);
  furn(19.4, 0.7, 1, 0.8, 1.9, M.white);
  // salle à manger
  furn(5, 13, 3.2, 1.4, 0.75, M.wood);
  for (const [x, z] of [[3.8, 11.8], [6.2, 11.8], [3.8, 14.2], [6.2, 14.2]]) furn(x, z, 0.5, 0.5, 0.9, M.wood);
  furn(0.5, 15.5, 0.5, 2, 1.8, M.wood);
  // étage
  furn(1.6, 1.5, 2.2, 2.2, 0.5, M.bed, 1);
  furn(8.5, 0.6, 3, 0.6, 2.0, M.wood, 1);
  furn(17.7, 1.6, 3.2, 2.2, 0.5, M.bed, 1);
  furn(11, 3.5, 0.6, 2.5, 2.0, M.wood, 1);
  furn(9, 13.5, 2.4, 2.2, 0.5, M.bed, 1);
  furn(0.6, 15, 0.6, 3, 2.0, M.wood, 1);
  furn(5, 17.4, 2, 0.7, 0.75, M.wood, 1);

  for (const [x, z] of [[-4, 3], [-3, 14], [24, 6], [25, 15], [12, -4], [-2, 24], [24, 24], [8, 29]]) {
    w.addBox(x - 0.25, x + 0.25, 0, 2, z - 0.25, z + 0.25, M.trunk, { kind: 'tree' });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.5, 7), M.leaf);
    cone.position.set(x, 3.2, z); cone.castShadow = true;
    w.group.add(cone);
  }

  addSafeZone(w, 11, 19, 19.5, 25);
  addSupply(w, 8, 22.5);

  // 3 lumières par niveau de qualité (moyen = 3, élevé = 6, bas = 0)
  w.addLight(5, 2.4, 3.5, 1); w.addLight(15, 5.4, 3.5, 1); w.addLight(5, 2.4, 13.5, 1);
  w.addLight(15, 2.4, 3.5, 2); w.addLight(10, 5.4, 8, 2); w.addLight(5, 5.4, 13.5, 2);

  w.spawn = { x: 5, y: 0, z: 21.5, yaw: 0 };
  for (const p of [['intel', 18, 3, 5], ['intel', 1.25, 0, 16.8], ['intel', 19.29, 0, 1.69], ['medkit', 1, 0, 8], ['ammo', 6, 3, 1.5], ['breaker', 19.3, 0, 8, -Math.PI / 2], ['lure', 8.5, 0, 1]]) {
    w.addProp({ kind: p[0], x: p[1], y: p[2], z: p[3], rot: p[4] });
  }
  w.addTraversal({ kind: 'climb', name: 'Escalader la façade ouest', a: { x: -1.1, y: 0, z: 8 }, b: { x: 1.3, y: 3, z: 8 }, bidir: true, speed: 2.2, vis: { x: -0.1, z: 8, axis: 'x' } });
  w.addTraversal({ kind: 'zip', name: 'Tyrolienne vers la zone sûre', a: { x: 8.5, y: 3, z: 16.8 }, b: { x: 15, y: 0, z: 22.5 }, speed: 7 });
  return w;
}

// ---------------------------------------------------------------------------
// CARTE 2 : BANQUE (1 niveau, 30 x 20 m)
// ---------------------------------------------------------------------------
export function buildBank() {
  const w = new World();
  w.sky = { bg: 0x9fc0de, fog: 0x9fc0de, fogNear: 60, fogFar: 150, hemi: 1.1, sun: 1.1 };
  w.footprint = { x0: 0, x1: 30, z0: 0, z1: 20 };
  w.bounds = { minX: -12, maxX: 42, minZ: -12, maxZ: 36 };
  w.navBounds = { x0: -8, x1: 40, z0: -8, z1: 34 };
  w.roof = { y: FH, x0: -0.3, x1: 30.3, z0: -0.3, z1: 20.3 };
  w.minimap = { x0: -1, z0: -1, w: 32, h: 30 };
  const M = {
    out: lam(0xcfc7b8), inn: lam(0xeae6dc), roof: lam(0x5a5f66), wood: lam(0x7a5233),
    counter: lam(0x8c6a45), metal: lam(0x7d868f), dark: lam(0x2c3036), seat: lam(0x375a7a),
    plant: lam(0x2f6b3a), table: lam(0x9a6b3f), column: lam(0xd8d2c4),
    glass: lam(0x9fd4ff, { transparent: true, opacity: 0.35 })
  };
  addGround(w, 0x6f7276, 15, 10, { x0: 0, x1: 30, z0: 0, z1: 20 });

  const R = (id, name, x0, x1, z0, z1, color) => w.rooms.push({ id, name, level: 0, x0, x1, z0, z1, color });
  R('hall', 'Hall principal', 0, 20, 10, 20, 0xb8b0a0);
  R('guichets', 'Guichets', 0, 20, 4, 10, 0x9aa5ad);
  R('bureau1', 'Bureau 1', 0, 7, 0, 4, 0xa98f6a);
  R('bureau2', 'Bureau 2', 7, 13, 0, 4, 0xa98f6a);
  R('coffres', 'Salle des coffres', 13, 20, 0, 4, 0x6c747c);
  R('reunion', 'Salle de réunion', 20, 30, 0, 8, 0x7a8fa6);
  R('personnel', 'Salle du personnel', 20, 30, 8, 14, 0x8fa68a);
  R('archives', 'Archives', 20, 30, 14, 20, 0x9b8a72);
  addRoomFloors(w);
  addRoof(w, M.roof);

  // murs extérieurs
  w.wall('x', 0, 0, 30, 0, [], M.out, M.glass);
  w.wall('x', 20, 0, 30, 0, [
    { c: 4, w: 2.0, type: 'window' }, { c: 8, w: 2.0, type: 'window' },
    { c: 13.45, w: 1.1, type: 'door' }, { c: 14.55, w: 1.1, type: 'door' },
    { c: 18, w: 2.0, type: 'window' }], M.out, M.glass);
  w.wall('z', 0, 0, 20, 0, [{ c: 8, w: 2.0, type: 'window' }, { c: 15, w: 2.0, type: 'window' }], M.out, M.glass);
  w.wall('z', 30, 0, 20, 0, [{ c: 11, w: 1.2, type: 'door' }], M.out, M.glass);
  // cloisons
  w.wall('x', 4, 0, 20, 0, [{ c: 3.5, w: 1.1, type: 'door' }, { c: 10, w: 1.1, type: 'door' }, { c: 16.5, w: 1.1, type: 'door' }], M.inn);
  w.wall('z', 7, 0, 4, 0, [], M.inn);
  w.wall('z', 13, 0, 4, 0, [], M.inn);
  w.wall('z', 20, 0, 20, 0, [{ c: 6, w: 1.1, type: 'door' }, { c: 12, w: 1.1, type: 'door' }, { c: 17, w: 1.1, type: 'door' }], M.inn);
  w.wall('x', 8, 20, 30, 0, [], M.inn);
  w.wall('x', 14, 20, 30, 0, [], M.inn);

  const furn = (cx, cz, fw, fd, h, mat, y0 = 0) => w.addBox(cx - fw / 2, cx + fw / 2, y0, y0 + h, cz - fd / 2, cz + fd / 2, mat, { kind: 'furniture' });
  // guichets (comptoirs séparés par un passage de 2 m)
  furn(4.5, 10.5, 9, 1, 1.0, M.counter);
  furn(15.5, 10.5, 9, 1, 1.0, M.counter);
  furn(4.5, 7.2, 6, 0.8, 0.8, M.wood);
  furn(15.5, 7.2, 6, 0.8, 0.8, M.wood);
  // colonnes et mobilier du hall
  for (const [x, z] of [[5, 14], [10, 14]]) w.addBox(x - 0.4, x + 0.4, 0, FH, z - 0.4, z + 0.4, M.column, { kind: 'wall' });
  furn(3, 18, 3, 0.7, 0.5, M.seat);
  furn(18, 17.5, 2.4, 0.7, 0.5, M.seat);
  furn(1, 12, 0.6, 0.6, 1.2, M.plant);
  furn(19, 12.5, 0.6, 0.6, 1.2, M.plant);
  // bureaux et coffres
  furn(3.5, 1.0, 2.2, 0.8, 0.8, M.wood);
  furn(10, 1.0, 2.2, 0.8, 0.8, M.wood);
  furn(17, 0.6, 5, 0.8, 1.6, M.metal);
  // salles de l'aile est
  furn(25, 4, 5, 2, 0.8, M.table);
  furn(24, 11, 2, 1.2, 0.8, M.table);
  furn(24, 15.5, 6, 0.8, 2.0, M.metal);
  furn(24, 18.5, 6, 0.8, 2.0, M.metal);

  addSafeZone(w, 21, 29, 22, 28);
  addSupply(w, 19, 24);

  w.addLight(10, 2.5, 15, 1, 0xfff0d0, 30, 14); w.addLight(10, 2.5, 7, 1, 0xfff0d0, 28, 12); w.addLight(25, 2.5, 10, 1, 0xfff0d0, 26, 12);
  w.addLight(3, 2.5, 15, 2, 0xfff0d0, 24, 11); w.addLight(17, 2.5, 15, 2, 0xfff0d0, 24, 11); w.addLight(16, 2.5, 2, 2, 0xdfe8ff, 20, 9);

  w.spawn = { x: 14, y: 0, z: 24, yaw: 0 };
  for (const p of [['intel', 3, 2], ['intel', 28, 2], ['intel', 27.5, 18.5], ['medkit', 2, 9.5], ['ammo', 14, 9.5], ['lure', 22, 6], ['breaker', 29.4, 10, -Math.PI / 2]]) {
    w.addProp({ kind: p[0], x: p[1], y: 0, z: p[2], rot: p[3] });
  }
  addRoofDeck(w);
  w.addTraversal({ kind: 'climb', name: 'Escalader vers le toit', a: { x: 31.2, y: 0, z: 10 }, b: { x: 28.8, y: 3.25, z: 10 }, bidir: true, speed: 2.2, vis: { x: 30.35, z: 10, axis: 'x' } });
  w.addTraversal({ kind: 'rappel', name: 'Descendre en rappel (couloir)', a: { x: 10, y: 3.25, z: 11 }, b: { x: 10, y: 0, z: 12.5 }, speed: 3.5 });
  w.addTraversal({ kind: 'zip', name: 'Tyrolienne vers la zone sûre', a: { x: 23, y: 3.25, z: 18.6 }, b: { x: 25, y: 0, z: 24.5 }, speed: 7 });
  return w;
}

// ---------------------------------------------------------------------------
// CARTE 3 : ENTREPÔT (1 niveau, 36 x 24 m, nuit)
// ---------------------------------------------------------------------------
export function buildWarehouse() {
  const w = new World();
  w.wallH = 4.5;
  w.sky = { bg: 0x0b0f1a, fog: 0x0b0f1a, fogNear: 30, fogFar: 90, hemi: 0.7, sun: 0.25 };
  w.footprint = { x0: 0, x1: 36, z0: 0, z1: 24 };
  w.bounds = { minX: -12, maxX: 48, minZ: -12, maxZ: 40 };
  w.navBounds = { x0: -8, x1: 44, z0: -8, z1: 36 };
  w.roof = { y: 4.5, x0: -0.3, x1: 36.3, z0: -0.3, z1: 24.3 };
  w.minimap = { x0: -1, z0: -1, w: 38, h: 33 };
  const M = {
    out: lam(0x9a9fa6), inn: lam(0xb9bcc0), roof: lam(0x3f444b), shelf: lam(0x4a6a8a),
    crate: lam(0x9a7a4a), crate2: lam(0x6b4a2e), metal: lam(0x7d868f), desk: lam(0x8a6a45),
    glass: lam(0x9fd4ff, { transparent: true, opacity: 0.35 })
  };
  addGround(w, 0x3b3f44, 18, 12, { x0: 0, x1: 36, z0: 0, z1: 24 });

  const R = (id, name, x0, x1, z0, z1, color) => w.rooms.push({ id, name, level: 0, x0, x1, z0, z1, color });
  R('hall', 'Entrepôt principal', 0, 36, 8, 24, 0x8a8d90);
  R('bureau1', 'Bureau 1', 0, 9, 0, 8, 0xa98f6a);
  R('bureau2', 'Bureau 2', 9, 18, 0, 8, 0xa98f6a);
  R('repos', 'Salle de repos', 18, 26, 0, 8, 0x8fa68a);
  R('atelier', 'Atelier', 26, 36, 0, 8, 0x7a8088);
  addRoomFloors(w);
  addRoof(w, M.roof);

  w.wall('x', 0, 0, 36, 0, [{ c: 31, w: 1.2, type: 'door' }], M.out, M.glass);
  w.wall('x', 24, 0, 36, 0, [{ c: 6, w: 1.2, type: 'door' }, { c: 18, w: 4, type: 'opening' }, { c: 30, w: 1.2, type: 'door' }], M.out, M.glass);
  w.wall('z', 0, 0, 24, 0, [{ c: 16, w: 1.2, type: 'door' }], M.out, M.glass);
  w.wall('z', 36, 0, 24, 0, [{ c: 14, w: 1.2, type: 'door' }], M.out, M.glass);
  w.wall('x', 8, 0, 36, 0, [{ c: 4.5, w: 1.1, type: 'door' }, { c: 13.5, w: 1.1, type: 'door' }, { c: 22, w: 1.1, type: 'door' }, { c: 31, w: 1.1, type: 'door' }], M.inn);
  w.wall('z', 9, 0, 8, 0, [], M.inn);
  w.wall('z', 18, 0, 8, 0, [], M.inn);
  w.wall('z', 26, 0, 8, 0, [], M.inn);

  const furn = (cx, cz, fw, fd, h, mat) => w.addBox(cx - fw / 2, cx + fw / 2, 0, h, cz - fd / 2, cz + fd / 2, mat, { kind: 'furniture' });
  // rayonnages : trois rangées, allée centrale x 13..23 et allées latérales
  for (const z of [12.2, 16.2, 20.2]) {
    furn(8, z, 10, 0.8, 2.4, M.shelf);
    furn(28, z, 10, 0.8, 2.4, M.shelf);
  }
  // caisses
  furn(15.5, 14, 1.6, 1.6, 1.6, M.crate);
  furn(21, 18.5, 1.6, 1.6, 1.6, M.crate2);
  furn(34.5, 21, 1.5, 1.5, 1.5, M.crate);
  furn(33.8, 10, 1.5, 1.5, 1.5, M.crate2);
  // bureaux, repos, atelier
  furn(4.5, 1.0, 3, 0.9, 0.8, M.desk);
  furn(13.5, 1.0, 3, 0.9, 0.8, M.desk);
  furn(22, 1.0, 3, 0.9, 0.8, M.desk);
  furn(31, 1.2, 5, 1, 1.0, M.metal);

  addSafeZone(w, 26, 34, 26, 31);
  addSupply(w, 24, 27.5);

  w.addLight(18, 4, 16, 1, 0xdfe8ff, 60, 22); w.addLight(8, 4, 17, 1, 0xdfe8ff, 50, 20); w.addLight(28, 4, 17, 1, 0xdfe8ff, 50, 20);
  w.addLight(18, 4, 10, 2, 0xdfe8ff, 45, 18); w.addLight(8, 4, 10, 2, 0xdfe8ff, 40, 16); w.addLight(28, 4, 10, 2, 0xdfe8ff, 40, 16);

  w.spawn = { x: 18, y: 0, z: 28, yaw: 0 };
  for (const p of [['intel', 2, 1.5], ['intel', 14, 2], ['intel', 33.1, 2.23], ['medkit', 2, 20], ['ammo', 34, 12], ['lure', 22, 3], ['breaker', 35.4, 22.25, -Math.PI / 2]]) {
    w.addProp({ kind: p[0], x: p[1], y: 0, z: p[2], rot: p[3] });
  }
  addRoofDeck(w);
  w.addTraversal({ kind: 'climb', name: 'Escalader vers le toit', a: { x: -1.2, y: 0, z: 12 }, b: { x: 1.2, y: 4.75, z: 12 }, bidir: true, speed: 2.2, vis: { x: -0.1, z: 12, axis: 'x' } });
  w.addTraversal({ kind: 'rappel', name: 'Descendre en rappel (grande salle)', a: { x: 10, y: 4.75, z: 12.5 }, b: { x: 10, y: 0, z: 14 }, speed: 3.5 });
  w.addTraversal({ kind: 'zip', name: 'Tyrolienne vers la zone sûre', a: { x: 30, y: 4.75, z: 22.6 }, b: { x: 30, y: 0, z: 28.5 }, speed: 7 });
  return w;
}

// ---------------------------------------------------------------------------
// CARTE 4 : HÔTEL (1 niveau, 40 x 26 m, jour)
// ---------------------------------------------------------------------------
export function buildHotel() {
  const w = new World();
  w.wallH = 3.5;
  w.sky = { bg: 0x9fc3e6, fog: 0xa9c8e6, fogNear: 40, fogFar: 120, hemi: 0.95, sun: 0.9 };
  w.footprint = { x0: 0, x1: 40, z0: 0, z1: 26 };
  w.bounds = { minX: -12, maxX: 52, minZ: -12, maxZ: 40 };
  w.navBounds = { x0: -8, x1: 48, z0: -8, z1: 38 };
  w.roof = { y: 3.5, x0: -0.3, x1: 40.3, z0: -0.3, z1: 26.3 };
  w.minimap = { x0: -1, z0: -1, w: 42, h: 36 };
  const M = {
    out: lam(0xd9c9a8), inn: lam(0xefe8da), roof: lam(0x6a5a4a), bed: lam(0xc8d4e6), wood: lam(0x7a5636),
    sofa: lam(0x8a3b3b), steel: lam(0xaab2ba), desk: lam(0x6b4a2e), plant: lam(0x3f7a45),
    glass: lam(0x9fd4ff, { transparent: true, opacity: 0.35 })
  };
  addGround(w, 0x6d8f5a, 20, 13, { x0: 0, x1: 40, z0: 0, z1: 26 });
  const R = (id, name, x0, x1, z0, z1, color) => w.rooms.push({ id, name, level: 0, x0, x1, z0, z1, color });
  R('c101', 'Chambre 101', 0, 8, 0, 8, 0xb7a58a); R('c102', 'Chambre 102', 8, 16, 0, 8, 0xa5b79a);
  R('c103', 'Chambre 103', 16, 24, 0, 8, 0x9aa5b7); R('suite', 'Suite présidentielle', 24, 40, 0, 8, 0xc4a86a);
  R('couloir', 'Couloir', 0, 40, 8, 12, 0x8f8a80);
  R('resto', 'Restaurant', 0, 14, 12, 26, 0xb08a6a); R('accueil', "Hall d'accueil", 14, 26, 12, 26, 0xc2b79a);
  R('cuisine', 'Cuisine', 26, 40, 12, 26, 0x9aa0a4);
  addRoomFloors(w);
  addRoof(w, M.roof);
  w.wall('x', 26, 0, 40, 0, [{ c: 6, w: 2, type: 'window' }, { c: 20, w: 1.2, type: 'door' }, { c: 33, w: 2, type: 'window' }], M.out, M.glass);
  w.wall('x', 0, 0, 40, 0, [{ c: 4, w: 1.6, type: 'window' }, { c: 12, w: 1.6, type: 'window' }, { c: 20, w: 1.6, type: 'window' }, { c: 32, w: 1.2, type: 'door' }], M.out, M.glass);
  w.wall('z', 0, 0, 26, 0, [{ c: 4, w: 1.6, type: 'window' }, { c: 10, w: 1.2, type: 'door' }, { c: 16, w: 1.6, type: 'window' }], M.out, M.glass);
  w.wall('z', 40, 0, 26, 0, [{ c: 4, w: 1.6, type: 'window' }, { c: 10, w: 1.2, type: 'door' }, { c: 18, w: 1.6, type: 'window' }], M.out, M.glass);
  w.wall('x', 8, 0, 40, 0, [{ c: 4, w: 1.1, type: 'door' }, { c: 12, w: 1.1, type: 'door' }, { c: 20, w: 1.1, type: 'door' }, { c: 32, w: 1.1, type: 'door' }], M.inn);
  w.wall('x', 12, 0, 40, 0, [{ c: 7, w: 1.1, type: 'door' }, { c: 20, w: 3, type: 'opening' }, { c: 33, w: 1.1, type: 'door' }], M.inn);
  for (const x of [8, 16, 24]) w.wall('z', x, 0, 8, 0, [], M.inn);
  w.wall('z', 14, 12, 26, 0, [{ c: 19, w: 2.5, type: 'opening' }], M.inn);
  w.wall('z', 26, 12, 26, 0, [{ c: 19, w: 1.1, type: 'door' }], M.inn);

  const furn = (cx, cz, fw, fd, h, mat) => w.addBox(cx - fw / 2, cx + fw / 2, 0, h, cz - fd / 2, cz + fd / 2, mat, { kind: 'furniture' });
  furn(1.9, 3, 1.6, 2.2, 0.6, M.bed); furn(6.8, 2, 0.8, 2, 0.8, M.desk);
  furn(9.9, 3, 1.6, 2.2, 0.6, M.bed); furn(14.8, 2, 0.8, 2, 0.8, M.desk);
  furn(17.9, 3, 1.6, 2.2, 0.6, M.bed); furn(22.8, 2, 0.8, 2, 0.8, M.desk);
  furn(37, 2.8, 3, 2.2, 0.6, M.bed); furn(28, 6.9, 3, 1, 0.7, M.sofa); furn(31, 2.8, 1.4, 1.4, 0.75, M.wood);
  for (const [x, z] of [[4, 16], [9, 16], [4, 21], [9, 21]]) furn(x, z, 1.6, 1.6, 0.8, M.wood);
  furn(20, 22, 6, 1, 1.1, M.wood); furn(15.5, 14, 1, 1.4, 0.7, M.sofa); furn(24.6, 15, 1, 2.5, 0.7, M.sofa);
  furn(15.2, 24.8, 0.8, 0.8, 1.2, M.plant);
  furn(33, 16, 8, 1, 0.95, M.steel); furn(33, 21, 8, 1, 0.95, M.steel); furn(39.2, 14, 0.8, 2, 2, M.steel);

  addSafeZone(w, 6, 14, 29, 34);
  addSupply(w, 26, 28.5);
  w.addLight(4, 3, 4, 1, 0xfff0d0, 25, 10); w.addLight(12, 3, 4, 1, 0xfff0d0, 25, 10); w.addLight(20, 3, 4, 1, 0xfff0d0, 25, 10); w.addLight(32, 3, 4, 1, 0xfff0d0, 30, 14);
  w.addLight(10, 3, 10, 2, 0xfff0d0, 25, 12); w.addLight(30, 3, 10, 2, 0xfff0d0, 25, 12);
  w.addLight(7, 3, 19, 2, 0xfff0d0, 30, 13); w.addLight(20, 3, 19, 2, 0xfff0d0, 35, 14); w.addLight(33, 3, 19, 2, 0xe8f0ff, 30, 13);

  w.spawn = { x: 20, y: 0, z: 31, yaw: 0 };
  for (const p of [['intel', 7.3, 7.3], ['intel', 23.5, 7.3], ['intel', 39, 24.7], ['medkit', 1.2, 13.2], ['ammo', 14.8, 22], ['lure', 1.0, 11.4], ['breaker', 39.4, 22.25, -Math.PI / 2]]) {
    w.addProp({ kind: p[0], x: p[1], y: 0, z: p[2], rot: p[3] });
  }
  addRoofDeck(w);
  w.addTraversal({ kind: 'climb', name: 'Escalader vers le toit', a: { x: -1.2, y: 0, z: 22 }, b: { x: 1.2, y: 3.75, z: 22 }, bidir: true, speed: 2.2, vis: { x: -0.1, z: 22, axis: 'x' } });
  w.addTraversal({ kind: 'rappel', name: 'Descendre en rappel (couloir)', a: { x: 10, y: 3.75, z: 9 }, b: { x: 10, y: 0, z: 10 }, speed: 3.5 });
  w.addTraversal({ kind: 'zip', name: 'Tyrolienne vers la zone sûre', a: { x: 10, y: 3.75, z: 24.5 }, b: { x: 10, y: 0, z: 29.5 }, speed: 7 });
  return w;
}

// ---------------------------------------------------------------------------
// CARTE 5 : CENTRE COMMERCIAL (1 niveau, 50 x 30 m, soirée)
// ---------------------------------------------------------------------------
export function buildMall() {
  const w = new World();
  w.wallH = 4.5;
  w.sky = { bg: 0x3a3556, fog: 0x3a3556, fogNear: 35, fogFar: 100, hemi: 0.75, sun: 0.35 };
  w.footprint = { x0: 0, x1: 50, z0: 0, z1: 30 };
  w.bounds = { minX: -12, maxX: 62, minZ: -12, maxZ: 46 };
  w.navBounds = { x0: -8, x1: 58, z0: -8, z1: 44 };
  w.roof = { y: 4.5, x0: -0.3, x1: 50.3, z0: -0.3, z1: 30.3 };
  w.minimap = { x0: -1, z0: -1, w: 52, h: 42 };
  const M = {
    out: lam(0xb9b4c8), inn: lam(0xe4e0ec), roof: lam(0x3f3f4a), counter: lam(0x8a6a45), shelf: lam(0x4a6a8a),
    plant: lam(0x3f7a45), bench: lam(0x7a5636), kiosk: lam(0xc44a6a), metal: lam(0x9aa0aa),
    glass: lam(0x9fd4ff, { transparent: true, opacity: 0.35 })
  };
  addGround(w, 0x4a4a52, 25, 15, { x0: 0, x1: 50, z0: 0, z1: 30 });
  const R = (id, name, x0, x1, z0, z1, color) => w.rooms.push({ id, name, level: 0, x0, x1, z0, z1, color });
  R('s1', 'Boutique mode', 0, 10, 0, 10, 0xb08aa5); R('s2', 'Électronique', 10, 20, 0, 10, 0x8aa5b0);
  R('s3', 'Librairie', 20, 30, 0, 10, 0xb0a58a); R('s4', 'Jouets', 30, 40, 0, 10, 0xa5b08a); R('s5', 'Pharmacie', 40, 50, 0, 10, 0x9ab0a5);
  R('atrium', 'Atrium', 0, 50, 10, 20, 0xc4c0cc);
  R('s6', 'Café', 0, 14, 20, 30, 0xb09a7a); R('entree', 'Entrée principale', 14, 26, 20, 30, 0xc4c0cc); R('s7', 'Sport', 26, 50, 20, 30, 0x8a9ab0);
  addRoomFloors(w);
  addRoof(w, M.roof);
  w.wall('x', 30, 0, 50, 0, [{ c: 6, w: 2.4, type: 'window' }, { c: 20, w: 4, type: 'opening' }, { c: 36, w: 2.4, type: 'window' }, { c: 44, w: 2.4, type: 'window' }], M.out, M.glass);
  w.wall('x', 0, 0, 50, 0, [{ c: 45, w: 1.2, type: 'door' }, { c: 15, w: 2, type: 'window' }, { c: 35, w: 2, type: 'window' }], M.out, M.glass);
  w.wall('z', 0, 0, 30, 0, [{ c: 15, w: 1.2, type: 'door' }, { c: 25, w: 2, type: 'window' }], M.out, M.glass);
  w.wall('z', 50, 0, 30, 0, [{ c: 15, w: 1.2, type: 'door' }, { c: 25, w: 2, type: 'window' }], M.out, M.glass);
  w.wall('x', 10, 0, 50, 0, [5, 15, 25, 35, 45].map(c => ({ c, w: 1.1, type: 'door' })), M.inn);
  for (const x of [10, 20, 30, 40]) w.wall('z', x, 0, 10, 0, [], M.inn);
  w.wall('x', 20, 0, 14, 0, [{ c: 7, w: 1.1, type: 'door' }], M.inn);
  w.wall('x', 20, 26, 50, 0, [{ c: 38, w: 1.1, type: 'door' }], M.inn);
  w.wall('z', 14, 20, 30, 0, [], M.inn);
  w.wall('z', 26, 20, 30, 0, [], M.inn);

  const furn = (cx, cz, fw, fd, h, mat) => w.addBox(cx - fw / 2, cx + fw / 2, 0, h, cz - fd / 2, cz + fd / 2, mat, { kind: 'furniture' });
  // boutiques : comptoir + rayonnage
  for (let i = 0; i < 5; i++) { const x = i * 10; furn(x + 5, 1, 7, 0.8, 1.1, M.shelf); furn(x + 3.2, 6, 3, 0.9, 1.0, M.counter); }
  // atrium : kiosque central, bacs à plantes, bancs
  furn(25, 15, 3, 3, 1.2, M.kiosk);
  for (const [x, z] of [[12, 12], [38, 12], [12, 18], [38, 18]]) furn(x, z, 1.2, 1.2, 1.1, M.plant);
  furn(18, 11.3, 3, 0.6, 0.5, M.bench); furn(32, 18.7, 3, 0.6, 0.5, M.bench);
  // café, sport
  for (const [x, z] of [[3, 24], [7, 28], [11, 24]]) furn(x, z, 1.4, 1.4, 0.8, M.counter);
  furn(7, 21.4, 6, 0.8, 1.0, M.counter);
  for (const z of [23.5, 27.5]) furn(38, z, 10, 0.8, 2.2, M.shelf);
  furn(45.5, 25.5, 1.5, 1.5, 1.4, M.metal);

  addSafeZone(w, 32, 44, 33, 38);
  addSupply(w, 30, 32.5);
  for (const [x, z] of [[8, 5], [18, 5], [28, 5], [38, 5], [46, 5]]) w.addLight(x, 4, z, 1, 0xfff0d8, 35, 13);
  for (const [x, z] of [[8, 15], [25, 12], [42, 15], [25, 18]]) w.addLight(x, 4, z, 2, 0xfff0d8, 45, 18);
  for (const [x, z] of [[7, 25], [20, 25], [38, 25]]) w.addLight(x, 4, z, 2, 0xfff0d8, 35, 15);

  w.spawn = { x: 25, y: 0, z: 36, yaw: 0 };
  for (const p of [['intel', 1.4, 8.6], ['intel', 28.6, 8.6], ['intel', 48.5, 28.6], ['medkit', 1.5, 13], ['ammo', 24.5, 28.5], ['lure', 36, 14], ['breaker', 49.4, 6, -Math.PI / 2]]) {
    w.addProp({ kind: p[0], x: p[1], y: 0, z: p[2], rot: p[3] });
  }
  addRoofDeck(w);
  w.addTraversal({ kind: 'climb', name: 'Escalader vers le toit', a: { x: -1.2, y: 0, z: 25 }, b: { x: 1.2, y: 4.75, z: 25 }, bidir: true, speed: 2.2, vis: { x: -0.1, z: 25, axis: 'x' } });
  w.addTraversal({ kind: 'rappel', name: "Descendre en rappel (atrium)", a: { x: 15, y: 4.75, z: 13.5 }, b: { x: 15, y: 0, z: 15 }, speed: 3.5 });
  w.addTraversal({ kind: 'zip', name: 'Tyrolienne vers la zone sûre', a: { x: 38, y: 4.75, z: 28 }, b: { x: 38, y: 0, z: 33.5 }, speed: 7 });
  return w;
}

export const MAPS = { house: buildHouse, bank: buildBank, warehouse: buildWarehouse, hotel: buildHotel, mall: buildMall };
