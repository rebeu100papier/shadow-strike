// Police contre criminels (joueurs contre joueurs).
import { MissionRun, fmtTime } from './missions.js';

export const PVP_TARGET = 60000;
export const PVP = {
  id: 'pvp', map: 'bank', pvp: true, title: 'POLICE CONTRE CRIMINELS — La banque', place: 'Joueurs contre joueurs (2 à 5, en ligne)',
  speaker: 'Central', intro: 'Les criminels vident la banque et fuient par la porte EST. La police les arrête. Choisissez votre camp dans le salon.',
  briefing: ['Criminels : volez 60 000 $ puis rejoignez la zone verte à l’est.', 'Police : mettez tous les criminels à terre ou tenez jusqu’à la fin du chrono.', 'Un coéquipier peut réanimer.'],
  talk: ['{name}, partie en équipes. Les criminels volent l’argent et fuient par l’est. La police les en empêche.'],
  hostages: [], enemies: [], reinforce: []
};
const CASH = [['cash', 14.2, 2.4], ['cash', 18.8, 2.4], ['till', 4, 8.6], ['till', 16, 8.6]];
export function setupPvp(world) {
  for (const [kind, x, z] of CASH) world.addProp({ kind, x, y: 0, z });
  world.safeZone = { x0: 34, x1: 39, z0: 8, z1: 14 };
}
export const pvpSpawn = (team, i) => (team === 'crim' ? { x: 15 + i * 1.2, y: 0, z: 6, yaw: Math.PI } : { x: 10 + i * 1.4, y: 0, z: 26, yaw: 0 });

export class PvpRun extends MissionRun {
  constructor(def, diffKey, world, n, tactic) {
    super(def, diffKey, world, 0, tactic);
    this.timeLimit = 360; this.needLeader = false; this.loot = 0; this.winner = '';
  }
  end(winner, reason) { this.over = true; this.winner = winner; this.success = false; this.failReason = reason; }
  update(dt, players, world, teamOf) {
    if (this.over) return null;
    this.elapsed += dt;
    const crim = players.filter(p => teamOf(p) === 'crim'), cops = players.filter(p => teamOf(p) === 'cop');
    const alive = crim.filter(p => !p.dead);
    // on attend que les deux camps aient fini de charger (45 s au maximum)
    if (!this.ready && crim.length && cops.length) this.ready = true;
    if (!this.ready && this.elapsed < 45) return null;
    if (!alive.length) this.end('cop', 'Tous les criminels sont à terre.');
    else if (!cops.some(p => !p.dead)) this.end('crim', 'Toute la police est à terre.');
    else if (this.loot >= PVP_TARGET && alive.every(p => world.inSafeZone(p.pos.x, p.pos.z))) this.end('crim', 'Les criminels se sont enfuis.');
    else if (this.elapsed >= this.timeLimit) this.end('cop', 'Temps écoulé : la banque est encerclée.');
    return null;
  }
  snapshot() { return { ...super.snapshot(), lt: this.loot }; }
  applySnapshot(m) { super.applySnapshot(m); this.loot = m.lt || 0; }
  objectives() {
    return [
      { main: true, text: `Butin des criminels : ${this.loot.toLocaleString('fr-CA')} / ${PVP_TARGET.toLocaleString('fr-CA')} $`, done: this.loot >= PVP_TARGET },
      { main: true, text: `Criminels : fuir par l’est · Police : les arrêter (${fmtTime(this.remaining)})`, done: false }
    ];
  }
  result() {
    return {
      missionId: 'pvp', difficulty: this.diffKey, success: false, pvp: true, winner: this.winner || 'cop', reason: this.failReason, loot: this.loot,
      rescued: 0, total: 1, time: this.elapsed, neutralised: 0, enemyTotal: 0, arrested: 0, civHits: 0, tactic: this.tactic,
      discreet: false, alarms: 0, intel: 0, intelTotal: 0, leader: false, needLeader: false, rooms: false, fast: false, suspects: false, score: 800, xp: 100
    };
  }
}
