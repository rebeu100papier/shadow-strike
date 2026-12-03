import { NPC, turn } from './npc.js';

const LINES = {
  scared: ["Ne tirez pas ! Je suis un civil !", "S'il vous plaît, aidez-moi...", "J'ai tellement peur...", "Je ne bouge pas, je ne bouge pas !", "Ils sont partis, je crois..."],
  follow: ["Je vous suis.", "Ne me laissez pas seul !", "Merci, merci...", "On va s'en sortir ?"],
  hold: ["Je reste ici.", "Revenez vite..."],
  safe: ["Merci ! Vous m'avez sauvé la vie.", "Je suis en sécurité, merci."],
  startle: ["Ah !", "Qu'est-ce que c'était ?!"]
};
export const LOOKS = [
  { uniform: 0xb5483f, pants: 0x2d2f3a, skin: 0xe0b48f, hair: 0x3a2a1e },
  { uniform: 0x3f7a5a, pants: 0x2e2e3a, skin: 0xc99a74, hair: 0x6b3a1e, longHair: true },
  { uniform: 0xd7c06a, pants: 0x4a3a2a, skin: 0x8d5a3c, hair: 0x111111 },
  { uniform: 0x5a6fa8, pants: 0x222222, skin: 0xe6bd98, hair: 0xb98a3e, longHair: true }
];
const rnd = a => a[Math.floor(Math.random() * a.length)];

// États : scared (attend, effrayé) -> follow (escorté) <-> hold (reste sur place) -> safe (en sécurité)
export class Hostage extends NPC {
  constructor(world, def) {
    super(world, { x: def.x, z: def.z, y: def.level * 3, yaw: Math.random() * 6.28, look: LOOKS[def.variant % LOOKS.length] });
    this.name = def.name;
    this.state = 'scared';
    this.sayCd = 2;
    this.noticed = false;
    this.trailIdx = 0;
    this.safeTarget = null;
    this.char.setPose('cower');
    this.char.setExpression('scared');
  }

  say(ctx, type) {
    ctx.say(this, rnd(LINES[type]));
    this.sayCd = 9 + Math.random() * 8;
  }

  startle(ctx) {
    if (this.state === 'scared') this.say(ctx, 'startle');
  }

  // Renvoie le message à afficher
  interact(ctx, who) {
    if (this.state === 'scared' || this.state === 'hold') {
      this.state = 'follow';
      this.leader = who || ctx.player;
      this.tgt = null; this.path = null;
      this.char.setExpression('neutral');
      this.say(ctx, 'follow');
      return `${this.name} vous suit.`;
    }
    if (this.state === 'follow') {
      this.state = 'hold';
      this.say(ctx, 'hold');
      return `${this.name} attend ici.`;
    }
    return '';
  }

  update(dt, ctx) {
    this.speed = 0;
    this.sayCd -= dt;
    const p = ctx.targetFor(this) || ctx.player;
    const dxp = p.pos.x - this.pos.x, dzp = p.pos.z - this.pos.z;
    const dp = Math.hypot(dxp, dzp);
    const sameFloor = Math.abs(p.pos.y - this.pos.y) < 2;

    switch (this.state) {
      case 'scared':
        if (sameFloor && dp < 5) {
          this.char.setPose('handsup');
          this.yaw = turn(this.yaw, Math.atan2(-dxp, -dzp), Math.min(1, dt * 5));
          if (!this.noticed || (this.sayCd <= 0 && dp < 4)) { this.noticed = true; this.say(ctx, 'scared'); }
        } else {
          this.char.setPose('cower');
        }
        break;

      case 'follow': {
        this.char.setPose('idle');
        let lead = this.leader || p;
        if (lead.dead || (lead.isRemote && !lead.fresh)) lead = p;
        const dxl = lead.pos.x - this.pos.x, dzl = lead.pos.z - this.pos.z;
        const dl = Math.hypot(dxl, dzl);
        const sameF = Math.abs(lead.pos.y - this.pos.y) < 2;
        if (dl < 1.8 && sameF) {
          this.faceToward(lead.pos.x, lead.pos.z, dt, 4);
        } else {
          this.goTo(ctx, lead.pos.x, lead.pos.z, lead.level, dl > 6 ? 4.4 : 2.7, dt, true);
          if (this.stuck > 4) this.teleportBehind(lead);
        }
        if (this.sayCd <= 0 && dl < 6) this.say(ctx, 'follow');
        if (this.world.inSafeZone(this.pos.x, this.pos.z)) {
          this.state = 'safe';
          this.char.setExpression('happy');
          this.leader = null;
          ctx.onSafe(this);
          this.say(ctx, 'safe');
        }
        break;
      }

      case 'hold':
        this.char.setPose(this.captive ? 'cower' : 'idle');
        if (sameFloor && dp < 4) this.faceToward(p.pos.x, p.pos.z, dt, 3);
        break;

      case 'safe':
        this.char.setPose('idle');
        if (this.safeTarget) {
          const d = this.moveToward(this.safeTarget.x, this.safeTarget.z, 2.2, dt);
          if (d < 0.2) this.yaw = turn(this.yaw, 0, Math.min(1, dt * 3));
        }
        if (this.sayCd <= 0 && dp < 8) this.say(ctx, 'safe');
        break;
      default: break;
    }
    this.sync(dt);
  }

  // Anti-blocage : replace le civil derrière le joueur sur son propre chemin
  teleportBehind(p) {
    const tr = p.trail;
    for (let i = tr.length - 1; i >= 0; i--) {
      if (Math.hypot(tr[i].x - p.pos.x, tr[i].z - p.pos.z) > 2) {
        this.pos.set(tr[i].x, tr[i].y, tr[i].z);
        this.trailIdx = i;
        this.stuck = 0;
        return;
      }
    }
    this.stuck = 0;
  }
}
