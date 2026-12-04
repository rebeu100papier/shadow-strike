const KEY = 'shadowstrike.touchlayout.v2';
const DEFAULT_POS = {
  joy: { x: 0.12, y: 0.75 }, fire: { x: 0.88, y: 0.7 }, aim: { x: 0.95, y: 0.52 }, reload: { x: 0.77, y: 0.82 },
  jump: { x: 0.95, y: 0.87 }, crouch: { x: 0.86, y: 0.9 }, interact: { x: 0.76, y: 0.62 }, kick: { x: 0.84, y: 0.48 },
  weapon: { x: 0.68, y: 0.9 }, run: { x: 0.23, y: 0.58 }, shout: { x: 0.12, y: 0.47 }, radio: { x: 0.05, y: 0.52 },
  leanl: { x: 0.64, y: 0.36 }, leanr: { x: 0.72, y: 0.36 }, light: { x: 0.33, y: 0.06 },
  flash: { x: 0.64, y: 0.23 }, drone: { x: 0.72, y: 0.23 },
  view: { x: 0.43, y: 0.06 }, pause: { x: 0.57, y: 0.06 }
};
const BUTTONS = [
  { id: 'interact', label: 'AGIR', title: 'Interagir' },
  { id: 'jump', label: 'SAUT', title: 'Saut' },
  { id: 'crouch', label: 'BAS', title: 'Accroupi' },
  { id: 'run', label: 'COURIR', title: 'Course' },
  { id: 'radio', label: 'RADIO', title: 'Radio' },
  { id: 'shout', label: 'CRIER', title: 'Sommation' },
  { id: 'view', label: 'VUE', title: 'Vue' },
  { id: 'flash', label: 'FLASH', title: 'Grenade éblouissante' },
  { id: 'drone', label: 'DRONE', title: 'Drone' },
  { id: 'leanl', label: '◀ PENCHE', title: 'Se pencher à gauche' },
  { id: 'leanr', label: 'PENCHE ▶', title: 'Se pencher à droite' },
  { id: 'light', label: 'LAMPE', title: 'Lampe torche' },
  { id: 'pause', label: 'PAUSE', title: 'Pause' },
  { id: 'fire', label: 'TIR', title: 'Tirer', big: true },
  { id: 'aim', label: 'VISER', title: 'Viser' },
  { id: 'reload', label: 'RECH.', title: 'Recharger' },
  { id: 'weapon', label: 'ARME', title: 'Changer d\'arme' },
  { id: 'kick', label: 'PIED', title: 'Coup de pied' }
];

export class MobileControls {
  constructor(root, controls) {
    this.root = root;
    this.controls = controls;
    this.editing = false;
    this.onEditDone = null;
    this.joyId = null;
    this.lookId = null;
    this.drag = null;
    this.layout = this.load();
    this.build();
    this.apply();
  }

  load() {
    const base = { scale: 1, pos: JSON.parse(JSON.stringify(DEFAULT_POS)) };
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) { base.scale = s.scale || 1; Object.assign(base.pos, s.pos || {}); }
    } catch { /* défauts */ }
    return base;
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.layout)); } catch { /* ignoré */ } }

  build() {
    const r = this.root;
    r.innerHTML = '';
    this.look = document.createElement('div');
    this.look.className = 'tc-look';
    r.appendChild(this.look);

    this.joy = document.createElement('div');
    this.joy.className = 'tc tc-joy'; this.joy.dataset.id = 'joy';
    this.knob = document.createElement('div');
    this.knob.className = 'tc-knob';
    this.joy.appendChild(this.knob);
    r.appendChild(this.joy);

    this.els = { joy: this.joy };
    for (const b of BUTTONS) {
      const el = document.createElement('div');
      el.className = 'tc tc-btn' + (b.big ? ' big' : ''); el.dataset.id = b.id; el.textContent = b.label; el.title = b.title;
      r.appendChild(el);
      this.els[b.id] = el;
    }

    this.panel = document.createElement('div');
    this.panel.className = 'tc-edit';
    this.panel.innerHTML = `<b>Personnaliser les commandes</b>
      <label>Taille <input type="range" id="tc-scale" min="0.6" max="1.6" step="0.05"></label>
      <span>Faites glisser chaque bouton à l'endroit voulu.</span>
      <div><button id="tc-reset">Réinitialiser</button><button id="tc-done">Terminé</button></div>`;
    r.appendChild(this.panel);
    this.panel.querySelector('#tc-scale').addEventListener('input', e => {
      this.layout.scale = parseFloat(e.target.value); this.apply(); this.save();
    });
    this.panel.querySelector('#tc-reset').addEventListener('click', () => {
      this.layout = { scale: 1, pos: JSON.parse(JSON.stringify(DEFAULT_POS)) };
      this.panel.querySelector('#tc-scale').value = 1; this.apply(); this.save();
    });
    this.panel.querySelector('#tc-done').addEventListener('click', () => this.endEdit());

    // Zone caméra
    this.look.addEventListener('pointerdown', e => {
      if (this.editing || this.lookId !== null) return;
      this.lookId = e.pointerId; this.lx = e.clientX; this.ly = e.clientY;
      this.look.setPointerCapture(e.pointerId);
    });
    this.look.addEventListener('pointermove', e => {
      if (e.pointerId !== this.lookId) return;
      this.controls.addLook(e.clientX - this.lx, e.clientY - this.ly, true);
      this.lx = e.clientX; this.ly = e.clientY;
    });
    const endLook = e => { if (e.pointerId === this.lookId) this.lookId = null; };
    this.look.addEventListener('pointerup', endLook);
    this.look.addEventListener('pointercancel', endLook);

    // Joystick
    this.joy.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (this.editing) return this.startDrag(e, 'joy');
      if (this.joyId !== null) return;
      this.joyId = e.pointerId; this.joy.setPointerCapture(e.pointerId); this.updateJoy(e);
    });
    this.joy.addEventListener('pointermove', e => {
      if (this.editing) return this.moveDrag(e);
      if (e.pointerId === this.joyId) this.updateJoy(e);
    });
    const endJoy = e => {
      if (this.editing) return this.endDrag(e);
      if (e.pointerId !== this.joyId) return;
      this.joyId = null;
      this.controls.mobile.joyX = 0; this.controls.mobile.joyY = 0; this.controls.mobile.autoRun = false;
      this.knob.style.transform = 'translate(-50%,-50%)';
    };
    this.joy.addEventListener('pointerup', endJoy);
    this.joy.addEventListener('pointercancel', endJoy);

    // Boutons
    for (const b of BUTTONS) {
      const el = this.els[b.id];
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (this.editing) return this.startDrag(e, b.id);
        const m = this.controls.mobile;
        if (b.id === 'crouch') { m.crouch = !m.crouch; el.classList.toggle('active', m.crouch); }
        else if (b.id === 'run') { m.run = !m.run; el.classList.toggle('active', m.run); }
        else if (b.id === 'aim') { m.aim = !m.aim; el.classList.toggle('active', m.aim); }
        else if (b.id === 'fire') { m.fire = true; el.classList.add('active'); el.setPointerCapture(e.pointerId); }
        else if (b.id === 'leanl' || b.id === 'leanr') { m[b.id] = !m[b.id]; el.classList.toggle('active', m[b.id]); }
        else if (b.id === 'jump') { m.jump = true; el.setPointerCapture(e.pointerId); this.controls.trigger('jump'); }
        else if (b.id === 'weapon') this.controls.trigger('nextweapon');
        else this.controls.trigger(b.id);
      });
      const stopFire = e => { if (!this.editing && b.id === 'fire') { this.controls.mobile.fire = false; el.classList.remove('active'); } };
      const stopJump = () => { if (b.id === 'jump') this.controls.mobile.jump = false; };
      el.addEventListener('pointerup', stopJump);
      el.addEventListener('pointercancel', stopJump);
      el.addEventListener('pointerup', stopFire);
      el.addEventListener('pointercancel', stopFire);
      el.addEventListener('pointermove', e => { if (this.editing) this.moveDrag(e); });
      el.addEventListener('pointerup', e => { if (this.editing) this.endDrag(e); });
      el.addEventListener('pointercancel', e => { if (this.editing) this.endDrag(e); });
    }
  }

  updateJoy(e) {
    const rc = this.joy.getBoundingClientRect();
    const cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
    const radius = rc.width / 2 * 0.8;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    const k = Math.min(1, d / radius);
    if (d > 0) { dx = dx / d * k; dy = dy / d * k; }
    this.knob.style.transform = `translate(-50%,-50%) translate(${dx * radius}px,${dy * radius}px)`;
    const dead = k < 0.12;
    this.controls.mobile.joyX = dead ? 0 : dx;
    this.controls.mobile.joyY = dead ? 0 : -dy;
    this.controls.mobile.autoRun = k > 0.95;
  }

  apply() {
    const s = this.layout.scale;
    for (const id in this.els) {
      const p = this.layout.pos[id] || DEFAULT_POS[id];
      const el = this.els[id];
      el.style.left = p.x * 100 + '%';
      el.style.top = p.y * 100 + '%';
      el.style.transform = `translate(-50%,-50%) scale(${s})`;
    }
  }

  startDrag(e, id) {
    this.drag = { id, pid: e.pointerId };
    this.els[id].setPointerCapture(e.pointerId);
  }
  moveDrag(e) {
    if (!this.drag || e.pointerId !== this.drag.pid) return;
    const x = Math.max(0.03, Math.min(0.97, e.clientX / window.innerWidth));
    const y = Math.max(0.05, Math.min(0.95, e.clientY / window.innerHeight));
    this.layout.pos[this.drag.id] = { x, y };
    this.apply();
  }
  endDrag(e) {
    if (this.drag && e.pointerId === this.drag.pid) { this.drag = null; this.save(); }
  }

  reset() {
    const m = this.controls.mobile;
    m.joyX = 0; m.joyY = 0; m.run = false; m.autoRun = false; m.crouch = false; m.fire = false; m.aim = false; m.leanl = false; m.leanr = false;
    for (const id of ['run', 'crouch', 'fire', 'aim', 'leanl', 'leanr']) this.els[id].classList.remove('active');
    this.knob.style.transform = 'translate(-50%,-50%)';
    this.joyId = null; this.lookId = null;
  }

  setVisible(v) {
    this.root.classList.toggle('hidden', !v);
    if (v) document.body.classList.add('touch');
    if (!v) this.reset();
  }

  startEdit(onDone) {
    this.editing = true; this.onEditDone = onDone;
    this.root.classList.add('editing');
    this.panel.querySelector('#tc-scale').value = this.layout.scale;
    this.setVisible(true);
  }
  endEdit() {
    this.editing = false;
    this.root.classList.remove('editing');
    this.setVisible(false);
    if (this.onEditDone) this.onEditDone();
  }
}
