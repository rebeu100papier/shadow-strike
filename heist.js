// Mode BRAQUAGE (coop) : argent, caméras, otages, négociation, police, fuite.
import { MissionRun, DIFFICULTIES, fmtTime } from './missions.js';

export const TARGET = 120000;
const cop = (x, z, weapon, min) => ({ x, z, level: 0, weapon, variant: 3, min });
const wave = [cop(4, 24, 'pistol'), cop(8, 26, 'smg'), cop(34, 11, 'pistol')];

export const HEIST = {
  id: 'heist', map: 'bank', heist: true,
  title: 'BRAQUAGE — La banque', place: 'Vous êtes les criminels', speaker: 'Le Cerveau',
  intro: 'Volez au moins 120 000 $, puis fuyez jusqu’à la fourgonnette (zone verte). La police arrive dès que l’alarme sonne.',
  briefing: [
    'Piratez d’abord les caméras (salle du personnel, à l’est) : plus d’alarme au coffre et les gardes apparaissent sur la carte.',
    'Prenez les sacs dans la salle des coffres (nord) et l’argent des guichets.',
    'Prenez des civils en otage, puis négociez : le TÉLÉPHONE libère un otage (+75 s), le MÉGAPHONE tente un bluff (+30 s).',
    'Toute l’équipe debout doit être à la fourgonnette avec le butin.'
  ],
  talk: [
    '{name}, ici le Cerveau. La banque est à nous ce soir. Enfin, en plein jour.',
    'D’abord les caméras, dans la salle du personnel. Ensuite le coffre.',
    'Les civils sont votre monnaie d’échange. Gardez-les à terre et ne leur tirez pas dessus.',
    'Quand la police arrive, négociez pour gagner du temps. Puis tout le monde à la fourgonnette.'
  ],
  hostages: [
    { name: 'Paul', x: 4, z: 17, level: 0, variant: 0 },
    { name: 'Inès', x: 14, z: 5.2, level: 0, variant: 1 },
    { name: 'Nadia', x: 12, z: 16, level: 0, variant: 3 },
    { name: 'Chloé', x: 16, z: 14, level: 0, variant: 1 }
  ],
  enemies: [
    { x: 6, z: 13, level: 0, weapon: 'pistol', route: [[4, 12.5, 0], [16, 12.5, 0]], variant: 2 },
    { x: 17, z: 2.8, level: 0, weapon: 'pistol', yaw: Math.PI, variant: 2 },
    { x: 25, z: 11, level: 0, weapon: 'pistol', yaw: Math.PI / 2, variant: 2, min: 'normal' }
  ],
  reinforce: [...wave, ...wave, ...wave, cop(4, 24, 'rifle'), cop(8, 26, 'shotgun'), cop(34, 11, 'rifle')]
};

const PROPS = [
  ['cash', 14.2, 2.4], ['cash', 16.5, 2.0], ['cash', 18.8, 2.4], ['till', 4, 8.6], ['till', 16, 8.6],
  ['cams', 28.6, 12.6], ['phone', 10, 8.6], ['mega', 12, 18.6]
];
export const setupHeist = world => { for (const [kind, x, z] of PROPS) world.addProp({ kind, x, y: 0, z }); };

export class HeistRun extends MissionRun {
  constructor(def, diffKey, world, n, tactic) {
    super(def, diffKey, world, n, tactic);
    this.needLeader = false;
    this.loot = 0; this.hacked = false; this.alarm = false; this.police = 0; this.waves = 0; this.taken = 0; this.cd = 0;
  }
  trigger() {
    if (this.alarm) return false;
    this.alarm = true;
    this.police = this.hacked ? 75 : 45;
    return true;
  }
  update(dt, players, world) {
    if (this.over) return null;
    this.elapsed += dt;
    this.cd = Math.max(0, this.cd - dt);
    const alive = (Array.isArray(players) ? players : [players]).filter(p => !p.dead);
    if (this.loot >= TARGET && alive.length && alive.every(p => world.inSafeZone(p.pos.x, p.pos.z))) { this.over = true; this.success = true; return null; }
    if (this.elapsed >= this.timeLimit) { this.fail('La police a encerclé la banque.'); return null; }
    if (!this.alarm && !this.hacked && this.elapsed > 150) return 'alarm';
    if (this.alarm && this.waves < 4) {
      this.police -= dt;
      if (this.police <= 0) { this.police = 55; this.waves++; return 'police'; }
    }
    return null;
  }
  snapshot() { return { ...super.snapshot(), hx: [this.loot, this.hacked ? 1 : 0, this.alarm ? 1 : 0, Math.round(this.police), this.waves, this.taken] }; }
  applySnapshot(m) {
    super.applySnapshot(m);
    if (!m.hx) return;
    const [l, h, a, p, w, t] = m.hx;
    Object.assign(this, { loot: l, hacked: !!h, alarm: !!a, police: p, waves: w, taken: t });
  }
  objectives() {
    const $$ = v => v.toLocaleString('fr-CA') + ' $';
    return [
      { main: true, text: `Butin : ${$$(this.loot)} / ${$$(TARGET)}`, done: this.loot >= TARGET },
      { main: true, text: 'Fuir à la fourgonnette (zone verte)', done: this.success },
      { text: 'Pirater les caméras', done: this.hacked },
      { text: `Otages retenus : ${this.taken}`, done: this.taken > 0 },
      { text: !this.alarm ? 'Alarme silencieuse' : this.waves >= 4 ? 'Police sur place' : `Police dans ${fmtTime(this.police)}`, failed: false, done: !this.alarm }
    ];
  }
  result() {
    const score = this.success ? Math.min(12000, Math.round(this.loot / 40) + Math.round(this.remaining * 2)) : Math.round(this.loot / 200);
    return {
      missionId: 'heist', difficulty: this.diffKey, success: this.success, reason: this.failReason, heist: true, loot: this.loot,
      rescued: this.success ? 1 : 0, total: 1, time: this.elapsed, neutralised: this.neutralised, enemyTotal: this.enemyTotal,
      arrested: this.arrested, civHits: this.civHits, tactic: this.tactic, discreet: false, alarms: this.alarms,
      intel: 0, intelTotal: 0, leader: false, needLeader: false, rooms: false, fast: false, suspects: false, score, xp: Math.round(score / 8)
    };
  }
}
