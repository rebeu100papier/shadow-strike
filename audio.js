// Audio synthétisé (Web Audio) : aucun fichier externe, spatialisation simple (gain + pan stéréo)
export class AudioSys {
  constructor() {
    this.ctx = null; this.master = null; this.volume = 0.7;
    this.noiseBuf = null; this.musicNodes = null; this.ambNodes = null;
  }

  resume() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const n = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, n, n);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  _out(gain, pan) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p); p.connect(this.master);
    } else g.connect(this.master);
    return g;
  }

  tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this._out(0.0001, pan);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); o.start(t); o.stop(t + dur + 0.03);
  }

  noise(dur, { gain = 0.2, freq = 800, q = 0.7, type = 'lowpass', delay = 0, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this._out(0.0001, pan);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); s.start(t, Math.random() * 0.5, dur + 0.05);
  }

  step(running, crouching) {
    this.noise(0.07, { gain: crouching ? 0.05 : running ? 0.22 : 0.12, freq: crouching ? 400 : 700 });
  }
  door(gain = 1, pan = 0) {
    this.noise(0.35, { gain: 0.2 * gain, freq: 300, pan });
    this.tone(110, 0.25, { type: 'triangle', gain: 0.12 * gain, slideTo: 70, pan });
  }
  radio() {
    this.tone(1400, 0.07, { type: 'square', gain: 0.06 });
    this.tone(1000, 0.09, { type: 'square', gain: 0.06, delay: 0.1 });
    this.noise(0.25, { gain: 0.04, freq: 3000, type: 'bandpass', delay: 0.05 });
  }
  voice(base = 200, gain = 1, pan = 0) {
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.tone(base * (0.8 + Math.random() * 0.5), 0.09, { type: 'triangle', gain: 0.1 * gain, delay: i * 0.11, pan });
  }
  shot(id, gain = 1, pan = 0) {
    const P = {
      pistol: [0.12, 1800, 150, 60], smg: [0.08, 2600, 190, 80],
      rifle: [0.14, 2200, 120, 50], dmr: [0.2, 1500, 100, 40], shotgun: [0.3, 1200, 90, 40]
    }[id] || [0.12, 1800, 150, 60];
    this.noise(P[0], { gain: 0.35 * gain, freq: P[1], pan });
    this.tone(P[2], P[0] + 0.05, { type: 'square', gain: 0.12 * gain, slideTo: P[3], pan });
  }
  kick(gain = 1, pan = 0) { this.noise(0.25, { gain: 0.45 * gain, freq: 220, pan }); this.tone(80, 0.3, { type: 'sawtooth', gain: 0.2 * gain, slideTo: 40, pan }); this.noise(0.12, { gain: 0.25 * gain, freq: 900, pan, delay: 0.05 }); }
  hit() { this.tone(900, 0.06, { type: 'square', gain: 0.08 }); }
  hurt() { this.tone(120, 0.18, { type: 'sawtooth', gain: 0.14, slideTo: 60 }); }
  dry() { this.tone(300, 0.04, { type: 'square', gain: 0.06 }); }
  reload() { this.tone(500, 0.05, { type: 'square', gain: 0.07 }); this.tone(350, 0.06, { type: 'square', gain: 0.07, delay: 0.5 }); this.tone(650, 0.05, { type: 'square', gain: 0.08, delay: 1.0 }); }
  cuff() { this.tone(800, 0.04, { type: 'square', gain: 0.07 }); this.tone(1000, 0.04, { type: 'square', gain: 0.07, delay: 0.08 }); }
  click() { this.tone(600, 0.05, { type: 'square', gain: 0.05 }); }
  success() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', gain: 0.12, delay: i * 0.12 })); }
  fail() { this.tone(300, 0.5, { type: 'sawtooth', gain: 0.1, slideTo: 120 }); }

  ambience(on) {
    if (!this.ctx) return;
    if (on && !this.ambNodes) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noiseBuf; s.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 350;
      const g = this.ctx.createGain(); g.gain.value = 0.05;
      s.connect(f); f.connect(g); g.connect(this.master); s.start();
      this.ambNodes = [s];
    } else if (!on && this.ambNodes) {
      this.ambNodes.forEach(n => { try { n.stop(); } catch { /* déjà arrêté */ } });
      this.ambNodes = null;
    }
  }

  musicMenu(on) {
    if (!this.ctx) return;
    if (on && !this.musicNodes) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 220;
      const g = this.ctx.createGain(); g.gain.value = 0.05;
      lp.connect(g); g.connect(this.master);
      const a = this.ctx.createOscillator(); a.type = 'sawtooth'; a.frequency.value = 55;
      const b = this.ctx.createOscillator(); b.type = 'sawtooth'; b.frequency.value = 82.6;
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.12;
      const lg = this.ctx.createGain(); lg.gain.value = 0.02;
      lfo.connect(lg); lg.connect(g.gain);
      a.connect(lp); b.connect(lp);
      a.start(); b.start(); lfo.start();
      this.musicNodes = [a, b, lfo];
    } else if (!on && this.musicNodes) {
      this.musicNodes.forEach(n => { try { n.stop(); } catch { /* déjà arrêté */ } });
      this.musicNodes = null;
    }
  }
}
