import { WEAPONS, WEAPON_ORDER } from './weapons.js';

// Équipement du joueur : armes, munitions, rechargement, cadence de tir.
export class Loadout {
  constructor(ids = WEAPON_ORDER, resolve = id => WEAPONS[id]) {
    this.slots = ids.map(id => { const d = resolve(id); return { def: d, mag: d.mag, reserve: d.reserve }; });
    this.idx = 0;
    this.cool = 0;
    this.reload = 0;
    this.switchT = 0;
    this.wasFire = false;
    this.chamber = false;
    this.ammoMul = 1;
  }

  get cur() { return this.slots[this.idx]; }
  get reloading() { return this.reload > 0; }

  select(i) {
    if (i === this.idx || i < 0 || i >= this.slots.length) return false;
    this.idx = i;
    this.reload = 0;
    this.switchT = 0.45;
    this.cool = 0.2;
    return true;
  }
  next(dir = 1) { return this.select((this.idx + dir + this.slots.length) % this.slots.length); }

  startReload() {
    const s = this.cur;
    if (this.reload > 0 || s.mag >= s.def.mag || s.reserve <= 0) return false;
    this.chamber = s.mag > 0;                       // rechargement tactique : plus rapide, 1 balle en chambre
    this.reload = s.def.reload * (this.chamber ? 0.75 : 1);
    return true;
  }

  refill() {
    for (const s of this.slots) { s.mag = s.def.mag; s.reserve = Math.round(s.def.reserve * (this.ammoMul || 1)); }
    this.reload = 0;
  }

  // Renvoie 'fire', 'dry' (chargeur vide) ou 'reloaded' / null.
  update(dt, wantFire) {
    this.cool = Math.max(0, this.cool - dt);
    if (this.switchT > 0) this.switchT -= dt;
    const s = this.cur;
    if (this.reload > 0) {
      this.reload -= dt;
      this.wasFire = wantFire;
      if (this.reload <= 0) {
        this.reload = 0;
        const cap = s.def.mag + (this.chamber && s.def.mag > 1 && s.def.id !== 'shotgun' ? 1 : 0);
        const take = Math.min(cap - s.mag, s.reserve);
        s.mag += take; s.reserve -= take;
        return 'reloaded';
      }
      return null;
    }
    if (this.switchT > 0) { this.wasFire = wantFire; return null; }
    const trigger = s.def.auto ? wantFire : (wantFire && !this.wasFire);
    this.wasFire = wantFire;
    if (!trigger || this.cool > 0) return null;
    if (s.mag > 0) {
      s.mag--;
      this.cool = s.def.interval;
      return 'fire';
    }
    this.cool = 0.25;
    if (!this.startReload()) return 'dry';
    return null;
  }
}
