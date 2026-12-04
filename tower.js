// Tour à 3 étages : carte, missions, hélicoptère.
import * as THREE from 'three';
import { World, FH } from './maps.js';

const lam = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, ...extra });
const ROOF = FH * 3 + 0.25;

export function buildTower() {
  const w = new World();
  w.levels = 3;
  w.sky = { bg: 0x1b2540, fog: 0x1b2540, fogNear: 55, fogFar: 150, hemi: 1, sun: 0.9 };
  w.footprint = { x0: 0, x1: 28, z0: 0, z1: 20 };
  w.bounds = { minX: -12, maxX: 40, minZ: -12, maxZ: 38 };
  w.navBounds = { x0: -6, x1: 34, z0: -6, z1: 34 };
  w.roof = { y: FH * 3, x0: -0.3, x1: 28.3, z0: -0.3, z1: 20.3 };
  w.minimap = { x0: -1, z0: -1, w: 30, h: 32 };
  const M = {
    out: lam(0x9aa6b4), inn: lam(0xe4e1da), slab: lam(0x8d877c), roof: lam(0x4a4e55), stair: lam(0x77716a),
    wood: lam(0x8a6038), sofa: lam(0x3d5570), metal: lam(0x7d868f), glass: lam(0x9fd4ff, { transparent: true, opacity: 0.35 })
  };
  const box = (x0, x1, y0, y1, z0, z1, mat, o) => w.addBox(x0, x1, y0, y1, z0, z1, mat, o);
  box(-40, 70, -0.3, -0.02, -40, 70, lam(0x55585e), { collide: false });
  w.surfaces.push({ x0: -80, x1: 120, z0: -80, z1: 120, h: 0 });

  const names = [['Réception', 'Café', 'Sécurité'], ['Bureaux ouest', 'Salle de réunion', 'Serveurs'], ['Direction', 'Salle du conseil', 'Archives']];
  for (let l = 0; l < 3; l++) {
    const R = (id, name, x0, x1, z0, z1, color) => w.rooms.push({ id: id + l, name, level: l, x0, x1, z0, z1, color });
    R('a', names[l][0], 0, 11, 0, 9, [0xb8b0a0, 0x7a8fa6, 0x8a5a48][l]);
    R('b', names[l][1], 11, 20, 0, 9, [0x9a7a55, 0x8fa68a, 0x6a5a7a][l]);
    R('c', names[l][2], 0, 28, 11, 20, [0x9aa5ad, 0x6c747c, 0x9b8a72][l]);
    w.rooms.push({ id: 'h' + l, name: 'Couloir', level: l, x0: 0, x1: 28, z0: 9, z1: 11, color: 0x6f6a62 });
    const y = l * FH;
    for (const r of w.rooms.filter(r => r.level === l)) box(r.x0 + 0.05, r.x1 - 0.05, y, y + 0.03, r.z0 + 0.05, r.z1 - 0.05, lam(r.color), { collide: false, cast: false });

    const win = list => list.map(c => ({ c, w: 1.8, type: 'window' }));
    w.wall('x', 0, 0, 28, l, win([3, 8, 15]), M.out, M.glass);
    w.wall('x', 20, 0, 28, l, l ? win([4, 9, 14, 19, 24]) : [{ c: 14, w: 1.6, type: 'door' }, ...win([4, 9, 20, 25])], M.out, M.glass);
    w.wall('z', 0, 0, 20, l, win([4, 15.5]), M.out, M.glass);
    w.wall('z', 28, 0, 20, l, l ? [{ c: 15.5, w: 1.4, type: 'opening' }] : [{ c: 10, w: 1.2, type: 'door' }], M.out, M.glass);
    w.wall('x', 9, 0, 20, l, [{ c: 5, w: 1.1, type: 'door' }, { c: 15, w: 1.1, type: 'door' }], M.inn);
    w.wall('x', 11, 0, 28, l, [{ c: 6, w: 1.1, type: 'door' }, { c: 18, w: 1.4, type: 'opening' }], M.inn);
    w.wall('z', 11, 0, 9, l, [], M.inn);
    w.wall('z', 20, 0, 9, l, [], M.inn);

    const furn = (cx, cz, fw, fd, h, mat) => box(cx - fw / 2, cx + fw / 2, y, y + h, cz - fd / 2, cz + fd / 2, mat, { kind: 'furniture' });
    furn(4, 3.5, 3, 1, 0.8, M.wood); furn(8, 6, 2, 0.9, 0.8, M.wood); furn(15.5, 4.5, 4, 1.6, 0.8, M.wood);
    furn(4, 15.5, 3, 0.9, 0.9, M.sofa); furn(11, 16, 3.5, 1, 0.8, M.wood); furn(22, 17, 4, 0.8, 1.9, M.metal);
    furn(1, 12.2, 0.7, 0.7, 1.2, lam(0x2f6b3b));
  }
  // dalles percées au-dessus des deux escaliers
  const slab = (x0, x1, z0, z1, h) => { box(x0, x1, h - 0.2, h, z0, z1, M.slab, { collide: false }); w.surfaces.push({ x0, x1, z0, z1, h }); };
  const holed = (h, z0h, z1h) => { slab(-0.1, 28.1, -0.1, z0h, h); slab(-0.1, 21, z0h, z1h, h); slab(26, 28.1, z0h, z1h, h); slab(-0.1, 28.1, z1h, 20.1, h); };
  holed(FH, 1, 3.6);       // escalier rez -> 1
  holed(FH * 2, 5.4, 8);   // escalier 1 -> 2
  const stair = (z0, z1, h0) => {
    w.ramps.push({ x0: 21, x1: 26, z0, z1, h0, h1: h0 + FH });
    for (let i = 0; i < 14; i++) box(21 + i * 5 / 14, 21 + (i + 1) * 5 / 14, h0, h0 + FH * (i + 0.5) / 14, z0, z1, M.stair, { collide: false });
    for (const z of [z0 - 0.1, z1 + 0.1]) box(21, 26, h0, h0 + FH + 1, z - 0.08, z + 0.08, M.inn, { kind: 'wall', draw: true });
  };
  stair(1, 3.6, 0);
  stair(5.4, 8, FH);
  // volumes fermés sous / au-dessus des escaliers (l'IA suit les rampes par leur emprise au sol)
  box(21, 26, 0, FH - 0.2, 5.4, 8, M.inn, { kind: 'wall', draw: true });
  box(21, 26, FH * 2, FH * 3, 1, 3.6, M.inn, { kind: 'wall', draw: true });
  box(w.roof.x0, w.roof.x1, FH * 3, ROOF, w.roof.z0, w.roof.z1, M.roof, { collide: false });
  w.surfaces.push({ x0: w.roof.x0, x1: w.roof.x1, z0: w.roof.z0, z1: w.roof.z1, h: ROOF });
  for (const [x0, x1, z0, z1] of [[0, 28, 0, 0.3], [0, 28, 19.7, 20], [0, 0.3, 0, 20], [27.7, 28, 0, 20]]) box(x0, x1, ROOF, ROOF + 1.1, z0, z1, M.roof, { kind: 'wall' });
  // héliport
  box(9, 17, ROOF, ROOF + 0.02, 6, 14, lam(0x2b2d31), { collide: false });
  for (const [x0, x1, z0, z1] of [[11.4, 12, 8, 12], [14, 14.6, 8, 12], [12, 14, 9.7, 10.3]]) box(x0, x1, ROOF, ROOF + 0.04, z0, z1, lam(0xe8c25a), { collide: false });

  w.safeZone = { x0: 10, x1: 18, z0: 24, z1: 30 };
  const sz = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshBasicMaterial({ color: 0x2fa84a, transparent: true, opacity: 0.35 }));
  sz.rotation.x = -Math.PI / 2; sz.position.set(14, 0.04, 27); w.group.add(sz);
  w.supply = { x: 7, z: 26 };
  box(6.5, 7.5, 0, 0.8, 25.65, 26.35, lam(0x3b6b3f), { kind: 'furniture' });

  for (let l = 0; l < 3; l++) for (const [x, z] of [[6, 4], [15, 15], [24, 15]]) w.addLight(x, l * FH + 2.5, z, l === 1 ? 1 : 2, 0xfff0d0, 24, 11);
  w.spawn = { x: 14, y: 0, z: 31, yaw: 0 };
  for (const [kind, x, y, z] of [['intel', 2, 6, 2], ['intel', 26, 3, 18], ['intel', 18, 0, 2], ['medkit', 1.5, 3, 10], ['ammo', 26, 6, 10], ['breaker', 27.4, 0, 18]]) w.addProp({ kind, x, y, z, rot: -Math.PI / 2 });

  // trappe du toit vers le dernier étage, et câbles de façade (on reste suspendu)
  w.addTraversal({ kind: 'rappel', name: 'Descendre par la trappe', a: { x: 4, y: ROOF, z: 10 }, b: { x: 4, y: FH * 2, z: 10 }, speed: 2.5 });
  w.addTraversal({ kind: 'cable', name: 'câble de façade (est)', a: { x: 27, y: ROOF, z: 15.5 }, b: { x: 28.55, y: 0, z: 15.5 }, speed: 2, inside: 26.8 });
  return w;
}

// --- hélicoptère ---------------------------------------------------------------------------
export function makeHeli() {
  const g = new THREE.Group();
  const part = (w, h, d, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(c)); m.position.set(x, y, z); g.add(m); return m; };
  part(2.2, 1.6, 4, 0, 0, 0, 0x1c2a3a); part(2, 0.9, 1.2, 0, 0.1, -2.4, 0x3d5a78); part(0.5, 0.5, 4.2, 0, 0.3, 4, 0x1c2a3a);
  part(0.12, 1.4, 0.7, 0, 0.9, 6, 0x1c2a3a);
  for (const x of [-1.1, 1.1]) { part(0.12, 0.12, 3.4, x, -1.3, 0, 0x111111); part(0.1, 0.5, 0.1, x * 0.9, -1.05, -1, 0x111111); part(0.1, 0.5, 0.1, x * 0.9, -1.05, 1, 0x111111); }
  const rotor = new THREE.Group();
  for (const rot of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(9, 0.06, 0.3), lam(0x0d0d0f)); b.rotation.y = rot; rotor.add(b); }
  rotor.position.y = 1.05; g.add(rotor);
  g.userData.rotor = rotor;
  return g;
}
