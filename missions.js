export const DIFFICULTIES = {
  easy: { label: 'Facile', time: 1200, hp: 0.7, acc: 0.5, react: 1.3, sight: 14, dmg: 0.6, rank: 0 },
  normal: { label: 'Normale', time: 900, hp: 1, acc: 0.8, react: 0.9, sight: 17, dmg: 1, rank: 1 },
  hard: { label: 'Difficile', time: 720, hp: 1.3, acc: 1.1, react: 0.5, sight: 21, dmg: 1.3, rank: 2 }
};

// Tactique d'approche, choisie avant la mission (en équipe : vote).
export const TACTICS = {
  stealth: {
    label: 'Discret', noise: 0.25, step: 0.5, dmg: 0.92, sneak: 2.5, kickStun: 2, kickNoise: 15, ammo: 1, parK: 0.6, timeBonus: 2,
    brief: "Nous partons en approche DISCRÈTE : armes silencieuses, pas feutrés. Un suspect qui ne vous a pas vu tombe vite. Si personne ne donne l'alerte, il y a un bonus.",
    desc: 'Armes silencieuses, pas feutrés : un suspect surpris (non alerté) subit des dégâts x2,5. Bonus si personne ne donne l\'alerte.'
  },
  breach: {
    label: 'De force', noise: 1.3, step: 1, dmg: 1, sneak: 1, kickStun: 3.5, kickNoise: 28, ammo: 1.4, parK: 0.45, timeBonus: 3,
    brief: "Nous partons en entrée DE FORCE : défoncez les portes, les suspects proches seront sonnés. Vous avez plus de munitions, mais ça va faire beaucoup de bruit.",
    desc: 'Entrée fracassante : coups de pied qui sonnent les suspects proches, 40 % de munitions en plus, bonus de temps. Très bruyant.'
  }
};

// min : difficulté minimale à laquelle le suspect apparaît.
export const MISSIONS = [
  {
    id: 'house',
    map: 'house',
    title: 'MAISON — Intrusion nocturne',
    place: 'Maison à deux étages',
    intro: "Quatre civils sont retenus dans une maison de banlieue. Des suspects armés rôdent encore à l'intérieur. Progressez avec prudence et ouvrez les portes une à une.",
    briefing: [
      "Entrez par la porte d'entrée, au sud du bâtiment.",
      "Fouillez le rez-de-chaussée puis l'étage (escalier à l'est).",
      "Neutralisez les suspects qui vous menacent : un suspect touché se rend, vous pouvez le menotter.",
      "Approchez-vous de chaque civil et appuyez sur Interagir pour qu'il vous suive, puis escortez-le jusqu'à la ZONE SÛRE."
    ],
    hostages: [
      { name: 'Marc', x: 17.5, z: 5.2, level: 0, variant: 0 },
      { name: 'Léa', x: 7.6, z: 4.6, level: 0, variant: 1 },
      { name: 'Sofia', x: 13.2, z: 4.8, level: 1, variant: 2 },
      { name: 'Karim', x: 3.8, z: 13.6, level: 1, variant: 3 }
    ],
    enemies: [
      { x: 4, z: 8, level: 0, weapon: 'pistol', route: [[3, 8, 0], [17, 8, 0]], variant: 0 },
      { x: 8, z: 12, level: 0, weapon: 'smg', yaw: Math.PI, variant: 1 },
      { x: 10, z: 8, level: 1, weapon: 'pistol', route: [[3, 8, 1], [17, 8, 1]], variant: 2 },
      { x: 7.5, z: 12.5, level: 1, weapon: 'rifle', yaw: 0, variant: 1, min: 'normal' },
      { x: 12, z: 5.5, level: 0, weapon: 'shotgun', yaw: 0, variant: 0, min: 'hard' },
      { x: 16.8, z: 3, level: 0, weapon: 'pistol', yaw: Math.PI, variant: 1 },
      { x: 14, z: 5, level: 1, weapon: 'smg', yaw: Math.PI / 2, variant: 0, min: 'normal' },
      { x: 16, z: 15.5, level: 0, weapon: 'rifle', yaw: Math.PI, variant: 2, min: 'normal' },
      { x: 4.5, z: 15.5, level: 1, weapon: 'rifle', yaw: 0, variant: 2, leader: true, hpMul: 1.8 }
    ],
    reinforce: [
      { x: 2, z: 20, level: 0, weapon: 'smg', variant: 1 },
      { x: 8, z: 20.5, level: 0, weapon: 'pistol', variant: 0 },
      { x: 12, z: 21, level: 0, weapon: 'rifle', variant: 2, min: 'normal' }
    ],
    leaderRoom: "à l'étage, dans la chambre au sud-ouest",
    talk: [
      "{name}, ici le Commandant Vasseur. Merci d'être là : situation grave dans une maison de banlieue.",
      "Quatre civils sont retenus sur deux étages. Les suspects sont armés, mais ils n'ont fait aucune victime pour l'instant. Gardons ça ainsi.",
      "Leur chef se cache {leaderRoom}. Je le veux vivant : il connaît la suite du réseau. Neutralisez-le puis MENOTTEZ-le.",
      "Des documents traînent dans la maison, récupérez-les si vous pouvez. Trousse de soins au rez-de-chaussée, munitions à l'étage. Le disjoncteur est au bout du couloir.",
      "Attention : quand le chef tombera, ses complices tenteront d'entrer par la porte d'entrée. Soyez prêts."
    ]
  },
  {
    id: 'bank',
    map: 'bank',
    title: 'BANQUE — Prise d\'otages',
    place: 'Agence bancaire de plain-pied',
    intro: "Des suspects ont investi une banque en pleine journée. Cinq civils sont dispersés entre le hall, les bureaux, la salle des coffres et l'aile du personnel. Il y a une sortie de secours à l'est.",
    briefing: [
      "Entrée principale au sud, ou porte de service à l'est (côté salle du personnel).",
      "Les guichets, bureaux et coffres sont au nord du hall ; l'aile est abrite réunion, personnel et archives.",
      "Neutralisez les suspects, puis escortez les cinq civils jusqu'à la ZONE SÛRE.",
      "Un caisson de matériel près de la zone sûre recharge vos armes et vos soins."
    ],
    hostages: [
      { name: 'Paul', x: 4, z: 17, level: 0, variant: 0 },
      { name: 'Inès', x: 14, z: 5.2, level: 0, variant: 1 },
      { name: 'Victor', x: 16.5, z: 2.8, level: 0, variant: 2 },
      { name: 'Nadia', x: 27.5, z: 6.5, level: 0, variant: 3 },
      { name: 'Chloé', x: 28.5, z: 17, level: 0, variant: 1 }
    ],
    enemies: [
      { x: 4, z: 12.5, level: 0, weapon: 'smg', route: [[4, 12.5, 0], [16, 12.5, 0], [16, 18, 0]], variant: 0 },
      { x: 7, z: 6, level: 0, weapon: 'pistol', yaw: Math.PI, variant: 1 },
      { x: 14.2, z: 2.2, level: 0, weapon: 'rifle', yaw: Math.PI, variant: 2 },
      { x: 22, z: 12.8, level: 0, weapon: 'pistol', route: [[22, 12.8, 0], [25, 17, 0]], variant: 1, min: 'normal' },
      { x: 17, z: 14.5, level: 0, weapon: 'shotgun', yaw: 0, variant: 0, min: 'hard' },
      { x: 10, z: 3, level: 0, weapon: 'smg', yaw: Math.PI / 2, variant: 1 },
      { x: 26, z: 10, level: 0, weapon: 'pistol', yaw: Math.PI, variant: 0, min: 'normal' },
      { x: 6, z: 17, level: 0, weapon: 'rifle', route: [[6, 17, 0], [6, 13, 0]], variant: 2, min: 'normal' },
      { x: 22.7, z: 2.3, level: 0, weapon: 'rifle', yaw: Math.PI / 2, variant: 2, leader: true, hpMul: 1.8 }
    ],
    reinforce: [
      { x: 4, z: 24, level: 0, weapon: 'smg', variant: 1 },
      { x: 8, z: 26, level: 0, weapon: 'pistol', variant: 0 },
      { x: 12, z: 22, level: 0, weapon: 'rifle', variant: 2, min: 'normal' }
    ],
    leaderRoom: 'dans la salle de réunion, au nord-est',
    talk: [
      "{name}, ici le Commandant Vasseur. Une agence bancaire est prise d'assaut, en plein jour.",
      "Cinq civils sont dispersés : hall, bureaux, coffres et aile du personnel. La sortie de secours est à l'est.",
      "Le meneur est retranché {leaderRoom}. Je veux l'arrêter vivant : neutralisez-le, puis menottez-le.",
      "Des documents sont éparpillés dans les bureaux, le disjoncteur est côté personnel. Il y a aussi un accès au toit à l'est, avec rappel dans le couloir central ou tyrolienne vers la zone sûre.",
      "Quand le meneur sera tombé, ses hommes arriveront par le devant de la banque. Ne baissez pas la garde."
    ]
  },
  {
    id: 'warehouse',
    map: 'warehouse',
    title: 'ENTREPÔT — Opération de nuit',
    place: 'Grand entrepôt industriel',
    intro: "Un entrepôt isolé abrite un groupe armé et quatre otages. La visibilité est faible et les rayonnages offrent beaucoup de couvert. Trois accès : porte principale, porte latérale et porte arrière.",
    briefing: [
      "Plusieurs accès : grande porte ouverte au sud, portes latérales à l'ouest et à l'est, sortie arrière dans l'atelier.",
      "Les bureaux sont alignés au nord ; la grande salle est quadrillée de rayonnages.",
      "Les suspects patrouillent dans les allées : avancez accroupi pour rester discret.",
      "Escortez les otages jusqu'à la ZONE SÛRE devant le bâtiment."
    ],
    hostages: [
      { name: 'Hugo', x: 4.5, z: 3.8, level: 0, variant: 0 },
      { name: 'Amira', x: 13.5, z: 3.8, level: 0, variant: 1 },
      { name: 'Théo', x: 30, z: 4, level: 0, variant: 2 },
      { name: 'Sarah', x: 8.5, z: 22.4, level: 0, variant: 3 }
    ],
    enemies: [
      { x: 18, z: 10, level: 0, weapon: 'rifle', route: [[18, 10, 0], [18, 21, 0]], variant: 0 },
      { x: 8, z: 14, level: 0, weapon: 'pistol', yaw: Math.PI, variant: 1 },
      { x: 13.5, z: 6, level: 0, weapon: 'smg', yaw: 0, variant: 2 },
      { x: 1.5, z: 12, level: 0, weapon: 'pistol', route: [[1.5, 10, 0], [1.5, 22, 0]], variant: 1, min: 'normal' },
      { x: 31, z: 6, level: 0, weapon: 'shotgun', yaw: 0, variant: 0, min: 'normal' },
      { x: 28, z: 18, level: 0, weapon: 'rifle', yaw: 0, variant: 2, min: 'hard' },
      { x: 6, z: 19, level: 0, weapon: 'pistol', yaw: 0, variant: 1 },
      { x: 23.6, z: 11.1, level: 0, weapon: 'smg', route: [[23.6, 11.1, 0], [23.6, 18, 0]], variant: 2, min: 'normal' },
      { x: 31.6, z: 15.1, level: 0, weapon: 'rifle', yaw: Math.PI, variant: 0, min: 'normal' },
      { x: 34, z: 3.5, level: 0, weapon: 'rifle', yaw: Math.PI / 2, variant: 2, leader: true, hpMul: 1.8 }
    ],
    reinforce: [
      { x: 14, z: 30, level: 0, weapon: 'smg', variant: 1 },
      { x: 20, z: 30.5, level: 0, weapon: 'pistol', variant: 0 },
      { x: 24, z: 29, level: 0, weapon: 'rifle', variant: 2, min: 'normal' }
    ],
    leaderRoom: "dans l'atelier, au nord-est",
    talk: [
      "{name}, ici le Commandant Vasseur. Un entrepôt isolé, de nuit : mauvaise visibilité, beaucoup de couverts.",
      "Quatre otages, un groupe armé réparti dans les allées. Avancez accroupis pour rester discrets.",
      "Leur chef est {leaderRoom}. Neutralisez-le puis menottez-le : je le veux vivant.",
      "Des documents sont cachés dans les bureaux. Le disjoncteur est à l'est : couper le courant réduit la vue des suspects. Vous pouvez aussi grimper sur le toit à l'ouest.",
      "Quand le chef sera arrêté, ses complices arriveront par la grande porte au sud. Préparez l'accueil."
    ]
  },
  {
    id: 'hotel',
    map: 'hotel',
    title: 'HÔTEL — Prise d’otages au palace',
    place: 'Hôtel de luxe, rez-de-chaussée',
    intro: "Des hommes armés ont investi un hôtel de luxe et retiennent cinq personnes dans les chambres, la suite présidentielle, le restaurant et la cuisine. Un couloir central dessert toutes les pièces.",
    briefing: [
      "Entrée principale au sud (hall d'accueil), portes latérales du couloir, porte de la suite au nord.",
      "Les chambres et la suite sont au nord, le restaurant, le hall et la cuisine au sud.",
      "Un suspect patrouille dans le couloir : surveillez-le avant de traverser.",
      "Escortez les otages jusqu'à la ZONE SÛRE devant l'hôtel."
    ],
    hostages: [
      { name: 'Léa', x: 4.5, z: 5.5, level: 0, variant: 0 },
      { name: 'Marc', x: 12, z: 5.5, level: 0, variant: 1 },
      { name: 'Inès', x: 30, z: 5, level: 0, variant: 2 },
      { name: 'Paul', x: 6, z: 24.3, level: 0, variant: 3 },
      { name: 'Nora', x: 36, z: 24, level: 0, variant: 0 }
    ],
    enemies: [
      { x: 16, z: 18, level: 0, weapon: 'rifle', route: [[16, 18, 0], [24, 18, 0]], variant: 0 },
      { x: 6, z: 18.5, level: 0, weapon: 'pistol', yaw: Math.PI / 2, variant: 1 },
      { x: 6, z: 10, level: 0, weapon: 'smg', route: [[6, 10, 0], [36, 10, 0]], variant: 2 },
      { x: 13, z: 6.5, level: 0, weapon: 'pistol', yaw: 0, variant: 1 },
      { x: 32, z: 18.5, level: 0, weapon: 'shotgun', yaw: Math.PI, variant: 0, min: 'normal' },
      { x: 27, z: 4, level: 0, weapon: 'rifle', yaw: 0, variant: 2, min: 'hard' },
      { x: 20, z: 5.5, level: 0, weapon: 'smg', yaw: Math.PI, variant: 2, min: 'normal' },
      { x: 15.5, z: 24, level: 0, weapon: 'pistol', yaw: 0, variant: 1 },
      { x: 38, z: 10, level: 0, weapon: 'rifle', yaw: Math.PI, variant: 0, min: 'hard' },
      { x: 35, z: 5.5, level: 0, weapon: 'rifle', yaw: Math.PI / 2, variant: 0, leader: true, hpMul: 1.8 }
    ],
    reinforce: [
      { x: 17, z: 29, level: 0, weapon: 'smg', variant: 1 },
      { x: 23, z: 29.5, level: 0, weapon: 'pistol', variant: 0 },
      { x: 20, z: 31, level: 0, weapon: 'rifle', variant: 2, min: 'normal' }
    ],
    leaderRoom: 'dans la suite présidentielle, au nord-est',
    talk: [
      "{name}, ici le Commandant Vasseur. Un palace, cinq otages répartis dans les chambres, le restaurant et la cuisine.",
      "Un couloir central relie tout : un suspect y patrouille, attention aux angles.",
      "Leur chef est {leaderRoom}. Neutralisez-le puis menottez-le : je le veux vivant.",
      "Des documents sont cachés dans les chambres et la cuisine. Le disjoncteur est dans la cuisine. Un accès au toit existe à l'ouest.",
      "Quand le chef sera arrêté, ses complices arriveront par l'entrée principale, au sud."
    ]
  },
  {
    id: 'mall',
    map: 'mall',
    title: 'CENTRE COMMERCIAL — Fermeture sous tension',
    place: 'Centre commercial, soirée',
    intro: "À la fermeture, un groupe armé a pris le contrôle d'un centre commercial. Cinq otages sont retenus dans les boutiques autour d'un grand atrium ouvert : beaucoup de lignes de tir.",
    briefing: [
      "Entrée principale au sud, portes de service à l'est, à l'ouest et au nord.",
      "Les boutiques s'ouvrent sur l'atrium central : traversez-le avec prudence.",
      "Un kiosque et des bacs à plantes offrent un peu de couvert.",
      "Escortez les otages jusqu'à la ZONE SÛRE sur le parking."
    ],
    hostages: [
      { name: 'Chloé', x: 5, z: 4, level: 0, variant: 0 },
      { name: 'Sam', x: 25, z: 3.5, level: 0, variant: 1 },
      { name: 'Julie', x: 45, z: 4, level: 0, variant: 2 },
      { name: 'Karim', x: 3, z: 28.3, level: 0, variant: 3 },
      { name: 'Eva', x: 33, z: 28.5, level: 0, variant: 0 }
    ],
    enemies: [
      { x: 10, z: 15, level: 0, weapon: 'rifle', route: [[10, 15, 0], [20, 15, 0]], variant: 0 },
      { x: 40, z: 15, level: 0, weapon: 'smg', route: [[40, 15, 0], [30, 15, 0]], variant: 2 },
      { x: 15, z: 5, level: 0, weapon: 'pistol', yaw: 0, variant: 1 },
      { x: 35, z: 7.5, level: 0, weapon: 'pistol', yaw: Math.PI, variant: 1 },
      { x: 7, z: 25.5, level: 0, weapon: 'smg', yaw: 0, variant: 2, min: 'normal' },
      { x: 21, z: 24, level: 0, weapon: 'rifle', yaw: Math.PI, variant: 0, min: 'normal' },
      { x: 47, z: 7, level: 0, weapon: 'shotgun', yaw: 0, variant: 0, min: 'normal' },
      { x: 32, z: 25.5, level: 0, weapon: 'pistol', yaw: Math.PI / 2, variant: 1 },
      { x: 25, z: 19, level: 0, weapon: 'rifle', yaw: Math.PI, variant: 2, min: 'hard' },
      { x: 44, z: 24, level: 0, weapon: 'rifle', yaw: Math.PI, variant: 2, leader: true, hpMul: 1.8 }
    ],
    reinforce: [
      { x: 20, z: 33.5, level: 0, weapon: 'smg', variant: 1 },
      { x: 25, z: 34, level: 0, weapon: 'pistol', variant: 0 },
      { x: 30, z: 33.5, level: 0, weapon: 'rifle', variant: 2, min: 'normal' }
    ],
    leaderRoom: 'dans la boutique de sport, au sud-est',
    talk: [
      "{name}, ici le Commandant Vasseur. Un centre commercial à la fermeture : cinq otages dans les boutiques, des tireurs dans l'atrium.",
      "L'atrium est une zone dangereuse : longez les boutiques et utilisez le kiosque et les plantes comme couvert.",
      "Leur chef est {leaderRoom}. Neutralisez-le puis menottez-le : je le veux vivant.",
      "Des documents sont cachés dans les boutiques. Le disjoncteur est côté pharmacie, à l'est. Vous pouvez aussi passer par le toit, à l'ouest.",
      "Quand le chef sera arrêté, ses complices arriveront par l'entrée principale, au sud."
    ]
  }
];

export const COMMANDER = 'Commandant Vasseur';

// Texte du briefing : [{ text }] avec le prénom, la tactique, la difficulté et l'équipe
export function briefingScript(def, tactic, diffKey, names = []) {
  const me = names[0] || 'Opérateur';
  const fill = t => t.replace(/\{name\}/g, me).replace(/\{leaderRoom\}/g, def.leaderRoom || 'quelque part dans le bâtiment');
  const lines = def.talk.map(fill);
  if (names.length > 1) lines.splice(1, 0, `Votre équipe : ${names.join(', ')}. Restez groupés et couvrez-vous.`);
  lines.push(TACTICS[tactic].brief);
  lines.push({ easy: 'Les suspects sont peu aguerris : profitez-en.', normal: 'Ils sont organisés : ne les sous-estimez pas.', hard: 'Ce sont des professionnels : ils réagiront vite et tireront juste.' }[diffKey]);
  lines.push(`Zone sûre en face de l'entrée. Temps imparti : ${fmtTime(DIFFICULTIES[diffKey].time)}. Bonne chance, ${me}.`);
  return lines;
}

export const fmtTime = s => {
  s = Math.max(0, Math.floor(s));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

export const reinforceList = (def, diffKey) => (def.reinforce || []).filter(e => enemyAllowed(e, diffKey));
export const enemyAllowed = (def, diffKey) => DIFFICULTIES[diffKey].rank >= DIFFICULTIES[def.min || 'easy'].rank;

export class MissionRun {
  constructor(def, diffKey, world, enemyCount = 0, tactic = 'stealth') {
    this.def = def;
    this.tactic = TACTICS[tactic] ? tactic : 'stealth';
    this.alarms = 0;
    this.needLeader = def.enemies.some(e => e.leader);
    this.leaderArrested = false;
    this.leaderDown = false;
    this.intel = 0;
    this.intelTotal = world.props ? world.props.filter(p => p.kind === 'intel').length : 0;
    this.diffKey = diffKey;
    this.timeLimit = DIFFICULTIES[diffKey].time;
    this.par = Math.round(this.timeLimit * TACTICS[this.tactic].parK);
    this.elapsed = 0;
    this.total = def.hostages.length;
    this.rescued = 0;
    this.enemyTotal = enemyCount;
    this.neutralised = 0;
    this.arrested = 0;
    this.civHits = 0;
    this.roomCount = world.rooms.length;
    this.visited = new Set();
    this.over = false;
    this.success = false;
    this.failReason = '';
    this.nextEvent = 30 + Math.random() * 25;
  }

  // État compact diffusé par l'hôte aux autres joueurs
  snapshot() {
    return {
      r: this.rescued, n: this.neutralised, a: this.arrested, c: this.civHits, e: +this.elapsed.toFixed(1),
      o: this.over ? 1 : 0, s: this.success ? 1 : 0, f: this.failReason, v: [...this.visited], al: this.alarms, it: this.intel, ld: this.leaderArrested ? 1 : 0, lw: this.leaderDown ? 1 : 0, et: this.enemyTotal
    };
  }
  applySnapshot(m) {
    this.rescued = m.r; this.neutralised = m.n; this.arrested = m.a; this.civHits = m.c; this.elapsed = m.e;
    this.over = !!m.o; this.success = !!m.s; this.failReason = m.f || '';
    this.visited = new Set(m.v || []);
    this.alarms = m.al || 0;
    this.intel = m.it || 0;
    this.leaderArrested = !!m.ld; this.leaderDown = !!m.lw;
    if (m.et) this.enemyTotal = m.et;
  }

  get remaining() { return Math.max(0, this.timeLimit - this.elapsed); }

  fail(reason) {
    if (this.over) return;
    this.over = true; this.success = false; this.failReason = reason;
  }

  // renvoie un type d'événement aléatoire ou null
  update(dt, players, world) {
    if (this.over) return null;
    this.elapsed += dt;
    for (const player of (Array.isArray(players) ? players : [players])) {
      const room = world.roomAt(player.pos.x, player.pos.z, player.pos.y);
      if (room) this.visited.add(room.id);
    }
    if (this.rescued >= this.total && (!this.needLeader || this.leaderArrested)) { this.over = true; this.success = true; return null; }
    if (this.elapsed >= this.timeLimit) { this.fail('Le temps imparti est écoulé.'); return null; }
    this.nextEvent -= dt;
    if (this.nextEvent <= 0) {
      this.nextEvent = 35 + Math.random() * 30;
      return ['cry', 'flicker', 'tip'][Math.floor(Math.random() * 3)];
    }
    return null;
  }

  objectives() {
    const fast = this.elapsed <= this.par;
    const list = [
      { main: true, text: `Secourir tous les civils (${this.rescued}/${this.total})`, done: this.rescued >= this.total }
    ];
    if (this.needLeader) list.push({ main: true, text: this.leaderDown ? 'Menotter le chef de bande (à terre)' : 'Neutraliser puis arrêter le chef de bande', done: this.leaderArrested });
    if (this.enemyTotal > 0) {
      list.push({ text: `Neutraliser les suspects (${this.neutralised}/${this.enemyTotal})`, done: this.neutralised >= this.enemyTotal });
    }
    if (this.tactic === 'stealth') list.push({ text: 'Rester discret (aucune alerte)', done: this.over && this.success && this.alarms === 0, failed: this.alarms > 0 });
    if (this.intelTotal) list.push({ text: `Récupérer les documents (${this.intel}/${this.intelTotal})`, done: this.intel >= this.intelTotal });
    list.push({ text: `Fouiller toutes les pièces (${this.visited.size}/${this.roomCount})`, done: this.visited.size >= this.roomCount });
    list.push({ text: `Terminer en moins de ${fmtTime(this.par)}`, done: this.over && this.success && fast, failed: !fast });
    return list;
  }

  result() {
    const rooms = this.visited.size >= this.roomCount;
    const fast = this.success && this.elapsed <= this.par;
    const suspects = this.enemyTotal > 0 && this.neutralised >= this.enemyTotal;
    const secondary = (rooms ? 1 : 0) + (fast ? 1 : 0) + (suspects ? 1 : 0);
    const discreet = this.success && this.tactic === 'stealth' && this.alarms === 0;
    let score = this.success
      ? this.rescued * 1000 + Math.round(this.remaining * TACTICS[this.tactic].timeBonus) + secondary * 500 + (discreet ? 500 : 0)
      : this.rescued * 400;
    score += (this.leaderArrested ? 400 : 0) + this.intel * 150 + this.neutralised * 150 + this.arrested * 100 - this.civHits * 300;
    score = Math.max(0, score);
    return {
      missionId: this.def.id, difficulty: this.diffKey, success: this.success, reason: this.failReason,
      rescued: this.rescued, total: this.total, time: this.elapsed,
      neutralised: this.neutralised, enemyTotal: this.enemyTotal, arrested: this.arrested, civHits: this.civHits,
      tactic: this.tactic, discreet, alarms: this.alarms, intel: this.intel, intelTotal: this.intelTotal, leader: this.leaderArrested, needLeader: this.needLeader,
      rooms, fast, suspects, score, xp: Math.round(score / 8)
    };
  }
}

// --- missions de la tour ----------------------------------------------------------------
const foe = (x, z, level, weapon, extra = {}) => ({ x, z, level, weapon, variant: (x + z | 0) % 3, ...extra });
const towerFoes = [
  foe(6, 15, 0, 'pistol'), foe(15, 10, 0, 'smg', { route: [[3, 10, 0], [25, 10, 0]] }), foe(16, 6, 0, 'pistol', { min: 'normal' }),
  foe(8, 15, 1, 'smg'), foe(20, 10, 1, 'pistol', { route: [[3, 10, 1], [25, 10, 1]] }), foe(6, 6, 1, 'shotgun', { min: 'normal' }), foe(18, 15, 1, 'rifle', { min: 'hard' }),
  foe(8, 17, 2, 'rifle'), foe(16, 10, 2, 'smg', { route: [[3, 10, 2], [25, 10, 2]] }),
  foe(3, 6, 2, 'rifle', { leader: true, hpMul: 1.8 })
];
const towerBase = {
  map: 'tower', enemies: towerFoes, leaderRoom: 'au dernier étage, dans le bureau de direction',
  reinforce: [foe(12, 23, 0, 'smg'), foe(16, 23, 0, 'pistol'), foe(32, 10, 0, 'rifle', { min: 'normal' })]
};
MISSIONS.push({
  ...towerBase, id: 'tower', heli: true, title: 'TOUR — Assaut héliporté', place: 'Tour de bureaux, 3 étages',
  intro: 'Un groupe armé tient une tour de trois étages. L’hélicoptère vous dépose sur le toit : descendez étage par étage.',
  briefing: ['Dépose sur le toit en hélicoptère.', 'Entrez par la trappe, ou suspendez-vous au câble de la façade est (avancer / reculer : monter / descendre, Interagir : entrer).', 'Les escaliers sont à l’est.', 'Escortez les civils jusqu’à la zone sûre au sol.'],
  hostages: [{ name: 'Yanis', x: 15, z: 4, level: 2, variant: 0 }, { name: 'Claire', x: 25, z: 18, level: 2, variant: 1 }, { name: 'Omar', x: 3, z: 3, level: 1, variant: 2 }, { name: 'Mia', x: 14, z: 18, level: 1, variant: 3 }, { name: 'Luc', x: 24, z: 15, level: 0, variant: 0 }],
  talk: ['{name}, ici le Commandant Vasseur. Une tour de trois étages, cinq civils. Vous arrivez par les airs.', 'Leur chef est {leaderRoom}. Neutralisez-le puis menottez-le.']
}, {
  ...towerBase, id: 'vip', title: 'TOUR — Extraction du témoin', place: 'Tour de bureaux, entrée au sol',
  intro: 'Un témoin protégé est retenu tout en haut de la tour. Montez le chercher et ramenez-le vivant.',
  briefing: ['Entrez par la grande porte au sud.', 'Montez par les escaliers à l’est.', 'Ramenez le témoin à la zone sûre et arrêtez le chef.'],
  hostages: [{ name: 'Le témoin', x: 24, z: 18, level: 2, variant: 2 }],
  talk: ['{name}, un témoin est retenu au sommet de la tour. Montez, étage par étage.', 'Le chef est {leaderRoom}. Je le veux menotté.']
});
