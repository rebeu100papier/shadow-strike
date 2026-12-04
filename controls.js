export const ACTIONS = [
  { id: 'forward', label: 'Avancer', def: 'KeyW' },
  { id: 'back', label: 'Reculer', def: 'KeyS' },
  { id: 'left', label: 'Aller à gauche', def: 'KeyA' },
  { id: 'right', label: 'Aller à droite', def: 'KeyD' },
  { id: 'run', label: 'Courir (maintenir)', def: 'ShiftLeft' },
  { id: 'crouch', label: "S'accroupir (maintenir)", def: 'KeyC' },
  { id: 'jump', label: 'Sauter', def: 'Space' },
  { id: 'interact', label: 'Interagir', def: 'KeyE' },
  { id: 'kick', label: 'Enfoncer une porte (coup de pied)', def: 'KeyF' },
  { id: 'reload', label: 'Recharger', def: 'KeyR' },
  { id: 'leanl', label: 'Se pencher à gauche', def: 'KeyZ' },
  { id: 'leanr', label: 'Se pencher à droite', def: 'KeyX' },
  { id: 'light', label: 'Lampe torche', def: 'KeyL' },
  { id: 'flash', label: 'Grenade éblouissante', def: 'KeyH' },
  { id: 'drone', label: 'Drone', def: 'KeyJ' },
  { id: 'radio', label: 'Radio', def: 'KeyT' },
  { id: 'shout', label: 'Sommation / crier', def: 'KeyG' },
  { id: 'view', label: 'Vue 1re / 3e personne', def: 'KeyV' },
  { id: 'nextweapon', label: 'Arme suivante', def: 'KeyQ' },
  { id: 'w1', label: 'Arme 1 (pistolet)', def: 'Digit1' },
  { id: 'w2', label: 'Arme 2 (pistolet-mitrailleur)', def: 'Digit2' },
  { id: 'w3', label: 'Arme 3 (fusil)', def: 'Digit3' },
  { id: 'w4', label: 'Arme 4 (fusil de précision)', def: 'Digit4' },
  { id: 'w5', label: 'Arme 5 (fusil à pompe)', def: 'Digit5' }
];

const KEY = 'shadowstrike.bindings.v3';
const norm = c => (c === 'ShiftRight' ? 'ShiftLeft' : c === 'ControlRight' ? 'ControlLeft' : c);
const ARROWS = { forward: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

function loadBindings() {
  const b = {};
  for (const a of ACTIONS) b[a.id] = a.def;
  try { Object.assign(b, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* défauts */ }
  return b;
}

export class Controls {
  constructor(canvas) {
    this.canvas = canvas;
    this.bind = loadBindings();
    this.down = new Set();
    this.lookX = 0; this.lookY = 0;
    this.enabled = false;
    this.locked = false;
    this.sens = 1;
    this.sensTouch = 1;
    this.skip = 0;
    this.aimScale = 1;   // réduit la sensibilité en visant
    this.mobile = { joyX: 0, joyY: 0, run: false, autoRun: false, crouch: false, fire: false, aim: false, jump: false, leanl: false, leanr: false };
    this.mouse = [false, false, false];
    this.onPress = () => {};
    this.onLockChange = () => {};
    this._capture = null;
    this.layoutMap = null;

    window.addEventListener('keydown', e => this._kd(e));
    window.addEventListener('keyup', e => this.down.delete(norm(e.code)));
    window.addEventListener('blur', () => { this.down.clear(); this.mouse = [false, false, false]; });
    document.addEventListener('mousemove', e => {
      if (!this.enabled) return;
      // regard : verrouillage du pointeur, ou clic maintenu si le verrouillage n'est pas actif
      if (!this.locked && !(this.mouse[0] || this.mouse[2])) return;
      if (this.skip > 0) { this.skip--; return; }
      this.lookX += Math.max(-90, Math.min(90, e.movementX)) * 0.0020 * this.sens * this.aimScale;
      this.lookY += Math.max(-90, Math.min(90, e.movementY)) * 0.0020 * this.sens * this.aimScale;
    });
    canvas.addEventListener('mousedown', e => {
      if (!this.enabled) return;
      e.preventDefault();
      this.mouse[e.button] = true;
      if (!this.locked) this.requestLock();
    });
    window.addEventListener('mouseup', e => { this.mouse[e.button] = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => {
      if (!this.enabled) return;
      e.preventDefault();
      this.onPress(e.deltaY > 0 ? 'nextweapon' : 'prevweapon');
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.skip = 3;   // ignore les 1ers mouvements (sauts parasites au verrouillage)
      this.onLockChange(this.locked);
    });
    if (navigator.keyboard && navigator.keyboard.getLayoutMap) {
      navigator.keyboard.getLayoutMap().then(m => { this.layoutMap = m; }).catch(() => {});
    }
  }

  _kd(e) {
    const code = norm(e.code);
    if (this._capture) {
      e.preventDefault();
      const cb = this._capture; this._capture = null; cb(code);
      return;
    }
    if (!this.enabled) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) e.preventDefault();
    if (e.repeat) return;
    if (code === 'Escape' || code === 'KeyP') { this.onPress('pause'); return; }
    this.down.add(code);
    for (const a of ACTIONS) if (this.bind[a.id] === code) this.onPress(a.id);
  }

  trigger(action) { if (this.enabled) this.onPress(action); }
  capture(cb) { this._capture = cb; }
  cancelCapture() { this._capture = null; }

  rebind(action, code) {
    const prev = this.bind[action];
    for (const a of ACTIONS) if (a.id !== action && this.bind[a.id] === code) this.bind[a.id] = prev;
    this.bind[action] = code;
    try { localStorage.setItem(KEY, JSON.stringify(this.bind)); } catch { /* ignoré */ }
  }
  resetBindings() {
    for (const a of ACTIONS) this.bind[a.id] = a.def;
    try { localStorage.removeItem(KEY); } catch { /* ignoré */ }
  }

  label(code) {
    if (this.layoutMap && this.layoutMap.get(code)) return this.layoutMap.get(code).toUpperCase();
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    const names = { Space: 'ESPACE', ShiftLeft: 'MAJ', ControlLeft: 'CTRL', AltLeft: 'ALT', Tab: 'TAB', Enter: 'ENTRÉE' };
    return names[code] || code;
  }

  isDown(action) {
    const k = this.down.has(this.bind[action]) || (ARROWS[action] && this.down.has(ARROWS[action]));
    if (action === 'run') return k || this.mobile.run || this.mobile.autoRun;
    if (action === 'crouch') return k || this.mobile.crouch;
    if (action === 'jump') return k || this.mobile.jump;
    if (action === 'leanl' || action === 'leanr') return k || this.mobile[action];
    if (action === 'fire') return this.mouse[0] || this.mobile.fire;
    if (action === 'aim') return this.mouse[2] || this.mobile.aim;
    return !!k;
  }

  move() {
    let x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    let y = (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0);
    x += this.mobile.joyX; y += this.mobile.joyY;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }

  addLook(dx, dy, touch) {
    const k = (touch ? 0.0030 * this.sensTouch : 0.0020 * this.sens) * this.aimScale;
    this.lookX += dx * k; this.lookY += dy * k;
  }
  consumeLook() {
    const r = { x: this.lookX, y: this.lookY };
    this.lookX = 0; this.lookY = 0;
    return r;
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* non supporté */ }
  }
  releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }
}
