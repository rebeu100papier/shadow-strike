// Habillage réaliste des cartes : textures, rue, véhicules, immeubles, mobilier de détail.
import * as THREE from 'three';

let TEX = null;
function canvasTex(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function grain(g, n, a, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * a})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, size, size);
  }
}
function textures() {
  if (TEX) return TEX;
  TEX = {
    plaster: canvasTex(g => { grain(g, 2500, 0.1, 3); }),
    brick: canvasTex(g => {
      g.fillStyle = '#b9b4ae'; g.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 8; r++) for (let k = -1; k < 4; k++) {
        const v = 210 + Math.random() * 45 | 0;
        g.fillStyle = `rgb(${v},${v - 8},${v - 14})`;
        g.fillRect(k * 64 + (r % 2) * 32 + 2, r * 32 + 2, 60, 28);
      }
      grain(g, 1800, 0.18);
    }),
    tile: canvasTex(g => {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const v = 225 + Math.random() * 30 | 0;
        g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 64, j * 64, 64, 64);
      }
      grain(g, 900, 0.12);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let i = 0; i < 4; i++) { g.fillRect(i * 64, 0, 2, 256); g.fillRect(0, i * 64, 256, 2); }
    }),
    wood: canvasTex(g => {
      for (let r = 0; r < 8; r++) {
        const v = 205 + Math.random() * 50 | 0;
        g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, r * 32, 256, 32);
        g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(0, r * 32, 256, 2); g.fillRect(Math.random() * 250, r * 32, 2, 32);
        g.fillStyle = 'rgba(0,0,0,0.08)';
        for (let k = 0; k < 6; k++) g.fillRect(Math.random() * 200, r * 32 + 4 + Math.random() * 24, 30 + Math.random() * 60, 1);
      }
    }),
    asphalt: canvasTex(g => { g.fillStyle = '#ddd'; g.fillRect(0, 0, 256, 256); grain(g, 7000, 0.4); }),
    metal: canvasTex(g => {
      for (let x = 0; x < 256; x += 32) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x, 0, 4, 256); g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(x + 4, 0, 10, 256); }
      grain(g, 900, 0.2);
    })
  };
  return TEX;
}

// Répète la texture selon la taille réelle de la boîte (1 motif tous les `m` mètres)
function worldUV(geo, w, h, d, m) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    uv.setXY(k, uv.getX(k) * dims[f][0] / m, uv.getY(k) * dims[f][1] / m);
  }
  uv.needsUpdate = true;
}

function texturize(w, mapId) {
  const T = textures(), cache = new Map();
  const mat = (base, name) => {
    const key = base.uuid + name;
    if (!cache.has(key)) { const c = base.clone(); c.map = T[name]; cache.set(key, c); }
    return cache.get(key);
  };
  const f = w.footprint;
  for (const o of w.group.children) {
    if (!o.isMesh || !o.material || o.material.transparent) continue;
    const p = o.geometry.parameters;
    if (o.geometry.type === 'PlaneGeometry' && p.width > 100) {
      const t = T.asphalt.clone(); t.repeat.set(70, 70); t.needsUpdate = true;
      o.material = o.material.clone(); o.material.map = t;
      continue;
    }
    if (o.geometry.type !== 'BoxGeometry') continue;
    const { width: bw, height: bh, depth: bd } = p;
    const x = o.position.x, z = o.position.z;
    const outer = Math.abs(x - f.x0) < 0.15 || Math.abs(x - f.x1) < 0.15 || Math.abs(z - f.z0) < 0.15 || Math.abs(z - f.z1) < 0.15;
    let name = null, size = 2;
    if (bh <= 0.05 && bw > 1.5 && bd > 1.5) { name = mapId === 'house' ? 'wood' : mapId === 'warehouse' ? 'asphalt' : 'tile'; size = 2.4; }
    else if (bh > 0.9 && Math.min(bw, bd) <= 0.22 && Math.max(bw, bd) > 0.25) { name = outer ? (mapId === 'warehouse' ? 'metal' : 'brick') : 'plaster'; }
    else if (bh <= 0.35 && bw > 8 && bd > 8) { name = 'tile'; size = 4.8; }   // dalle / plafond
    else if (bw > 0.5 && bh > 0.4) { name = bh >= 1.5 ? 'metal' : 'wood'; size = 1.2; }
    if (!name) continue;
    worldUV(o.geometry, bw, bh, bd, size);
    const base = o.material;
    o.material = mat(base, name);
    if (outer && (name === 'brick' || name === 'metal') && bh > 0.9 && Math.min(bw, bd) <= 0.22) {
      // la face tournée vers l'intérieur est en plâtre
      const alongX = bw > bd;
      const inward = alongX ? (z < (f.z0 + f.z1) / 2 ? 4 : 5) : (x < (f.x0 + f.x1) / 2 ? 0 : 1);
      const faces = Array(6).fill(o.material);
      faces[inward] = mat(base, 'plaster');
      o.material = faces;
    }
  }
}

// --- objets -------------------------------------------------------------------------------
const mats = new Map(), geos = new Map();
const lam = c => mats.get(c) || mats.set(c, new THREE.MeshLambertMaterial({ color: c })).get(c);
const glow = c => mats.get('g' + c) || mats.set('g' + c, new THREE.MeshBasicMaterial({ color: c })).get('g' + c);
function box(parent, w, h, d, x, y, z, m) {
  const k = `${w},${h},${d}`;
  if (!geos.has(k)) geos.set(k, new THREE.BoxGeometry(w, h, d));
  const o = new THREE.Mesh(geos.get(k), m);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
const solid = (w, x0, x1, z0, z1, h) => w.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: 0, maxY: h, active: true, kind: 'furniture', draw: false });

function car(w, x, z, rot, color, type) {
  const g = new THREE.Group();
  const van = type === 'van';
  box(g, 1.9, 0.6, 4.2, 0, 0.65, 0, lam(color));
  box(g, 1.8, van ? 1.1 : 0.6, van ? 3.0 : 2.1, 0, van ? 1.5 : 1.25, van ? 0.55 : 0.25, lam(color));
  box(g, 1.82, 0.4, van ? 0.9 : 1.7, 0, van ? 1.65 : 1.28, van ? -0.45 : 0.25, lam(0x17222e));
  for (const sx of [-0.95, 0.95]) for (const sz of [-1.35, 1.35]) box(g, 0.28, 0.68, 0.68, sx, 0.34, sz, lam(0x0d0d0f));
  for (const sx of [-0.65, 0.65]) { box(g, 0.35, 0.18, 0.05, sx, 0.72, -2.12, glow(0xfff2c0)); box(g, 0.35, 0.18, 0.05, sx, 0.72, 2.12, glow(0xb01818)); }
  if (type === 'police') {
    box(g, 1.92, 0.45, 1.3, 0, 0.68, 0.2, lam(0xf2f4f8));
    const red = box(g, 0.55, 0.16, 0.3, -0.32, 1.65, 0.25, glow(0xff2020));
    const blue = box(g, 0.55, 0.16, 0.3, 0.32, 1.65, 0.25, glow(0x2060ff));
    w.beacons.push([red, blue]);
  }
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const side = Math.abs(Math.sin(rot)) > 0.7;
  const hx = side ? 2.1 : 0.95, hz = side ? 0.95 : 2.1;
  solid(w, x - hx, x + hx, z - hz, z + hz, 1.4);
}

function tower(w, x, z, bw, bd, h, color, night) {
  box(w.group, bw, h, bd, x, h / 2, z, lam(color));
  box(w.group, bw + 0.4, 0.4, bd + 0.4, x, h + 0.2, z, lam(0x33363c));
  for (let y = 2; y < h - 1; y += 2.6) {
    const lit = night && Math.random() < 0.5;
    const m = lit ? glow(0xffd98a) : glow(night ? 0x1a2233 : 0x3d5a78);
    box(w.group, bw * 0.86, 1.2, bd + 0.06, x, y, z, m);
    box(w.group, bw + 0.06, 1.2, bd * 0.86, x, y, z, m);
    for (let k = -bw * 0.43; k <= bw * 0.43; k += 1.6) box(w.group, 0.25, 1.22, bd + 0.1, x + k, y, z, lam(color));
    for (let k = -bd * 0.43; k <= bd * 0.43; k += 1.6) box(w.group, bw + 0.1, 1.22, 0.25, x, y, z + k, lam(color));
  }
}

function street(w, night) {
  const f = w.footprint, b = w.bounds;
  const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2, len = f.x1 - f.x0 + 50;
  // trottoir autour du bâtiment
  const walk = lam(0xa7a49d);
  box(w.group, f.x1 - f.x0 + 4, 0.02, 2, cx, 0.0, f.z0 - 1, walk);
  box(w.group, f.x1 - f.x0 + 4, 0.02, 2, cx, 0.0, f.z1 + 1, walk);
  box(w.group, 2, 0.02, f.z1 - f.z0, f.x0 - 1, 0.0, cz, walk);
  box(w.group, 2, 0.02, f.z1 - f.z0, f.x1 + 1, 0.0, cz, walk);
  // rue derrière la zone d'arrivée
  const rz = b.maxZ - 3;
  box(w.group, len, 0.02, 6, cx, 0.005, rz, lam(0x2b2d31));
  for (let x = cx - len / 2; x < cx + len / 2; x += 3) box(w.group, 1.5, 0.02, 0.16, x, 0.02, rz, glow(0xd8d4b0));
  // lampadaires
  for (let x = f.x0 - 6; x <= f.x1 + 6; x += 12) {
    const z = rz - 3.6;
    box(w.group, 0.14, 4.4, 0.14, x, 2.2, z, lam(0x2c3036));
    box(w.group, 0.12, 0.12, 1.1, x, 4.4, z + 0.5, lam(0x2c3036));
    box(w.group, 0.34, 0.12, 0.5, x, 4.32, z + 1.0, glow(night ? 0xffdf9a : 0xcfd3d6));
    solid(w, x - 0.12, x + 0.12, z - 0.12, z + 0.12, 3);
  }
  // arbres sur les côtés
  for (let z = f.z0 + 1; z <= f.z1 + 6; z += 7) for (const x of [f.x0 - 5.5, f.x1 + 5.5]) {
    if (!clear(w, x, z, 2)) continue;
    box(w.group, 0.3, 2, 0.3, x, 1, z, lam(0x5a4030));
    box(w.group, 1.7, 1.2, 1.7, x, 2.5, z, lam(0x2f5d34));
    box(w.group, 1.1, 0.8, 1.1, x, 3.4, z, lam(0x376b3b));
    solid(w, x - 0.2, x + 0.2, z - 0.2, z + 0.2, 2);
  }
  // immeubles tout autour, hors de la zone jouable
  const colors = [0x8c8178, 0x6f7885, 0x9a8d77, 0x7b6660, 0x7e848a];
  let i = 0;
  const put = (x, z) => tower(w, x, z, 8 + (i % 3) * 2, 8, 8 + (i * 7) % 13, colors[i++ % colors.length], night);
  for (let x = b.minX; x <= b.maxX; x += 13) { put(x, b.minZ - 7); put(x, b.maxZ + 7); }
  for (let z = b.minZ + 6; z <= b.maxZ - 6; z += 13) { put(b.minX - 7, z); put(b.maxX + 7, z); }
}

// Zone libre : pas de départ, d'arrivée, d'ennemi ni de corde à proximité
function clear(w, x, z, r) {
  const sz = w.safeZone;
  if (sz && x > sz.x0 - r && x < sz.x1 + r && z > sz.z0 - r && z < sz.z1 + r) return false;
  if (Math.hypot(x - w.spawn.x, z - w.spawn.z) < r + 5) return false;
  if (w.supply && Math.hypot(x - w.supply.x, z - w.supply.z) < r + 1) return false;
  for (const t of w.traversals) for (const p of [t.a, t.b]) if (Math.hypot(x - p.x, z - p.z) < r + 1) return false;
  for (const k of w.colliders) if (k.minY < 1.5 && x > k.minX - r && x < k.maxX + r && z > k.minZ - r && z < k.maxZ + r) return false;
  return true;
}

function interior(w) {
  const lamp = glow(0xfff6d8);
  for (const r of w.rooms) {
    const y = r.level * 3, rw = r.x1 - r.x0, rd = r.z1 - r.z0;
    if (rw < 2 || rd < 2) continue;
    // néons au plafond
    for (let x = r.x0 + rw / (Math.ceil(rw / 6) * 2); x < r.x1; x += rw / Math.ceil(rw / 6))
      for (let z = r.z0 + rd / (Math.ceil(rd / 5) * 2); z < r.z1; z += rd / Math.ceil(rd / 5)) box(w.group, 1.3, 0.04, 0.3, x, y + 2.76, z, lamp);
    // plinthes
    const base = lam(0x4a4038);
    for (const z of [r.z0 + 0.13, r.z1 - 0.13]) for (let x = r.x0 + 0.5; x < r.x1 - 0.4; x += 1) if (wallAt(w, x, z + (z < r.z0 + 1 ? -0.13 : 0.13), y)) box(w.group, 1, 0.12, 0.04, x, y + 0.07, z, base);
    // cadres aux murs
    for (let x = r.x0 + 1.5; x < r.x1 - 1; x += 3.5) {
      if (!wallAt(w, x - 0.5, r.z0, y) || !wallAt(w, x + 0.5, r.z0, y)) continue;
      box(w.group, 0.9, 0.65, 0.05, x, y + 1.65, r.z0 + 0.13, lam(0x2a2018));
      box(w.group, 0.76, 0.51, 0.02, x, y + 1.65, r.z0 + 0.165, lam([0x5d7f9e, 0xa8744f, 0x6f8c60, 0xcdbf9c][(x | 0) % 4]));
    }
  }
  // objets posés sur les tables et comptoirs
  for (const k of w.colliders) {
    const h = k.maxY - k.minY;
    if (k.kind !== 'furniture' || h < 0.7 || h > 1.05) continue;
    const wide = k.maxX - k.minX, z = (k.minZ + k.maxZ) / 2;
    if (wide < 1.4) continue;
    for (let x = k.minX + 0.6; x < k.maxX - 0.4; x += 1.8) {
      box(w.group, 0.55, 0.34, 0.04, x, k.maxY + 0.27, z - 0.1, lam(0x15171b));
      box(w.group, 0.5, 0.29, 0.01, x, k.maxY + 0.27, z - 0.075, glow(0x5f93c4));
      box(w.group, 0.06, 0.12, 0.04, x, k.maxY + 0.06, z - 0.1, lam(0x15171b));
      box(w.group, 0.45, 0.02, 0.16, x, k.maxY + 0.01, z + 0.15, lam(0x2a2d33));
      box(w.group, 0.22, 0.015, 0.3, x + 0.55, k.maxY + 0.008, z + 0.05, lam(0xf1efe6));
      box(w.group, 0.08, 0.1, 0.08, x - 0.45, k.maxY + 0.05, z + 0.1, lam(0xb5483f));
    }
  }
}
const wallAt = (w, x, z, y) => w.colliders.some(k => k.kind === 'wall' && k.minY <= y + 0.1 && k.maxY > y + 2 && x >= k.minX - 0.05 && x <= k.maxX + 0.05 && z >= k.minZ - 0.12 && z <= k.maxZ + 0.12);

export function decorate(w, mapId, heist = false) {
  w.beacons = [];
  texturize(w, mapId);
  const night = w.sky.hemi < 1.05;
  interior(w);
  street(w, night);
  // véhicules autour de la zone d'arrivée (jamais dessus)
  const sz = w.safeZone, f = w.footprint;
  if (sz) {
    const spots = [[sz.x0 - 3, sz.z1 + 2.5, Math.PI / 2], [sz.x1 + 3, sz.z1 + 2.5, Math.PI / 2], [f.x0 - 4, f.z1 + 7, 0], [f.x1 + 4, f.z1 + 7, 0], [f.x0 + 3, f.z1 + 10, Math.PI / 2]];
    spots.forEach(([x, z, rot], i) => {
      if (!clear(w, x, z, 2.2)) return;
      if (heist) car(w, x, z, rot, 0x10244f, 'police');
      else car(w, x, z, rot, [0x10244f, 0x10244f, 0x8a1f1f, 0x3a4048, 0xd8d8d8][i], i < 2 ? 'police' : 'car');
    });
    if (heist) car(w, sz.x1 + 1.3, (sz.z0 + sz.z1) / 2, 0, 0x24272b, 'van');
  }
  // gyrophares
  const update = w.update.bind(w);
  w.update = dt => {
    update(dt);
    const on = (performance.now() / 280 | 0) % 2 === 0;
    for (const [r, b] of w.beacons) { r.visible = on; b.visible = !on; }
  };
}
