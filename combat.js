// Utilitaires de tir : rayons contre le décor et contre les personnages.
import { FH } from './maps.js';

// Intersection rayon / boîte alignée (méthode des "slabs"). Renvoie t ou Infinity.
export function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let t0 = 0, t1 = Infinity;
  const slab = (o, d, mn, mx) => {
    if (Math.abs(d) < 1e-9) return o >= mn && o <= mx;
    let a = (mn - o) / d, c = (mx - o) / d;
    if (a > c) { const t = a; a = c; c = t; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    return t0 <= t1;
  };
  if (!slab(ox, dx, b.minX, b.maxX)) return Infinity;
  if (!slab(oy, dy, b.minY, b.maxY)) return Infinity;
  if (!slab(oz, dz, b.minZ, b.maxZ)) return Infinity;
  return t0;
}

// Intersection rayon / cylindre vertical (personnage). Renvoie t ou Infinity.
export function rayCyl(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, h, maxD) {
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return Infinity;
  const px = ox - cx, pz = oz - cz;
  const b = 2 * (px * dx + pz * dz);
  const c = px * px + pz * pz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return Infinity;
  const s = Math.sqrt(disc);
  let t = (-b - s) / (2 * a);
  if (t < 0) t = (-b + s) / (2 * a);
  if (t < 0 || t > maxD) return Infinity;
  const y = oy + dy * t;
  if (y < cy || y > cy + h) return Infinity;
  return t;
}

// Premier obstacle du décor sur le rayon (les vitres laissent passer la vue et les balles).
// Renvoie la distance (maxD si rien).
export function worldRay(world, ox, oy, oz, dx, dy, dz, maxD) {
  let best = maxD;
  for (const c of world.colliders) {
    if (!c.active || c.kind === 'glass') continue;
    const t = rayBox(ox, oy, oz, dx, dy, dz, c);
    if (t < best) best = t;
  }
  if (dy < -1e-6) {
    const fy = oy > FH - 0.5 ? FH : 0;
    const t = (fy - oy) / dy;
    if (t > 0 && t < best) best = t;
  }
  return best;
}

// Ligne de vue entre deux points 3D.
export function lineClear(world, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 0.01) return true;
  return worldRay(world, a.x, a.y, a.z, dx / d, dy / d, dz / d, d) >= d - 0.05;
}
