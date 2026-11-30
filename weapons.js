import * as THREE from 'three';

const lam = c => new THREE.MeshLambertMaterial({ color: c });
const bas = c => new THREE.MeshBasicMaterial({ color: c });
const gl = (c, sh = 60, sp = 0x555555) => new THREE.MeshPhongMaterial({ color: c, shininess: sh, specular: sp });

// Armes fictives. dmg = dégâts du joueur par projectile, edmg = dégâts infligés par un ennemi.
export const WEAPONS = {
  pistol: {
    id: 'pistol', name: 'P9 Vigil', type: 'Pistolet',
    desc: 'Arme de poing fiable. Précise, faible recul.',
    dmg: 34, interval: 0.26, auto: false, mag: 12, reserve: 60, reload: 1.3,
    spread: 0.022, spreadAim: 0.005, pellets: 1, range: 60, recoil: 0.012, noise: 24, edmg: 9, len: 0.3, accent: 0x6b7580,
    zoom: 0.15, bloom: 0.12
  },
  smg: {
    id: 'smg', name: 'M-Wasp', type: 'Pistolet-mitrailleur',
    desc: 'Cadence élevée, idéal dans les couloirs.',
    dmg: 17, interval: 0.07, auto: true, mag: 30, reserve: 120, reload: 1.7,
    spread: 0.045, spreadAim: 0.018, pellets: 1, range: 45, recoil: 0.010, noise: 26, edmg: 5, len: 0.42, accent: 0x8a6a3a,
    zoom: 0.2, bloom: 0.08
  },
  rifle: {
    id: 'rifle', name: 'AR-7 Talon', type: 'Fusil tactique',
    desc: 'Polyvalent et précis à longue portée.',
    dmg: 26, interval: 0.1, auto: true, mag: 30, reserve: 120, reload: 2.1,
    spread: 0.03, spreadAim: 0.007, pellets: 1, range: 90, recoil: 0.016, noise: 32, edmg: 7, len: 0.75, accent: 0x3f5a3f,
    zoom: 0.35, bloom: 0.09
  },
  dmr: {
    id: 'dmr', name: 'DR-9 Longshot', type: 'Fusil de précision',
    desc: 'Semi-automatique, très précis et puissant. Lunette (zoom fort).',
    dmg: 56, interval: 0.34, auto: false, mag: 10, reserve: 50, reload: 2.5,
    spread: 0.02, spreadAim: 0.0015, pellets: 1, range: 150, recoil: 0.03, noise: 36, edmg: 12, len: 0.9, accent: 0x2f3b4d,
    zoom: 0.6, bloom: 0.3
  },
  shotgun: {
    id: 'shotgun', name: 'SG-12 Breacher', type: 'Fusil à pompe',
    desc: 'Redoutable à courte portée.',
    dmg: 12, interval: 0.85, auto: false, mag: 6, reserve: 30, reload: 2.4,
    spread: 0.085, spreadAim: 0.06, pellets: 8, range: 28, recoil: 0.05, noise: 36, edmg: 16, len: 0.8, accent: 0x5a3b2a,
    zoom: 0.12, bloom: 0.3
  }
};
export const WEAPON_ORDER = ['pistol', 'smg', 'rifle', 'dmr', 'shotgun'];

// --- accessoires ---------------------------------------------------------------------------------------
export const ATT_SLOTS = [
  { id: 'optic', label: 'Optique' }, { id: 'muzzle', label: 'Bouche du canon' },
  { id: 'grip', label: 'Poignée' }, { id: 'mag', label: 'Chargeur' }, { id: 'skin', label: 'Couleur' }
];
export const ATT_LABELS = {
  none: 'Aucun', reddot: 'Point rouge', holo: 'Holographique', scope: 'Lunette x4',
  suppressor: 'Silencieux', comp: 'Compensateur', vertical: 'Poignée verticale', angled: 'Poignée inclinée',
  std: 'Standard', ext: 'Étendu (+50 %)'
};
export const SKINS = [0x6b7580, 0x3f5a3f, 0x8a6a3a, 0x2f3b4d, 0x7a2f2f, 0xb08a2a, 0x5a3b7a, 0xd9d9d9];
export const ATT_OPTIONS = {
  pistol:  { optic: ['none', 'reddot'], muzzle: ['none', 'suppressor', 'comp'], grip: ['none'], mag: ['std', 'ext'] },
  smg:     { optic: ['none', 'reddot', 'holo'], muzzle: ['none', 'suppressor', 'comp'], grip: ['none', 'vertical', 'angled'], mag: ['std', 'ext'] },
  rifle:   { optic: ['none', 'reddot', 'holo', 'scope'], muzzle: ['none', 'suppressor', 'comp'], grip: ['none', 'vertical', 'angled'], mag: ['std', 'ext'] },
  dmr:     { optic: ['none', 'reddot', 'scope'], muzzle: ['none', 'suppressor', 'comp'], grip: ['none', 'vertical', 'angled'], mag: ['std', 'ext'] },
  shotgun: { optic: ['none', 'reddot'], muzzle: ['none', 'comp'], grip: ['none'], mag: ['std'] }
};
export const DEFAULT_ATT = { optic: 'none', muzzle: 'none', grip: 'none', mag: 'std', skin: null };

// Valide / complète une configuration d'accessoires pour une arme
export function cleanAtt(id, att = {}) {
  const opt = ATT_OPTIONS[id] || {};
  const out = { ...DEFAULT_ATT, skin: WEAPONS[id] ? WEAPONS[id].accent : null };
  if (id === 'dmr') out.optic = 'scope';
  for (const k of ['optic', 'muzzle', 'grip', 'mag']) if (opt[k] && opt[k].includes(att[k])) out[k] = att[k];
  if (SKINS.includes(att.skin)) out.skin = att.skin;
  return out;
}

// Arme effective = arme de base + effets des accessoires
export function applyAtt(def, attIn) {
  const a = cleanAtt(def.id, attIn);
  const d = { ...def, att: a, suppressed: a.muzzle === 'suppressor' };
  if (a.optic === 'reddot') { d.zoom = def.zoom + 0.08; d.spreadAim = def.spreadAim * 0.95; }
  else if (a.optic === 'holo') { d.zoom = def.zoom + 0.12; d.spreadAim = def.spreadAim * 0.92; }
  else if (a.optic === 'scope') { d.zoom = def.zoom + 0.3; }
  d.zoom = Math.min(0.72, d.zoom);
  if (a.muzzle === 'suppressor') { d.noise = def.noise * 0.35; d.dmg = def.dmg * 0.94; d.range = def.range * 0.95; }
  else if (a.muzzle === 'comp') { d.recoil = d.recoil * 0.72; d.spread = d.spread * 1.05; }
  if (a.grip === 'vertical') { d.recoil *= 0.85; d.spread *= 0.88; }
  else if (a.grip === 'angled') { d.recoil *= 0.93; d.spreadAim *= 0.8; }
  if (a.mag === 'ext') { d.mag = Math.round(def.mag * 1.5); d.reload = def.reload * 1.12; }
  d.accent = a.skin ?? def.accent;
  return d;
}

// --- modèles 3D (low-poly détaillé). Poignée à l'origine, canon vers -Z. ----------------------
export function buildGun(id, attIn) {
  const base = WEAPONS[id];
  const a = cleanAtt(id, attIn);
  const g = new THREE.Group();
  const M = {
    dark: gl(0x101215, 40, 0x333333), steel: gl(0x3a4048, 90, 0x778088), metal: gl(0x9aa2ab, 120, 0xbbbbbb), poly: lam(0x24272b), acc: gl(a.skin ?? base.accent, 50, 0x444444),
    wood: lam(0x7a5233), woodD: lam(0x5a3b22), glass: bas(0x5ec8ff), dot: bas(0xff2b2b), brass: lam(0xb08a3a)
  };
  const box = (w, h, l, x, y, z, m, rx = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    mesh.position.set(x, y, z); if (rx) mesh.rotation.x = rx;
    g.add(mesh); return mesh;
  };
  const cyl = (r, len, x, y, z, m) => {   // cylindre le long de l'axe Z
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), m);
    mesh.rotation.x = Math.PI / 2; mesh.position.set(x, y, z);
    g.add(mesh); return mesh;
  };
  // ancres d'accessoires : hauteur du rail, z de l'optique, z de la bouche, z de la poignée avant, z du chargeur
  const cylv = (r, len, x, y, z, m, seg = 12) => {   // cylindre vertical
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
    mesh.position.set(x, y, z); g.add(mesh); return mesh;
  };
  const cylN = (r1, r2, len, x, y, z, m) => {        // cône le long de Z (r1 côté crosse, r2 côté bouche)
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, 12), m);
    mesh.rotation.x = Math.PI / 2; mesh.position.set(x, y, z); g.add(mesh); return mesh;
  };
  const guard = (z, len, y = -0.03) => {            // pontet
    box(0.008, 0.012, len, 0, y, z, M.dark);
    box(0.008, 0.035, 0.012, 0, y + 0.018, z - len / 2, M.dark); box(0.008, 0.035, 0.012, 0, y + 0.018, z + len / 2, M.dark);
  };
  let A;
  if (id === 'pistol') {
    box(0.032, 0.036, 0.22, 0, 0.05, -0.1, M.steel);            // glissière
    box(0.034, 0.01, 0.2, 0, 0.073, -0.1, M.dark);              // dessus de glissière
    for (let k = 0; k < 5; k++) box(0.036, 0.034, 0.006, 0, 0.05, 0.0 + k * 0.012, M.dark);   // cannelures arrière
    box(0.036, 0.006, 0.07, 0, 0.056, -0.08, M.dark);           // éjection
    box(0.03, 0.026, 0.17, 0, 0.018, -0.09, M.acc);             // carcasse couleur
    box(0.026, 0.012, 0.16, 0, 0.003, -0.12, M.poly);
    box(0.032, 0.11, 0.05, 0, -0.045, 0.012, M.poly, -0.14);    // crosse
    box(0.034, 0.1, 0.006, 0, -0.045, 0.036, M.dark, -0.14);    // quadrillage
    box(0.036, 0.016, 0.054, 0, -0.1, 0.0, M.dark);             // talon de chargeur
    guard(-0.05, 0.075, -0.012);
    box(0.008, 0.02, 0.012, 0, 0.09, 0.0, M.dark);              // hausse
    box(0.008, 0.016, 0.01, 0, 0.087, -0.205, M.dark);          // guidon
    cyl(0.009, 0.03, 0, 0.05, -0.215, M.metal);                 // bouche du canon
    A = { railY: 0.078, optZ: -0.1, muzzleZ: -0.23, gripZ: -0.1, magZ: 0.0, len: 0.3 };
  } else if (id === 'smg') {
    box(0.05, 0.062, 0.3, 0, 0.03, -0.14, M.steel);             // boîtier
    box(0.052, 0.012, 0.28, 0, 0.065, -0.14, M.dark);           // couvercle
    box(0.012, 0.014, 0.06, 0.028, 0.045, -0.08, M.metal);      // levier d'armement
    box(0.054, 0.05, 0.16, 0, 0.026, -0.36, M.poly);            // garde-main
    for (let k = 0; k < 4; k++) box(0.056, 0.012, 0.02, 0, 0.026, -0.3 - k * 0.035, M.dark);
    cylN(0.016, 0.011, 0.14, 0, 0.032, -0.5, M.dark);           // canon conique
    cyl(0.015, 0.03, 0, 0.032, -0.575, M.metal);
    box(0.03, 0.03, 0.1, 0, 0.02, 0.08, M.steel);
    box(0.014, 0.05, 0.16, 0.022, 0.02, 0.19, M.dark); box(0.014, 0.05, 0.16, -0.022, 0.02, 0.19, M.dark);   // crosse filaire
    box(0.04, 0.05, 0.016, 0, 0.02, 0.28, M.poly);              // plaque de crosse
    box(0.034, 0.1, 0.05, 0, -0.06, 0.0, M.poly, -0.2);         // poignée
    guard(-0.07, 0.07, -0.01);
    box(0.014, 0.012, 0.34, 0, 0.078, -0.15, M.dark);           // rail
    box(0.01, 0.025, 0.012, 0, 0.092, 0.0, M.dark); box(0.01, 0.025, 0.012, 0, 0.092, -0.42, M.dark);
    box(0.054, 0.012, 0.1, 0, -0.008, -0.2, M.acc);
    box(0.034, 0.14, 0.036, 0, -0.095, -0.12, M.dark, 0.0);     // chargeur droit
    box(0.036, 0.012, 0.04, 0, -0.17, -0.12, M.metal);
    A = { railY: 0.085, optZ: -0.14, muzzleZ: -0.59, gripZ: -0.33, magZ: -0.12, len: 0.42 };
  } else if (id === 'rifle') {
    box(0.056, 0.082, 0.36, 0, 0.03, -0.18, M.steel);           // boîtier
    box(0.058, 0.012, 0.3, 0, 0.074, -0.2, M.dark);             // couvercle
    box(0.06, 0.016, 0.06, 0, 0.05, -0.12, M.dark);             // éjection
    cyl(0.032, 0.3, 0, 0.026, -0.5, M.poly);                    // garde-main rond
    box(0.064, 0.02, 0.3, 0, 0.056, -0.5, M.dark);              // rail supérieur du garde-main
    for (let k = 0; k < 5; k++) cyl(0.034, 0.012, 0, 0.026, -0.38 - k * 0.055, M.dark);   // anneaux
    cylN(0.014, 0.011, 0.24, 0, 0.04, -0.78, M.metal);          // canon
    cyl(0.017, 0.07, 0, 0.04, -0.9, M.steel);                   // frein de bouche
    box(0.036, 0.004, 0.02, 0, 0.04, -0.9, M.dark);
    box(0.012, 0.03, 0.014, 0, 0.065, -0.72, M.dark);           // base de guidon
    cyl(0.022, 0.12, 0, 0.02, 0.06, M.steel);                   // tube de crosse
    box(0.048, 0.1, 0.22, 0, -0.01, 0.2, M.acc);                // crosse
    box(0.05, 0.12, 0.016, 0, -0.01, 0.315, M.dark);            // plaque de crosse
    box(0.046, 0.03, 0.1, 0, 0.058, 0.26, M.poly);              // appui-joue
    box(0.034, 0.11, 0.05, 0, -0.1, -0.01, M.poly, -0.3);       // poignée
    guard(-0.085, 0.1, -0.052);
    box(0.036, 0.15, 0.058, 0, -0.14, -0.2, M.dark, 0.14);      // chargeur courbé (haut)
    box(0.036, 0.06, 0.06, 0, -0.22, -0.18, M.dark, 0.3);       // chargeur (bas)
    box(0.016, 0.014, 0.5, 0, 0.1, -0.3, M.dark);               // rail
    box(0.012, 0.028, 0.014, 0, 0.12, 0.02, M.dark);            // hausse
    box(0.016, 0.02, 0.05, 0.034, 0.05, -0.05, M.metal);        // levier d'armement
    A = { railY: 0.108, optZ: -0.28, muzzleZ: -0.94, gripZ: -0.5, magZ: -0.2, len: 0.9 };
  } else if (id === 'dmr') {
    box(0.056, 0.09, 0.4, 0, 0.03, -0.2, M.steel);
    box(0.058, 0.012, 0.36, 0, 0.08, -0.2, M.dark);
    cyl(0.03, 0.42, 0, 0.026, -0.62, M.poly);                   // garde-main flottant
    for (let k = 0; k < 6; k++) box(0.04, 0.016, 0.026, 0, 0.026 - 0.0, -0.45 - k * 0.07, M.dark);   // fentes de refroidissement
    cylN(0.013, 0.01, 0.4, 0, 0.034, -1.0, M.metal);            // canon long
    cyl(0.017, 0.06, 0, 0.034, -1.19, M.steel);
    cyl(0.022, 0.14, 0, 0.02, 0.07, M.steel);                   // tube de crosse
    box(0.052, 0.11, 0.26, 0, -0.01, 0.22, M.acc);              // crosse
    box(0.048, 0.05, 0.14, 0, 0.075, 0.3, M.poly);              // appui-joue réglable
    box(0.054, 0.12, 0.016, 0, -0.01, 0.36, M.dark);
    box(0.034, 0.11, 0.05, 0, -0.1, -0.02, M.poly, -0.3);
    guard(-0.085, 0.1, -0.052);
    box(0.034, 0.1, 0.05, 0, -0.1, -0.22, M.dark, 0.1);
    box(0.012, 0.05, 0.012, 0.03, -0.04, -0.85, M.metal); box(0.012, 0.05, 0.012, -0.03, -0.04, -0.85, M.metal);   // bipied replié
    box(0.016, 0.014, 0.6, 0, 0.096, -0.4, M.dark);
    A = { railY: 0.104, optZ: -0.3, muzzleZ: -1.22, gripZ: -0.62, magZ: -0.22, len: 0.95 };
  } else {   // fusil à pompe
    box(0.056, 0.076, 0.32, 0, 0.03, -0.14, M.steel);           // boîtier
    box(0.058, 0.012, 0.26, 0, 0.072, -0.14, M.dark);
    box(0.012, 0.02, 0.07, 0.03, 0.04, -0.05, M.metal);         // fenêtre d'éjection
    cylN(0.019, 0.017, 0.62, 0, 0.045, -0.6, M.steel);          // canon
    cyl(0.015, 0.5, 0, 0.0, -0.55, M.metal);                    // tube-magasin
    cyl(0.018, 0.02, 0, 0.0, -0.81, M.dark);                    // bouchon
    box(0.066, 0.056, 0.22, 0, 0.0, -0.45, M.woodD);            // pompe
    for (let k = 0; k < 5; k++) box(0.068, 0.058, 0.008, 0, 0.0, -0.37 - k * 0.035, M.dark);   // rainures
    box(0.048, 0.1, 0.3, 0, -0.01, 0.2, M.wood);                // crosse bois
    box(0.05, 0.11, 0.016, 0, -0.01, 0.36, M.dark);             // plaque de crosse
    box(0.034, 0.1, 0.05, 0, -0.08, -0.02, M.wood, -0.25);
    guard(-0.075, 0.1, -0.04);
    box(0.014, 0.014, 0.014, 0, 0.082, -0.91, M.brass);         // guidon
    box(0.034, 0.012, 0.1, 0.03, 0.01, 0.0, M.brass);           // porte-cartouches
    for (let k = 0; k < 3; k++) cylv(0.007, 0.03, 0.036, 0.0, 0.0 + k * 0.03, M.brass, 8);
    A = { railY: 0.078, optZ: -0.18, muzzleZ: -0.94, gripZ: -0.45, magZ: 0, len: 0.8 };
  }
  // --- accessoires visibles ---
  if (a.optic === 'reddot') {
    box(0.04, 0.012, 0.08, 0, A.railY + 0.006, A.optZ, M.dark);
    box(0.036, 0.04, 0.012, 0, A.railY + 0.034, A.optZ + 0.03, M.dark);
    box(0.026, 0.026, 0.006, 0, A.railY + 0.036, A.optZ - 0.026, M.dot);
  } else if (a.optic === 'holo') {
    box(0.05, 0.012, 0.1, 0, A.railY + 0.006, A.optZ, M.dark);
    box(0.05, 0.05, 0.012, 0, A.railY + 0.04, A.optZ + 0.04, M.dark);
    box(0.05, 0.05, 0.012, 0, A.railY + 0.04, A.optZ - 0.04, M.dark);
    box(0.04, 0.036, 0.006, 0, A.railY + 0.04, A.optZ - 0.04, M.glass);
    box(0.006, 0.016, 0.004, 0, A.railY + 0.04, A.optZ - 0.047, M.dot);
  } else if (a.optic === 'scope') {
    cyl(0.024, 0.26, 0, A.railY + 0.04, A.optZ, M.dark);
    cyl(0.03, 0.05, 0, A.railY + 0.04, A.optZ - 0.14, M.steel);
    cyl(0.03, 0.04, 0, A.railY + 0.04, A.optZ + 0.14, M.steel);
    box(0.034, 0.03, 0.006, 0, A.railY + 0.04, A.optZ - 0.168, M.glass);
    box(0.02, 0.03, 0.03, 0, A.railY + 0.014, A.optZ - 0.08, M.steel);
    box(0.02, 0.03, 0.03, 0, A.railY + 0.014, A.optZ + 0.08, M.steel);
  }
  let mz = A.muzzleZ;
  if (a.muzzle === 'suppressor') { cyl(0.024, 0.22, 0, 0.036, mz - 0.1, M.dark); box(0.05, 0.004, 0.02, 0, 0.036, mz - 0.1, M.metal); mz -= 0.22; }
  else if (a.muzzle === 'comp') { box(0.04, 0.036, 0.06, 0, 0.036, mz - 0.02, M.steel); box(0.044, 0.01, 0.02, 0, 0.056, mz - 0.02, M.dark); mz -= 0.06; }
  if (a.grip === 'vertical') box(0.024, 0.1, 0.03, 0, -0.06, A.gripZ, M.poly);
  else if (a.grip === 'angled') box(0.026, 0.08, 0.034, 0, -0.045, A.gripZ, M.poly, -0.7);
  if (a.mag === 'ext' && id !== 'pistol') box(0.034, 0.22, 0.06, 0, -0.17, A.magZ - 0.02, M.dark, id === 'rifle' || id === 'dmr' ? 0.12 : 0);
  else if (a.mag === 'ext') box(0.034, 0.05, 0.05, 0, -0.14, 0.01, M.dark);
  g.userData.muzzleZ = mz;
  return g;
}
