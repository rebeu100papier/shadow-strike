// Agrandit les anciennes cartes : aile nord sur deux niveaux + étage au-dessus du bâtiment.
import * as THREE from 'three';
import { World } from './maps.js';

const lam = c => new THREE.MeshLambertMaterial({ color: c });
export const DEPTH = 14;   // profondeur de l'aile ajoutée (vers le nord, z négatif)

// Supprime ou raccourcit tout ce qui dépasse la dalle de l'étage (anciens toits, murs hauts)
function trim(w) {
  for (const m of [...w.group.children]) {
    if (!m.isMesh || m.geometry.type !== 'BoxGeometry') continue;
    const h = m.geometry.parameters.height, lo = m.position.y - h / 2, hi = lo + h;
    if (hi <= 2.85) continue;
    if (lo >= 2.7) { w.group.remove(m); continue; }
    m.scale.y = (2.8 - lo) / h;
    m.position.y = (lo + 2.8) / 2;
  }
  w.colliders = w.colliders.filter(c => c.minY < 2.7);
  for (const c of w.colliders) if (c.maxY > 2.85) c.maxY = 2.8;
  w.surfaces = w.surfaces.filter(s => s.h < 2.7);
}

// Perce un passage de largeur `width` dans le mur z = 0 au niveau donné
function cut(w, x, level, width = 1.8) {
  const a = x - width / 2, b = x + width / 2, y0 = level * 3, y1 = y0 + 2.2;
  for (const c of [...w.colliders]) {
    if ((c.kind !== 'wall' && c.kind !== 'glass') || c.minZ > 0.11 || c.maxZ < -0.11 || c.maxZ - c.minZ > 0.3) continue;
    if (c.maxX <= a || c.minX >= b || c.maxY <= y0 + 0.05 || c.minY >= y1) continue;
    const mesh = w.group.children.find(m => m.isMesh && Math.abs(m.position.x - (c.minX + c.maxX) / 2) < 0.01 &&
      Math.abs(m.position.z - (c.minZ + c.maxZ) / 2) < 0.01 && Math.abs(m.position.y - (c.minY + c.maxY) / 2) < 0.06);
    if (mesh) w.group.remove(mesh);
    w.colliders.splice(w.colliders.indexOf(c), 1);
    for (const [s0, s1] of [[c.minX, a], [b, c.maxX]]) {
      if (s1 - s0 > 0.05 && mesh) w.addBox(s0, s1, c.minY, c.maxY, c.minZ, c.maxZ, mesh.material, { kind: c.kind, draw: c.draw });
    }
  }
}

export function enlarge(build) {
  return () => {
    // les anciennes cordes menaient à l'ancien toit : on ne les construit pas
    const add = World.prototype.addTraversal;
    World.prototype.addTraversal = () => {};
    let w;
    try { w = build(); } finally { World.prototype.addTraversal = add; }
    const two = w.levels === 2;
    const f = w.footprint, W = f.x1, D = f.z1;
    if (!two) trim(w);
    else for (const m of [...w.group.children]) if (m.isMesh && m.geometry.type === 'BoxGeometry' && m.position.y - m.geometry.parameters.height / 2 >= 5.99) w.group.remove(m);
    w.levels = 2; w.wallH = 3;
    const M = { out: lam(0xb7ada0), inn: lam(0xe6e2d8), slab: lam(0x8d877c), roof: lam(0x4a4e55), stair: lam(0x77716a), wood: lam(0x7a5636),
      glass: new THREE.MeshLambertMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.35 }) };
    const slab = (x0, x1, z0, z1) => { w.addBox(x0, x1, 2.8, 3, z0, z1, M.slab, { collide: false }); w.surfaces.push({ x0, x1, z0, z1, h: 3 }); };
    const N = -DEPTH;
    // sol de l'aile
    w.addBox(0, W, -0.25, 0.01, N, 0, lam(0x8a8780), { collide: false });
    // dalle de l'aile, percée au-dessus de l'escalier (x 1..6, z N+1..N+3.6)
    slab(-0.1, W + 0.1, N + 3.6, 0); slab(-0.1, 1, N - 0.1, N + 3.6); slab(6, W + 0.1, N - 0.1, N + 3.6); slab(1, 6, N - 0.1, N + 1);
    if (!two) slab(-0.1, W + 0.1, 0, D + 0.1);
    w.ramps.push({ x0: 1, x1: 6, z0: N + 1, z1: N + 3.6, h0: 0, h1: 3 });
    for (let i = 0; i < 14; i++) w.addBox(1 + i * 5 / 14, 1 + (i + 1) * 5 / 14, 0, 3 * (i + 0.5) / 14, N + 1, N + 3.6, M.stair, { collide: false });
    for (const z of [N + 0.9, N + 3.7]) w.addBox(1, 6, 0, 4, z - 0.08, z + 0.08, M.inn, { kind: 'wall', draw: true });
    w.addBox(0.9, 1.1, 3, 4, N + 1, N + 3.6, M.inn, { kind: 'wall', draw: true });

    const win = (from, to) => { const out = []; for (let c = from; c < to - 2; c += 6) out.push({ c, w: 1.6, type: 'window' }); return out; };
    for (const l of [0, 1]) {
      w.wall('x', N, 0, W, l, win(9, W), M.out, M.glass);
      w.wall('z', 0, N, 0, l, [{ c: N + 8, w: 1.6, type: 'window' }], M.out, M.glass);
      w.wall('z', W, N, 0, l, l ? [] : [{ c: N + 5.2, w: 1.3, type: 'door' }], M.out, M.glass);
      // couloir (z N+4..N+6) et salles
      const n = Math.max(3, Math.round(W / 9)), rw = W / n;
      w.wall('x', N + 6, 0, W, l, Array.from({ length: n }, (_, i) => ({ c: rw * i + rw / 2, w: 1.3, type: 'door' })), M.inn);
      for (let i = 1; i < n; i++) w.wall('z', rw * i, N + 6, 0, l, [], M.inn);
      for (let i = 0; i < n; i++) {
        const x0 = rw * i, x1 = x0 + rw;
        w.rooms.push({ id: `aile${l}_${i}`, name: l ? 'Bureau' : 'Réserve', level: l, x0, x1, z0: N + 6, z1: 0, color: l ? 0x8a6a48 : 0x77716a });
        w.addBox(x0 + 0.05, x1 - 0.05, l * 3, l * 3 + 0.03, N + 6, -0.05, lam(l ? 0x8a6a48 : 0x77716a), { collide: false, cast: false });
        w.addBox(x0 + 0.5, x0 + 2.5, l * 3, l * 3 + 0.8, N + 9, N + 10, M.wood, { kind: 'furniture' });
      }
      w.rooms.push({ id: 'ailec' + l, name: 'Couloir', level: l, x0: 6.5, x1: W, z0: N, z1: N + 6, color: 0x6f6a62 });
      w.addLight(W * 0.3, l * 3 + 2.5, N + 6.5, 2, 0xfff0d0, 22, 12); w.addLight(W * 0.7, l * 3 + 2.5, N + 6.5, 1, 0xfff0d0, 22, 12);
    }
    // passages entre l'ancien bâtiment et l'aile
    cut(w, W * 0.3, 0); cut(w, W * 0.72, 0);
    if (two) { cut(w, W * 0.3, 1); }
    else {
      // étage au-dessus de l'ancien bâtiment : couloir central et grandes salles
      w.wall('x', D, 0, W, 1, win(4, W), M.out, M.glass);
      w.wall('z', 0, 0, D, 1, win(4, D), M.out, M.glass);
      w.wall('z', W, 0, D, 1, win(4, D), M.out, M.glass);
      const mid = D / 2, n = 3, rw = W / n;
      w.wall('x', 0, 0, W, 1, [{ c: W * 0.3, w: 1.8, type: 'opening' }, { c: W * 0.72, w: 1.8, type: 'opening' }], M.inn);
      for (const [z, z0, z1] of [[mid - 1.2, 0, mid - 1.2], [mid + 1.2, mid + 1.2, D]]) {
        w.wall('x', z, 0, W, 1, Array.from({ length: n }, (_, i) => ({ c: rw * i + rw / 2 + (i === 1 ? 1.5 : 0), w: 1.3, type: 'door' })), M.inn);
        for (let i = 1; i < n; i++) w.wall('z', rw * i, z0, z1, 1, [], M.inn);
        for (let i = 0; i < n; i++) {
          w.rooms.push({ id: `et${z0}_${i}`, name: 'Bureau', level: 1, x0: rw * i, x1: rw * (i + 1), z0, z1, color: 0x7a8fa6 });
          w.addBox(rw * i + 0.05, rw * (i + 1) - 0.05, 3, 3.03, z0 + 0.05, z1 - 0.05, lam(0x7a8fa6), { collide: false, cast: false });
          w.addBox(rw * i + 1, rw * i + 3, 3, 3.8, (z0 + z1) / 2 - 0.5, (z0 + z1) / 2 + 0.5, M.wood, { kind: 'furniture' });
        }
        w.addLight(W / 2, 5.5, (z0 + z1) / 2, 2, 0xfff0d0, 24, 14);
      }
    }
    // toit
    w.addBox(-0.3, W + 0.3, 6, 6.25, N - 0.3, D + 0.3, M.roof, { collide: false });
    w.roof = { y: 6, x0: -0.3, x1: W + 0.3, z0: N - 0.3, z1: D + 0.3 };
    f.z0 = N;
    w.bounds.minZ -= DEPTH; w.navBounds.z0 -= DEPTH;
    w.minimap.z0 -= DEPTH; w.minimap.h += DEPTH;
    return w;
  };
}

// Occupants des nouvelles zones : suspects et un civil de plus par carte
export function populate(def, W, D) {
  const N = -DEPTH, e = (x, z, level, weapon, extra = {}) => ({ x, z, level, weapon, variant: (x | 0) % 3, ...extra });
  def.enemies.push(
    e(W * 0.5, N + 5, 0, 'pistol', { route: [[8, N + 5, 0], [W - 4, N + 5, 0]] }),
    e(W * 0.5, N + 5, 1, 'smg', { route: [[8, N + 5, 1], [W - 4, N + 5, 1]] }),
    e(W * 0.85, N + 11, 1, 'rifle', { min: 'normal' }));
  if (def.map !== 'house') def.enemies.push(e(W * 0.5, D / 2, 1, 'pistol'));
  def.hostages.push({ name: 'Alex', x: W * 0.62, z: N + 11, level: 1, variant: 1 });
}
