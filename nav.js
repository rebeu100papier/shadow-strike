import { FH } from './maps.js';

// Navigation : grille 0,25 m par niveau + liaisons d'escalier, chemin A*.
const R = 0.3;   // rayon de dégagement

export class Nav {
  constructor(world, cell = 0.25) {
    this.world = world;
    this.c = cell;
    const b = world.navBounds;
    this.x0 = b.x0; this.z0 = b.z0;
    this.nx = Math.ceil((b.x1 - b.x0) / cell);
    this.nz = Math.ceil((b.z1 - b.z0) / cell);
    this.N = this.nx * this.nz;
    this.levels = world.levels;
    this.walk = new Uint8Array(this.N * this.levels);
    this.links = new Map();
    this.build();
  }

  cellX(ix) { return this.x0 + (ix + 0.5) * this.c; }
  cellZ(iz) { return this.z0 + (iz + 0.5) * this.c; }
  idx(lvl, ix, iz) { return lvl * this.N + iz * this.nx + ix; }

  build() {
    const w = this.world;
    for (let lvl = 0; lvl < this.levels; lvl++) {
      const y = lvl * FH;
      // les portes sont considérées passables (les ennemis les ouvrent)
      const cols = w.colliders.filter(c => c.active && c.kind !== 'door' && y + 1.7 > c.minY && y + 0.3 < c.maxY);
      for (let iz = 0; iz < this.nz; iz++) {
        const z = this.cellZ(iz);
        for (let ix = 0; ix < this.nx; ix++) {
          const x = this.cellX(ix);
          let ok = true;
          for (const r of w.ramps) {
            if (x >= r.x0 - 0.2 && x <= r.x1 + 0.2 && z >= r.z0 - 0.2 && z <= r.z1 + 0.2) { ok = false; break; }
          }
          if (ok && lvl > 0 && w.groundHeight(x, z, y) < y - 0.01) ok = false;
          if (ok) {
            for (const c of cols) {
              const cx = Math.max(c.minX, Math.min(x, c.maxX));
              const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
              const dx = x - cx, dz = z - cz;
              if (dx * dx + dz * dz < R * R) { ok = false; break; }
            }
          }
          this.walk[lvl * this.N + iz * this.nx + ix] = ok ? 1 : 0;
        }
      }
    }
    // liaisons d'escalier (rampes orientées selon x)
    for (const r of w.ramps) {
      const l0 = w.levelOf(Math.min(r.h0, r.h1)), l1 = w.levelOf(Math.max(r.h0, r.h1));
      if (l0 === l1) continue;
      const zc = (r.z0 + r.z1) / 2;
      const up = r.h1 > r.h0;
      const lowX = up ? r.x0 - 0.5 : r.x1 + 0.5;
      const highX = up ? r.x1 + 0.5 : r.x0 - 0.5;
      const a = this.nearest(lowX, zc, l0, 12);
      const b = this.nearest(highX, zc, l1, 12);
      if (a < 0 || b < 0) continue;
      const cost = Math.abs(r.x1 - r.x0) * 1.5 + 2;
      this.addLink(a, b, cost);
      this.addLink(b, a, cost);
    }
  }

  addLink(a, b, cost) {
    if (!this.links.has(a)) this.links.set(a, []);
    this.links.get(a).push({ to: b, cost });
  }

  // Nœud praticable le plus proche (recherche en carré croissant)
  nearest(x, z, lvl, maxR = 20) {
    const ix0 = Math.floor((x - this.x0) / this.c), iz0 = Math.floor((z - this.z0) / this.c);
    for (let r = 0; r <= maxR; r++) {
      let best = -1, bd = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = ix0 + dx, iz = iz0 + dz;
          if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) continue;
          const id = this.idx(lvl, ix, iz);
          if (!this.walk[id]) continue;
          const d = (this.cellX(ix) - x) ** 2 + (this.cellZ(iz) - z) ** 2;
          if (d < bd) { bd = d; best = id; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  nodeXZ(id) {
    const lvl = Math.floor(id / this.N), r = id % this.N;
    const iz = Math.floor(r / this.nx), ix = r % this.nx;
    return { x: this.cellX(ix), z: this.cellZ(iz), lvl };
  }

  // Segment libre entre deux nœuds du même niveau
  clear(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const n = Math.ceil(Math.hypot(dx, dz) / 0.2);
    for (let i = 1; i < n; i++) {
      const x = a.x + dx * i / n, z = a.z + dz * i / n;
      const ix = Math.floor((x - this.x0) / this.c), iz = Math.floor((z - this.z0) / this.c);
      if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz || !this.walk[this.idx(a.lvl, ix, iz)]) return false;
    }
    return true;
  }

  // Chemin de (fx,fz,flvl) vers (tx,tz,tlvl) : liste de {x,z,lvl} ou null
  findPath(fx, fz, flvl, tx, tz, tlvl) {
    const s = this.nearest(fx, fz, flvl), g = this.nearest(tx, tz, tlvl);
    if (s < 0 || g < 0) return null;
    if (s === g) return [this.nodeXZ(g)];
    const total = this.N * this.levels;
    const gScore = new Float32Array(total).fill(Infinity);
    const from = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const goal = this.nodeXZ(g);
    const h = id => {
      const p = this.nodeXZ(id);
      const dx = Math.abs(p.x - goal.x), dz = Math.abs(p.z - goal.z);
      return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) + (p.lvl !== goal.lvl ? 3 : 0);
    };
    const heap = [];
    const push = (id, f) => {
      heap.push([f, id]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]]; i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    gScore[s] = 0;
    push(s, h(s));
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    const c = this.c;
    let found = false;
    while (heap.length) {
      const [, cur] = pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === g) { found = true; break; }
      const lvl = Math.floor(cur / this.N), r = cur % this.N;
      const iz = Math.floor(r / this.nx), ix = r - iz * this.nx;
      for (const [dx, dz, cost] of dirs) {
        const nx = ix + dx, nz = iz + dz;
        if (nx < 0 || nz < 0 || nx >= this.nx || nz >= this.nz) continue;
        const nid = lvl * this.N + nz * this.nx + nx;
        if (!this.walk[nid] || closed[nid]) continue;
        if (dx !== 0 && dz !== 0 && (!this.walk[lvl * this.N + iz * this.nx + nx] || !this.walk[lvl * this.N + nz * this.nx + ix])) continue;
        const ng = gScore[cur] + cost * c;
        if (ng < gScore[nid]) { gScore[nid] = ng; from[nid] = cur; push(nid, ng + h(nid)); }
      }
      const lk = this.links.get(cur);
      if (lk) for (const l of lk) {
        if (closed[l.to]) continue;
        const ng = gScore[cur] + l.cost;
        if (ng < gScore[l.to]) { gScore[l.to] = ng; from[l.to] = cur; push(l.to, ng + h(l.to)); }
      }
    }
    if (!found) return null;
    const ids = [];
    for (let n = g; n >= 0; n = from[n]) ids.push(n);
    ids.reverse();
    return this.smooth(ids.map(id => this.nodeXZ(id)));
  }

  smooth(pts) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      while (j + 1 < pts.length && pts[j + 1].lvl === pts[i].lvl && pts[j].lvl === pts[i].lvl && this.clear(pts[i], pts[j + 1])) j++;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
}
