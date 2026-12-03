import { NPC, turn } from './npc.js';
import { WEAPONS, buildGun } from './weapons.js';
import { worldRay } from './combat.js';

export const LOOKS = [
  { uniform: 0x4a2f2a, pants: 0x1e1f24, skin: 0xd2a47c, hair: 0x222222, vest: 0x1a1a1a, helmet: true, helmetColor: 0x2a1f1f },
  { uniform: 0x2f3a2a, pants: 0x25241f, skin: 0xc08a64, hair: 0x111111, vest: 0x2a2a1a, helmet: true, helmetColor: 0x1a2a1a },
  { uniform: 0x3a2a4a, pants: 0x1f1f26, skin: 0x8d5a3c, hair: 0x0a0a0a, vest: 0x1d1d22, helmet: true, helmetColor: 0x30263a },
  { uniform: 0x1f3f8f, pants: 0x141c33, skin: 0xd2a47c, hair: 0x222222, vest: 0x0f1c3d, helmet: true, helmetColor: 0x13234d }
];
const PREF_RANGE = { pistol: 7, smg: 6, rifle: 10, shotgun: 4 };

// Suspect armé. États : guard / patrol (veille), investigate (bruit), combat, search, surrender, cuffed.
// Tout reste non graphique : un suspect touché se rend.
export class Enemy extends NPC {
  constructor(world, def, diff) {
    super(world, { x: def.x, z: def.z, y: (def.level || 0) * 3, yaw: def.yaw ?? 0, look: LOOKS[(def.variant ?? 0) % LOOKS.length] });
    this.name = def.leader ? 'Chef' : 'Suspect';
    this.def = def;
    this.diff = diff;
    this.weaponDef = WEAPONS[def.weapon || 'pistol'];
    this.maxHealth = 100 * diff.hp * (def.hpMul || 1);
    this.health = this.maxHealth;
    this.home = { x: def.x, z: def.z, lvl: def.level || 0, yaw: def.yaw ?? 0 };
    this.route = def.route || null;
    this.ri = 0;
    this.mode = this.route ? 'patrol' : 'guard';
    this.state = this.mode;
    this.thinkT = Math.random() * 0.2;
    this.seeT = 0;
    this.canSee = false;
    this.loseT = 0;
    this.lastKnown = null;
    this.fireCd = 0.5;
    this.burst = 0;
    this.waitT = 0;
    this.scanT = Math.random() * 6;
    this.tgt = null;
    this.path = null;
    this.pi = 0;
    this.repath = 0;
    this.doorT = 0;
    this.aimPitch = 0;
    this.sayCd = 0;
    this.char.setWeapon(buildGun(this.weaponDef.id));
    this.char.setPose('ready');
  }

  get active() { return this.state !== 'surrender' && this.state !== 'cuffed'; }
  get downed() { return !this.active; }

  // --- dégâts ---------------------------------------------------------------
  hurt(dmg, ctx) {
    if (!this.active) return false;
    this.health -= dmg;
    this.char.flash('hit', 0.25);
    if (this.health <= 0) {
      this.state = 'surrender';
      this.char.setWeapon(null);
      this.char.setPose('surrender');
      this.char.setExpression('scared');
      this.path = null;
      ctx.onNeutralised(this);
      return true;
    }
    if (this.state !== 'combat') this.enterCombat(ctx);
    return false;
  }

  interact() {
    if (this.state === 'surrender') {
      this.state = 'cuffed';
      this.char.setPose('cuffed');
      return true;
    }
    return false;
  }

  // --- perception -----------------------------------------------------------
  hear(x, y, z, radius, ctx) {
    if (!this.active || this.state === 'combat') return;
    const dl = Math.abs(this.world.levelOf(y) - this.level);
    const d = Math.hypot(x - this.pos.x, z - this.pos.z) * (1 + dl * 0.6);
    if (d > radius) return;
    this.state = 'investigate';
    this.tgt = null; this.path = null;
    this.invTarget = { x, z, lvl: this.world.levelOf(y) };
    this.waitT = 0;
  }

  enterCombat(ctx) {
    const p = this.target || ctx.targetFor(this);
    if (!p) return;
    if (!this.alarmed) { this.alarmed = true; if (ctx.onAlarm) ctx.onAlarm(this); }
    this.state = 'combat';
    this.lastKnown = { x: p.pos.x, z: p.pos.z, lvl: p.level };
    this.aimT = 0;
    this.loseT = 0;
    this.char.setPose('aim');
    ctx.alert(p.pos, 14, this);
  }

  perceive(ctx) {
    const p = this.target;
    this.canSee = false;
    if (!p || p.dead) return;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dy = p.pos.y - this.pos.y;
    const d = Math.hypot(dx, dz);
    if (Math.abs(dy) > 1.5) return;
    let range = this.diff.sight * (p.crouchAmt > 0.5 ? 0.7 : 1) * (p.speed > 3.5 ? 1.15 : 1);
    if (this.state === 'combat') range *= 1.5;
    if (ctx.sightMul) range *= ctx.sightMul;
    if (d > range) return;
    if (this.state !== 'combat' && d > 2.5) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      if ((dx * fx + dz * fz) / d < 0.5) return;
    }
    const ey = this.pos.y + 1.55, ty = p.pos.y + 1.45 - 0.5 * p.crouchAmt;
    const ddx = p.pos.x - this.pos.x, ddy = ty - ey, ddz = p.pos.z - this.pos.z;
    const dist = Math.hypot(ddx, ddy, ddz);
    const t = worldRay(this.world, this.pos.x, ey, this.pos.z, ddx / dist, ddy / dist, ddz / dist, dist);
    this.canSee = t >= dist - 0.1;
  }

  // --- déplacement : goTo / openDoors hérités de NPC ------------------------

  scan(dt, base) {
    this.scanT += dt;
    this.yaw = turn(this.yaw, base + Math.sin(this.scanT * 0.6) * 0.7, Math.min(1, dt * 2));
  }

  // --- boucle ---------------------------------------------------------------
  update(dt, ctx) {
    this.speed = 0;
    if (!this.active) { this.sync(dt); return; }
    if (this.stunT > 0) { this.stunT -= dt; this.char.flash('hit', 0.2); this.sync(dt); return; }
    const p = this.target = ctx.targetFor(this);
    if (!p) this.canSee = false;
    if (!p && this.state === 'combat') this.returnHome();
    this.thinkT -= dt;
    this.fireCd -= dt;
    this.sayCd -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.15 + Math.random() * 0.05;
      this.perceive(ctx);
      if (p && this.canSee) {
        this.seeT += 0.17;
        const dist = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
        const need = this.diff.react * (0.35 + dist / 25);
        if (this.state !== 'combat' && this.seeT > need) this.enterCombat(ctx);
        if (this.state === 'combat') this.lastKnown = { x: p.pos.x, z: p.pos.z, lvl: p.level };
      } else {
        this.seeT = Math.max(0, this.seeT - 0.1);
      }
    }

    switch (this.state) {
      case 'guard':
        this.char.setPose('ready');
        this.scan(dt, this.home.yaw);
        break;

      case 'patrol': {
        this.char.setPose('ready');
        if (this.waitT > 0) { this.waitT -= dt; this.scan(dt, this.yaw); break; }
        const r = this.route[this.ri];
        if (this.goTo(ctx, r[0], r[1], r[2] || this.home.lvl, 1.6, dt)) {
          this.ri = (this.ri + 1) % this.route.length;
          this.waitT = 1.5 + Math.random();
          this.tgt = null;
        }
        break;
      }

      case 'investigate': {
        this.char.setPose('ready');
        const t = this.invTarget;
        if (this.waitT > 0) {
          this.waitT -= dt; this.scan(dt, this.yaw);
          if (this.waitT <= 0) this.returnHome();
          break;
        }
        if (this.goTo(ctx, t.x, t.z, t.lvl, 2.3, dt)) this.waitT = 3;
        break;
      }

      case 'combat': {
        if (!p) break;
        this.char.setPose('aim');
        const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
        const dist = Math.hypot(dx, dz);
        if (this.canSee) {
          this.loseT = 0;
          this.faceToward(p.pos.x, p.pos.z, dt, 9);
          this.aimPitch = Math.atan2((p.pos.y + 1.3) - (this.pos.y + 1.35), Math.max(dist, 0.5));
          const pref = PREF_RANGE[this.weaponDef.id] || 7;
          if (dist > pref + 1.5) {
            this.goTo(ctx, p.pos.x, p.pos.z, p.level, 3.0, dt, true);
          } else {
            this.path = null;
          }
          this.aimT += dt;
          if (this.aimT > this.diff.react * 0.5 && this.fireCd <= 0) this.fire(ctx);
          if (this.sayCd <= 0) { this.sayCd = 8 + Math.random() * 6; ctx.shout(this, (this.def.variant === 3 ? ['POLICE ! Rendez-vous !', 'Lâchez votre arme !', 'Suspect en vue !'] : ['Police ? Restez où vous êtes !', 'Il est là !', 'Il est armé, tirez !'])[Math.floor(Math.random() * 3)]); }
        } else {
          this.aimT = 0;
          this.loseT += dt;
          this.aimPitch = 0;
          if (this.loseT > 0.8 && this.lastKnown) {
            const k = this.lastKnown;
            if (this.goTo(ctx, k.x, k.z, k.lvl, 3.0, dt, false)) { this.state = 'search'; this.waitT = 5; this.searchT = 0; }
          }
          if (this.loseT > 14) this.returnHome();
        }
        break;
      }

      case 'return':
        this.char.setPose('ready');
        if (this.goTo(ctx, this.home.x, this.home.z, this.home.lvl, 1.8, dt)) this.state = 'guard';
        break;

      case 'search':
        this.char.setPose('ready');
        this.waitT -= dt;
        this.scan(dt, this.yaw);
        if (this.waitT <= 0) this.returnHome();
        break;
      default: break;
    }
    this.sync(dt);
  }

  fire(ctx) {
    const w = this.weaponDef;
    this.char.flash('shoot', 0.12);
    ctx.enemyFire(this);
    if (w.auto) {
      this.burst++;
      if (this.burst >= 3 + Math.floor(Math.random() * 3)) { this.burst = 0; this.fireCd = 0.7 + Math.random() * 0.6; }
      else this.fireCd = w.interval * 1.6;
    } else {
      this.fireCd = w.interval * 1.4 + 0.35 + Math.random() * 0.4;
    }
  }

  returnHome() {
    this.state = this.mode;
    this.aimPitch = 0;
    this.tgt = null; this.path = null;
    this.waitT = 0;
    this.seeT = 0;
    if (this.mode === 'guard') this.state = 'return';
  }
}
