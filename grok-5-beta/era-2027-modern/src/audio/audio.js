// Procedural Web Audio engine for Tank Wars Evolution. No assets, no dependencies.

const MAX_VOICES = 28, MUSIC = 0.22;
const clamp = (v, lo = 0, hi = 1, d = lo) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const rand = (a, b) => a + Math.random() * (b - a);
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const quiet = (p) => { if (p && p.catch) p.catch(() => {}); };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Per-sound mix: [gain, reverb send, max concurrent, min retrigger gap (s), cheap panning, priority]
const MIX = {
  fire: [0.8, 0.35, 4, 0.03, 0, 2], railgun: [0.75, 0.45, 3, 0.05, 0, 3],
  explode: [0.9, 0.4, 8, 0, 0, 3], nuke: [1.0, 0.6, 2, 0.2, 0, 5],
  dirt: [0.7, 0.2, 4, 0.04, 0, 1], quake: [0.45, 0.4, 2, 0.3, 0, 4],
  napalm: [0.55, 0.3, 3, 0.1, 0, 2], split: [1.1, 0.3, 3, 0.05, 0, 2],
  bounce: [0.7, 0.2, 4, 0.04, 1, 1], dig: [0.45, 0.15, 3, 0.1, 0, 1],
  homing: [0.9, 0.3, 3, 0.1, 0, 2], shield: [0.5, 0.45, 3, 0.08, 0, 2],
  shieldBreak: [0.8, 0.5, 3, 0.08, 0, 3], deflect: [0.8, 0.35, 4, 0.04, 0, 2],
  kill: [0.85, 0.5, 3, 0.1, 0, 4], splash: [0.7, 0.25, 3, 0.06, 0, 1],
  parachute: [0.6, 0.2, 3, 0.08, 1, 1], land: [0.6, 0.2, 4, 0.05, 1, 1],
  repair: [0.9, 0.35, 2, 0.1, 0, 2], tracer: [0.8, 0.25, 3, 0.06, 1, 0],
  move: [0.3, 0.1, 2, 0.12, 1, 0], ui: [0.6, 0.05, 3, 0.02, 1, 2],
  uiConfirm: [0.6, 0.15, 2, 0.05, 1, 2], uiBack: [0.6, 0.12, 2, 0.05, 1, 2],
  buy: [0.6, 0.25, 2, 0.08, 1, 2], error: [0.5, 0.08, 2, 0.1, 1, 2],
  turn: [0.6, 0.4, 2, 0.2, 1, 3], win: [0.8, 0.5, 1, 0.5, 1, 5],
  tick: [0.5, 0.05, 2, 0.04, 1, 1], whoosh: [0.35, 0.3, 3, 0.06, 0, 1],
  replay: [0.7, 0.4, 1, 0.3, 1, 3],
};

// Am9, Fmaj7, Cmaj7, G6sus: slow, spacious progression.
const CHORDS = [[45, 52, 55, 59, 60], [41, 48, 52, 57, 64], [48, 55, 59, 62, 64], [43, 50, 57, 60, 64]];
const SCALE = [69, 72, 74, 76, 79, 81, 84];

export class GameAudio {
  constructor() {
    Object.assign(this, {
      ctx: null, ready: false, paused: false, vol: 0.8, musicVol: 0.5,
      wind: 0, windApplied: 0, musicOn: false, timer: null, bar: 0, nextBar: 0,
      lx: 600, ly: 300, lz: 900, voices: [], last: Object.create(null),
    });
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC({ latencyHint: 'interactive' });
        try { this._build(); this.ready = true; } catch (e) {
          quiet(this.ctx.close()); this.ctx = null; return;
        }
      }
      if (this.paused) return;
      if (this.ctx.state !== 'running') {
        quiet(this.ctx.resume());
        // A one-sample buffer started inside the gesture unlocks older WebKit.
        const s = this.ctx.createBufferSource();
        s.buffer = this.ctx.createBuffer(1, 1, 22050);
        s.connect(this.ctx.destination);
        s.start(0);
      }
      this._syncMusic();
    } catch (e) { /* audio is optional */ }
  }

  setVolume(master, music) {
    try {
      this.vol = clamp(master, 0, 1, this.vol);
      this.musicVol = clamp(music, 0, 1, this.musicVol);
      if (!this.ready) return;
      this._set(this.master.gain, this.vol * this.vol * 0.5, 0.03);
      this._set(this.musicBus.gain, this.musicVol * this.musicVol * MUSIC, 0.1);
    } catch (e) { /* ignore */ }
  }

  setListener(x, y, z) {
    // Panners are placed relative to this point, so per-frame updates touch no audio nodes.
    if (Number.isFinite(x)) this.lx = x;
    if (Number.isFinite(y)) this.ly = y;
    if (Number.isFinite(z)) this.lz = z;
  }

  play(name, x, y, opts = {}) {
    if (!this.ready || this.paused) return;
    let v = null;
    try {
      if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(MIX, name)) return;
      const o = opts || {};
      const i = clamp(o.intensity, 0, 1, 0.5);
      const size = clamp(o.size, 1, 1000, 20 + i * 80);
      v = this._voice(name, x, y, i);
      if (!v) return;
      // s: normalized size, p: pitch scale (bigger is lower)
      const s = clamp(Math.log2(size / 10) / 5, 0, 1);
      SOUNDS[name](this, v, i, s, (1.25 - s * 0.5) * rand(0.95, 1.05));
    } catch (e) { /* ignore */ }
    if (v) this._finish(v);
  }

  setWind(strength) {
    try {
      this.wind = clamp(strength, -1, 1, 0);
      if (this.ready && Math.abs(this.wind - this.windApplied) > 0.01) this._applyWind();
    } catch (e) { /* ignore */ }
  }

  setMusic(on) {
    try {
      this.musicOn = !!on;
      if (this.ready) this._syncMusic();
    } catch (e) { /* ignore */ }
  }

  suspend() {
    try {
      if (!this.ready) return;
      this.paused = true;
      this._stopTimer();
      quiet(this.ctx.suspend());
    } catch (e) { /* ignore */ }
  }

  resume() {
    try {
      if (!this.ready) return;
      this.paused = false;
      quiet(this.ctx.resume());
      this._syncMusic();
    } catch (e) { /* ignore */ }
  }

  _gain(g, dest) {
    const n = this.ctx.createGain();
    n.gain.value = g;
    if (dest) n.connect(dest);
    return n;
  }

  _filter(type, f, q, dest) {
    const n = this.ctx.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q;
    if (dest) n.connect(dest);
    return n;
  }

  _set(param, val, tc = 0.05) {
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(val, t, tc);
  }

  _comp(th, knee, ratio, att, rel, dest) {
    const c = this.ctx.createDynamicsCompressor();
    c.threshold.value = th; c.knee.value = knee; c.ratio.value = ratio;
    c.attack.value = att; c.release.value = rel;
    c.connect(dest);
    return c;
  }

  _curve(fn, n = 1024) {
    const c = new Float32Array(n);
    for (let k = 0; k < n; k++) c[k] = fn((k / (n - 1)) * 2 - 1);
    return c;
  }

  _build() {
    const c = this.ctx;
    // Soft ceiling: linear to 0.7, then eases toward 0.98. Input is halved so it covers ±2.
    const clip = c.createWaveShaper();
    clip.curve = this._curve((u) => {
      const a = Math.abs(u * 2);
      return Math.sign(u) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
    }, 2048);
    clip.connect(c.destination);
    this.master = this._gain(this.vol * this.vol * 0.5, clip);
    const limiter = this._comp(-6, 0, 20, 0.002, 0.15, this._gain(0.75, this.master));
    const mix = this._gain(0.6, this._comp(-18, 12, 3, 0.01, 0.3, limiter));
    this.sfx = this._gain(0.7, mix);
    this.duck = this._gain(1, mix);
    this.musicBus = this._gain(this.musicVol * this.musicVol * MUSIC, this.duck);
    this.musicFade = this._gain(0, this.musicBus);
    this.drive = this._curve((u) => Math.tanh(u * 3));

    this.verb = c.createConvolver();
    this.verb.buffer = this._impulse(3.2);
    this.verb.connect(this._gain(0.6, mix));
    this.musicBus.connect(this._gain(0.6, this.verb));

    this.buf = {
      white: this._noiseBuf(3, () => Math.random() * 2 - 1),
      brown: this._noiseBuf(4, (() => { let b = 0; return () => { b = (b + 0.04 * (Math.random() * 2 - 1)) / 1.02; return clamp(b * 4, -1, 1); }; })()),
      crackle: this._noiseBuf(3, this._grains(0.0012, 0.985, 1)),
      debris: this._noiseBuf(3, this._grains(0.0005, 0.997, 1)),
    };
    this._buildWind();
  }

  _grains(rate, decay, amp) {
    let e = 0;
    return () => {
      if (Math.random() < rate) e = Math.max(e, rand(0.2, amp));
      e *= decay;
      return (Math.random() * 2 - 1) * e;
    };
  }

  _noiseBuf(sec, fn) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * sec), fade = 2048;
    const b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let k = 0; k < n; k++) d[k] = fn();
    // Crossfade the loop seam.
    for (let k = 0; k < fade; k++) {
      const w = k / fade;
      d[k] = d[k] * w + fn() * (1 - w);
    }
    return b;
  }

  _impulse(sec) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * sec);
    const b = this.ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let k = 0; k < n; k++) {
        const t = k / n;
        // Tail darkens as it decays, like an open valley.
        lp += (0.6 - 0.55 * Math.sqrt(t)) * ((Math.random() * 2 - 1) - lp);
        d[k] = lp * Math.exp(-6.5 * t) * Math.min(1, k / (sr * 0.03)) * (1 - t);
      }
      // Discrete early reflections off distant terrain.
      for (let r = 0; r < 8; r++) {
        const at = Math.floor(sr * rand(0.012, 0.35));
        for (let k = 0; k < 200; k++) d[at + k] += (Math.random() * 2 - 1) * 0.5 * (1 - r / 10) * (1 - k / 200);
      }
    }
    return b;
  }

  _loop(buf, dest, rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.connect(dest);
    s.start(0, Math.random() * buf.duration);
    return s;
  }

  _lfo(rate, depth, param, t0 = this.ctx.currentTime, t1) {
    const o = this.ctx.createOscillator();
    o.frequency.value = rate;
    o.connect(this._gain(depth, param));
    o.start(t0);
    if (t1) o.stop(t1);
    return o;
  }

  _buildWind() {
    const c = this.ctx;
    this.windGain = this._gain(0, this.duck);
    this.windPan = c.createStereoPanner ? c.createStereoPanner() : this._gain(1);
    this.windPan.connect(this.windGain);
    const gust = this._gain(0.75, this.windPan);
    this._lfo(0.13, 0.25, gust.gain);
    this.windLow = this._filter('bandpass', 300, 0.8, gust);
    this.windHigh = this._filter('bandpass', 900, 4, this._gain(0.25, gust));
    this._lfo(0.21, 90, this.windLow.frequency);
    this._lfo(0.09, 250, this.windHigh.frequency);
    this._loop(this.buf.brown, this._gain(1.5, this.windLow));
    this._loop(this.buf.white, this.windHigh, 0.8);
    this._applyWind();
  }

  _applyWind() {
    const a = Math.abs(this.wind);
    this.windApplied = this.wind;
    this._set(this.windGain.gain, 0.05 + 0.22 * a ** 1.3, 0.8);
    this._set(this.windLow.frequency, 220 + 500 * a, 0.8);
    this._set(this.windHigh.frequency, 700 + 1100 * a, 0.8);
    if (this.windPan.pan) this._set(this.windPan.pan, this.wind * 0.4, 0.8);
  }

  // ---------- voices ----------

  _voice(name, x, y, i) {
    const c = this.ctx, now = c.currentTime;
    const m = MIX[name], gain = m[0], send = m[1], max = m[2], gap = m[3], cheap = m[4], prio = m[5];
    if (now - (this.last[name] ?? -1) < gap) return null;
    this.voices = this.voices.filter((v) => v.end > now);
    const same = this.voices.filter((v) => v.name === name);
    if (same.length >= max) this._steal(same[0]);
    if (this.voices.length >= MAX_VOICES) {
      let victim = this.voices[0];
      for (const v of this.voices) if (v.prio < victim.prio) victim = v;
      if (victim.prio > prio) return null;
      this._steal(victim);
    }
    this.last[name] = now;

    // Headroom scales down as heavy voices pile up.
    let load = 0;
    for (const v of this.voices) if (now - v.t < 0.6) load += v.weight;
    const level = gain * (0.55 + 0.6 * i) / Math.sqrt(1 + load * 0.7);
    const out = this._gain(level);
    const v = { name, prio, t: now + 0.005, end: now, out, nodes: [out], weight: prio >= 3 ? 1 : 0.3 };

    let dest = this.sfx;
    if (Number.isFinite(x)) {
      const p = c.createPanner();
      p.panningModel = cheap || this.voices.length > 12 ? 'equalpower' : 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 400; p.maxDistance = 5000; p.rolloffFactor = 0.8;
      // Depth is compressed so a camera at z≈900 still gives clear left/right placement.
      const dx = clamp(x - this.lx, -3000, 3000, 0);
      const dy = clamp((Number.isFinite(y) ? y : this.ly) - this.ly, -3000, 3000, 0) * 0.6;
      const dz = -Math.max(150, Math.min(3000, Math.abs(this.lz)) * 0.35);
      if (p.positionX) { p.positionX.value = dx; p.positionY.value = dy; p.positionZ.value = dz; }
      else p.setPosition(dx, dy, dz);
      p.connect(this.sfx);
      v.nodes.push(p);
      dest = p;
    }
    out.connect(dest);
    const s = this._gain(send, this.verb);
    out.connect(s);
    v.nodes.push(s);
    this.voices.push(v);
    return v;
  }

  _steal(v) {
    this.voices.splice(this.voices.indexOf(v), 1);
    this._set(v.out.gain, 0, 0.015);
    setTimeout(() => this._free(v), 120);
  }

  _free(v) {
    for (const n of v.nodes) { try { n.disconnect(); } catch (e) { /* ignore */ } }
    v.nodes = [];
  }

  _finish(v) {
    if (v.tail) v.tail.onended = () => this._free(v);
    else this._free(v);
  }

  _duck(amount, hold) {
    const g = this.duck.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(amount, t, 0.03);
    g.setTargetAtTime(1, t + hold, 0.6);
  }

  // ---------- synthesis primitives ----------

  _env(v, t, a, d, g, dest, hold = 0) {
    const n = this.ctx.createGain(), p = n.gain, t0 = v.t + t;
    p.value = 0;
    p.setValueAtTime(0.0001, t0);
    p.linearRampToValueAtTime(Math.max(g, 0.0002), t0 + a);
    if (hold) p.setValueAtTime(Math.max(g, 0.0002), t0 + a + hold);
    p.exponentialRampToValueAtTime(0.0001, t0 + a + hold + d);
    n.connect(dest || v.out);
    return n;
  }

  _sweep(param, f0, f1, t0, d) {
    const lim = (f) => clamp(f, 10, 18000, 440);
    param.setValueAtTime(lim(f0), t0);
    if (f1 !== f0) param.exponentialRampToValueAtTime(lim(f1), t0 + d);
  }

  // Oscillator with pitch sweep. o: {a, hold, lp, dest, vib:[rate,hz], det}
  _tone(v, type, f0, f1, t, d, g, o = {}) {
    const a = o.a || 0.004, len = a + (o.hold || 0) + d, t0 = v.t + t;
    let dest = this._env(v, t, a, d, g, o.dest, o.hold);
    if (o.lp) dest = this._filter('lowpass', o.lp, 1, dest);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    if (o.det) osc.detune.value = o.det;
    this._sweep(osc.frequency, f0, f1, t0, o.glide || len);
    if (o.vib) this._lfo(o.vib[0], o.vib[1], osc.frequency, t0, t0 + len + 0.02);
    osc.connect(dest);
    this._run(v, osc, t0, len);
  }

  // Filtered noise with cutoff sweep. o: {a, hold, q, buf, dest, rate, am:[rate,depth]}
  _noise(v, type, f0, f1, t, d, g, o = {}) {
    const a = o.a || 0.003, len = a + (o.hold || 0) + d, t0 = v.t + t;
    let dest = this._env(v, t, a, d, g, o.dest, o.hold);
    if (o.am) {
      dest = this._gain(1 - o.am[1], dest);
      this._lfo(o.am[0], o.am[1], dest.gain, t0, t0 + len + 0.02);
    }
    const f = this._filter(type, f0, o.q || 0.8, dest);
    this._sweep(f.frequency, f0, f1, t0, len);
    const s = this.ctx.createBufferSource();
    s.buffer = this.buf[o.buf || 'white']; s.loop = true;
    s.playbackRate.value = o.rate || 1;
    s.connect(f);
    this._run(v, s, t0, len, Math.random() * s.buffer.duration);
  }

  _run(v, src, t0, len, offset) {
    if (offset === undefined) src.start(t0); else src.start(t0, offset);
    src.stop(t0 + len + 0.02);
    if (t0 + len >= v.end) { v.end = t0 + len; v.tail = src; }
  }

  _grit(v, amt = 2, lp = 2500) {
    const w = this.ctx.createWaveShaper();
    w.curve = this.drive;
    w.connect(this._gain(0.45, this._filter('lowpass', lp, 0.7, v.out)));
    return this._gain(amt, w);
  }

  _bell(v, m, t, d, g, dest) {
    const f = mtof(m);
    this._tone(v, 'sine', f, f, t, d, g, { dest });
    this._tone(v, 'sine', f * 2.01, f * 2.01, t, d * 0.5, g * 0.3, { dest });
    this._tone(v, 'triangle', f * 3.99, f * 3.99, t, d * 0.2, g * 0.08, { dest });
  }

  _arp(v, notes, step, d, g, t = 0) {
    notes.forEach((m, k) => this._bell(v, m, t + k * step, d, g));
  }

  _metal(v, f, t, d, g) {
    [1, 1.47, 2.09, 2.76, 3.93].forEach((r, k) => this._tone(v, 'sine', f * r, f * r * 0.995, t, d / (1 + k * 0.5), g / (1 + k * 0.6), { a: 0.001 }));
  }

  _blast(v, s, i, p, t = 0, k = 1) {
    const len = (0.7 + s * 1.8 + i * 0.5) * k, grit = this._grit(v, 1.5 + i * 2, 1800 + i * 1500);
    this._tone(v, 'sine', 130 * p, 28, t, 0.45 + s * 0.7, 1.0, { a: 0.003, glide: 0.4 });            // sub thump
    this._tone(v, 'triangle', 220 * p, 45, t, 0.18, 0.5, { dest: grit });                // punch
    this._noise(v, 'highpass', 1800, 900, t, 0.07 + s * 0.05, 0.55, { a: 0.001 });       // crack
    this._noise(v, 'lowpass', 5000 * p, 90, t, len, 0.9, { dest: grit, q: 1.2 });        // body
    this._noise(v, 'lowpass', 500, 60, t + 0.02, len * 1.6, 1.6, { buf: 'brown', a: 0.03 }); // rumble
    this._noise(v, 'bandpass', 3500, 1200, t + 0.05, len * 1.1, 2.2, { buf: 'crackle', a: 0.04, rate: rand(0.8, 1.3) });
    this._noise(v, 'bandpass', 1100, 400, t + 0.2, len * 1.3, 2.0, { buf: 'debris', a: 0.15, q: 1.5 });
    const n = 2 + Math.round(s * 4);
    for (let j = 0; j < n; j++) {
      const f = rand(300, 1400);
      this._noise(v, 'bandpass', f, f * 0.7, t + rand(0.25, 0.4 + len), rand(0.04, 0.12), rand(0.2, 0.5), { q: 4 });
    }
  }

  // ---------- generative score ----------

  _stopTimer() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  _syncMusic() {
    const on = this.musicOn && !this.paused;
    this._set(this.musicFade.gain, this.musicOn ? 1 : 0, this.musicOn ? 1.2 : 0.5);
    if (on && !this.timer) {
      this.timer = setInterval(() => { try { this._schedule(); } catch (e) { /* ignore */ } }, 500);
      this._schedule();
    } else if (!on) this._stopTimer();
  }

  _schedule() {
    const now = this.ctx.currentTime;
    if (this.nextBar < now) this.nextBar = now + 0.1;
    if (this.nextBar > now + 1.5) return;
    const bus = this._gain(1, this.musicFade);
    const v = { t: this.nextBar, end: 0, out: bus, nodes: [bus] };
    const chord = CHORDS[this.bar++ % CHORDS.length], L = 8;
    const pad = this._filter('lowpass', 500, 1.5, bus);
    pad.frequency.setValueAtTime(350, v.t);
    pad.frequency.linearRampToValueAtTime(rand(800, 1300), v.t + L * 0.5);
    pad.frequency.linearRampToValueAtTime(300, v.t + L + 3);
    chord.forEach((m, k) => {
      const f = mtof(m);
      for (const det of [-7, 7]) this._tone(v, k ? 'sawtooth' : 'triangle', f, f, k * 0.15, 3.5, k ? 0.05 : 0.16, { a: 2.8, hold: L - 3.5, det, dest: pad });
    });
    const sub = mtof(chord[0] - 12);
    this._tone(v, 'sine', sub, sub, 0, 3, 0.22, { a: 2, hold: L - 3 });
    // Sparse melodic fragments drawn from chord tones and the pentatonic scale.
    const count = Math.floor(rand(2, 6));
    for (let k = 0; k < count; k++) {
      const m = Math.random() < 0.6 ? pick(chord.slice(1)) + 24 : pick(SCALE);
      this._bell(v, m, 1 + Math.floor(rand(0, 12)) * 0.5, rand(2, 3.5), rand(0.04, 0.08));
    }
    if (this.bar % 2 === 0) this._noise(v, 'bandpass', 400, 1600, 2, 3, 0.05, { a: 3, q: 3 });
    this._finish(v);
    this.nextBar += L;
  }
}

const SOUNDS = {
  fire(A, v, i, s, p) {
    const grit = A._grit(v, 2.5, 3000);
    A._tone(v, 'sine', 180 * p, 40, 0, 0.3 + i * 0.25, 1);
    A._tone(v, 'square', 140 * p, 50, 0, 0.12, 0.35, { dest: grit });
    A._noise(v, 'highpass', 2500, 1500, 0, 0.05, 0.6, { a: 0.001 });
    A._noise(v, 'lowpass', 6000, 200, 0, 0.4 + i * 0.5, 0.9, { dest: grit });
    A._noise(v, 'lowpass', 600, 80, 0.03, 0.8 + i * 0.6, 1.3, { buf: 'brown', a: 0.02 });
    A._metal(v, 420 * p, 0.01, 0.25, 0.08);
  },
  railgun(A, v, i, s, p) {
    const grit = A._grit(v, 3, 6000);
    A._tone(v, 'sawtooth', 300, 2400, 0, 0.04, 0.2, { a: 0.06, lp: 4000, glide: 0.08 });
    const t = 0.08;
    A._tone(v, 'sawtooth', 3200, 60, t, 0.6, 0.5, { dest: grit, glide: 0.35 });
    A._tone(v, 'sine', 160, 30, t, 0.8, 1);
    A._noise(v, 'highpass', 4000, 2000, t, 0.25, 0.8, { a: 0.001 });
    A._noise(v, 'bandpass', 6000, 300, t, 1.2, 0.8, { q: 3 });
    A._tone(v, 'sine', 1800 * p, 1750 * p, t, 1.4, 0.12, { vib: [31, 60] });
    A._noise(v, 'highpass', 3000, 2000, t, 1, 2.5, { buf: 'crackle', rate: 2 });
    A._duck(0.5, 0.4);
  },
  explode(A, v, i, s, p) {
    A._blast(v, s, i, p);
    if (s > 0.5 || i > 0.7) A._duck(0.55, 0.4);
  },
  nuke(A, v, i, s, p) {
    A._duck(0.2, 3);
    A._noise(v, 'highpass', 6000, 1000, 0, 0.4, 0.7, { a: 0.001 });
    A._blast(v, 1, 1, 0.7, 0.05, 1.8);
    A._tone(v, 'sine', 70, 20, 0.05, 4.5, 0.8, { a: 0.02, hold: 0.6 });
    A._noise(v, 'lowpass', 900, 50, 0.3, 5, 1.5, { buf: 'brown', a: 0.6, hold: 1, am: [5, 0.3] });
    A._noise(v, 'bandpass', 300, 120, 0.8, 4.5, 1.2, { a: 1.2, q: 1.5, am: [0.7, 0.4] });
    A._blast(v, 0.8, 0.6, 0.6, 0.7, 1.2);
    A._noise(v, 'bandpass', 2500, 600, 1, 4, 2, { buf: 'crackle', a: 0.8 });
  },
  dirt(A, v, i, s, p) {
    A._tone(v, 'sine', 110 * p, 40, 0, 0.35, 0.9);
    A._noise(v, 'lowpass', 900, 120, 0, 0.6 + s * 0.6, 1.8, { buf: 'brown', a: 0.01 });
    A._noise(v, 'bandpass', 700, 250, 0.05, 0.9 + s, 2.5, { buf: 'debris', a: 0.08, rate: 1.5 });
    for (let k = 0; k < 6; k++) A._noise(v, 'lowpass', rand(500, 1200), 150, rand(0.1, 0.8), 0.1, 0.6, { q: 2 });
  },
  quake(A, v, i, s, p) {
    const h = 1.5 + i * 2 + s;
    A._duck(0.4, h);
    A._noise(v, 'lowpass', 260, 90, 0, 1.5, 1.6, { buf: 'brown', a: 0.5, hold: h, am: [7, 0.35] });
    A._noise(v, 'lowpass', 400, 100, 0.2, 1.2, 0.9, { buf: 'brown', a: 0.6, hold: h, am: [3.1, 0.4], rate: 0.7 });
    A._tone(v, 'sine', 42, 30, 0, 1.2, 0.45, { a: 0.5, hold: h, vib: [6, 6] });
    A._tone(v, 'sawtooth', 55, 40, 0, 1, 0.3, { a: 0.6, hold: h, lp: 160, vib: [9, 5] });
    A._noise(v, 'bandpass', 800, 400, 0.3, 1, 2.2, { buf: 'debris', a: 0.5, hold: h, rate: 1.4 });
  },
  napalm(A, v, i, s, p) {
    const h = 1 + i * 1.5 + s;
    A._tone(v, 'sine', 100, 35, 0, 0.5, 0.8);
    A._noise(v, 'lowpass', 200, 2500, 0, 0.7, 0.9, { a: 0.15 });
    A._noise(v, 'lowpass', 900, 300, 0.1, 1.2, 1.2, { buf: 'brown', a: 0.2, hold: h, am: [11, 0.3] });
    A._noise(v, 'bandpass', 600, 350, 0.1, 1, 0.5, { a: 0.3, hold: h, am: [6.3, 0.4] });
    A._noise(v, 'highpass', 1500, 1000, 0.05, 1.2, 3, { buf: 'crackle', a: 0.1, hold: h, rate: 1.6 });
    A._noise(v, 'bandpass', 3000, 2000, 0.2, 1, 2.5, { buf: 'crackle', a: 0.3, hold: h, rate: 0.9 });
  },
  split(A, v, i, s, p) {
    A._noise(v, 'bandpass', 2500, 800, 0, 0.15, 1);
    A._metal(v, 900 * p, 0, 0.2, 0.15);
    for (let k = 0; k < 5; k++) {
      const t = 0.04 + k * 0.045, f = rand(500, 900);
      A._tone(v, 'sine', f, f * 0.4, t, 0.1, 0.5);
      A._noise(v, 'bandpass', 3000, 1200, t, 0.3, 0.35, { q: 3, a: 0.03 });
    }
  },
  bounce(A, v, i, s, p) {
    A._tone(v, 'sine', 160 * p, 70 * p, 0, 0.18, 0.9);
    A._tone(v, 'triangle', 260 * p, 420 * p, 0.01, 0.2, 0.3, { vib: [25, 20] });
    A._noise(v, 'lowpass', 1500, 300, 0, 0.06, 0.6);
    A._metal(v, 600 * p, 0, 0.15, 0.08);
  },
  dig(A, v, i, s, p) {
    const h = 0.5 + i * 0.8;
    A._tone(v, 'sawtooth', 70 * p, 95 * p, 0, 0.3, 0.5, { a: 0.08, hold: h, lp: 700, vib: [23, 8] });
    A._tone(v, 'square', 141 * p, 180 * p, 0, 0.3, 0.15, { a: 0.08, hold: h, lp: 1200, vib: [31, 10] });
    A._noise(v, 'bandpass', 900, 500, 0, 0.3, 0.9, { a: 0.05, hold: h, am: [17, 0.45], q: 1.5 });
    A._noise(v, 'bandpass', 1500, 700, 0, 0.4, 3, { buf: 'debris', a: 0.05, hold: h, rate: 2.5 });
  },
  homing(A, v, i, s, p) {
    [0, 0.12, 0.22, 0.3].forEach((t, k) => A._tone(v, 'square', 1400 + k * 200, 1400 + k * 200, t, 0.06, 0.18, { lp: 4000 }));
    A._tone(v, 'sine', 2400, 2400, 0.38, 0.3, 0.25, { hold: 0.1 });
    A._tone(v, 'sawtooth', 300, 1100, 0.1, 0.5, 0.15, { a: 0.3, hold: 0.2, lp: 2000, vib: [14, 30] });
    A._noise(v, 'bandpass', 800, 3500, 0.1, 0.6, 0.7, { a: 0.3, hold: 0.2, q: 2 });
  },
  shield(A, v, i, s, p) {
    [220, 331, 442, 663].forEach((f, k) => A._tone(v, k % 2 ? 'triangle' : 'sine', f * 0.5, f, 0, 0.7, 0.25, { a: 0.15, glide: 0.3, vib: [6 + k, 4] }));
    A._tone(v, 'sawtooth', 110, 220, 0, 0.6, 0.2, { a: 0.2, lp: 900, glide: 0.3 });
    A._noise(v, 'bandpass', 500, 5000, 0, 0.5, 0.4, { a: 0.2, q: 6 });
    A._arp(v, [81, 88, 93], 0.06, 0.6, 0.1, 0.15);
  },
  shieldBreak(A, v, i, s, p) {
    A._tone(v, 'sawtooth', 900, 50, 0, 0.8, 0.4, { lp: 3000 });
    A._tone(v, 'sine', 200, 40, 0, 0.4, 0.8);
    A._noise(v, 'highpass', 5000, 2500, 0, 0.6, 0.6);
    A._noise(v, 'highpass', 4000, 3000, 0, 0.8, 3, { buf: 'crackle', rate: 2.5 });
    for (let k = 0, f; k < 10; k++) { f = rand(1800, 6000); A._tone(v, 'sine', f, f * 0.97, rand(0, 0.5), rand(0.1, 0.5), 0.12, { a: 0.001 }); }
  },
  deflect(A, v, i, s, p) {
    A._metal(v, 1100 * p, 0, 0.5, 0.25);
    A._tone(v, 'sine', 3000 * p, 900 * p, 0.01, 0.4, 0.3, { vib: [40, 80] });
    A._tone(v, 'triangle', 400, 1200, 0, 0.2, 0.3);
    A._noise(v, 'highpass', 3000, 3000, 0, 0.05, 0.6, { a: 0.001 });
  },
  kill(A, v, i, s, p) {
    A._duck(0.35, 1.2);
    A._blast(v, 0.7, 1, 0.85);
    A._blast(v, 0.4, 0.7, 1.1, 0.28);
    A._blast(v, 0.5, 0.8, 0.75, 0.55);
    A._metal(v, 180, 0.05, 1.2, 0.15);
    [57, 53, 50, 45].forEach((m, k) => A._tone(v, 'sawtooth', mtof(m), mtof(m), 0.5 + k * 0.14, k === 3 ? 1.4 : 0.3, 0.18, { a: 0.02, lp: 1400 }));
  },
  splash(A, v, i, s, p) {
    A._tone(v, 'sine', 300 * p, 90, 0, 0.2, 0.6);
    A._noise(v, 'lowpass', 5000, 400, 0, 0.7 + s * 0.6, 0.8, { a: 0.01 });
    A._noise(v, 'highpass', 3000, 5000, 0.08, 0.8, 0.25, { a: 0.1 });
    A._noise(v, 'bandpass', 2000, 1000, 0.2, 1, 2, { buf: 'crackle', a: 0.1 });
    for (let k = 0, f; k < 8; k++) { f = rand(400, 1200); A._tone(v, 'sine', f, f * 2.2, rand(0.05, 0.8), 0.06, 0.18); }
  },
  parachute(A, v, i, s, p) {
    A._noise(v, 'bandpass', 400, 1400, 0, 0.25, 1.2, { a: 0.12, am: [22, 0.5], q: 1.2 });
    A._noise(v, 'lowpass', 1200, 200, 0.3, 0.25, 1.2);
    A._tone(v, 'sine', 140, 60, 0.3, 0.2, 0.7);
    A._noise(v, 'bandpass', 700, 500, 0.4, 0.6, 0.4, { a: 0.1, am: [9, 0.5] });
  },
  land(A, v, i, s, p) {
    A._tone(v, 'sine', 120 * p, 38, 0, 0.25 + i * 0.2, 1);
    A._noise(v, 'lowpass', 800, 100, 0, 0.3, 1.5, { buf: 'brown' });
    A._metal(v, 240 * p, 0.01, 0.3, 0.12);
    A._noise(v, 'bandpass', 1800, 1200, 0.05, 0.2, 1.5, { buf: 'debris', rate: 2 });
  },
  repair(A, v, i, s, p) {
    for (let k = 0; k < 6; k++) A._noise(v, 'bandpass', 3500, 3000, k * 0.05, 0.03, 1.2, { q: 5 });
    A._metal(v, 700, 0.32, 0.3, 0.15);
    A._arp(v, [72, 76, 79, 84], 0.08, 0.7, 0.25, 0.35);
    A._tone(v, 'triangle', 300, 600, 0.3, 0.5, 0.15, { a: 0.1 });
  },
  tracer(A, v, i, s, p) {
    A._tone(v, 'sine', 2200 * p, 700 * p, 0, 0.5, 0.35, { a: 0.02 });
    A._tone(v, 'triangle', 1100 * p, 350 * p, 0, 0.4, 0.15, { a: 0.02 });
    A._noise(v, 'bandpass', 5000, 1500, 0, 0.45, 0.8, { a: 0.03, q: 5 });
  },
  move(A, v, i, s, p) {
    A._tone(v, 'sawtooth', 48 * p, 58 * p, 0, 0.2, 0.6, { a: 0.05, hold: 0.12, lp: 300, vib: [18, 5] });
    A._noise(v, 'lowpass', 400, 250, 0, 0.2, 1.5, { buf: 'brown', a: 0.05, hold: 0.1 });
    for (let k = 0; k < 4; k++) A._noise(v, 'bandpass', rand(1200, 2000), 1000, k * 0.07, 0.04, 0.8, { q: 6 });
  },
  ui(A, v) {
    A._tone(v, 'sine', 1300, 900, 0, 0.05, 0.6, { a: 0.002 });
    A._noise(v, 'bandpass', 4000, 4000, 0, 0.015, 0.5, { q: 2 });
  },
  uiConfirm(A, v) { A._arp(v, [79, 86], 0.07, 0.3, 0.5); },
  uiBack(A, v) { A._arp(v, [81, 74], 0.07, 0.22, 0.5); },
  buy(A, v) {
    A._noise(v, 'bandpass', 2500, 2000, 0, 0.06, 0.8, { q: 3 });
    A._metal(v, 2100, 0.05, 0.5, 0.2);
    A._arp(v, [88, 93, 100], 0.06, 0.6, 0.35, 0.06);
  },
  error(A, v) {
    for (const t of [0, 0.14]) {
      A._tone(v, 'square', 155, 150, t, 0.06, 0.4, { hold: 0.06, lp: 1200 });
      A._tone(v, 'sawtooth', 164, 158, t, 0.06, 0.3, { hold: 0.06, lp: 1200 });
    }
  },
  turn(A, v) {
    A._arp(v, [69, 76, 81], 0.1, 1.1, 0.4);
    A._tone(v, 'triangle', 220, 220, 0, 0.9, 0.3, { a: 0.05 });
    A._noise(v, 'bandpass', 600, 3000, 0, 0.3, 0.25, { a: 0.15, q: 3 });
  },
  win(A, v) {
    A._duck(0.3, 3);
    const brass = (m, t, d, h = 0) => [-8, 8].forEach((det) => A._tone(v, 'sawtooth', mtof(m), mtof(m), t, d, 0.1, { a: 0.04, hold: h, lp: 2200, det, vib: [5, 2] }));
    [60, 64, 67, 72].forEach((m, k) => { brass(m, k * 0.15, 0.3); A._bell(v, m + 12, k * 0.15, 0.8, 0.2); });
    [48, 55, 60, 64, 67, 74].forEach((m) => brass(m, 0.75, 2.2, 0.8));
    A._arp(v, [84, 88, 91, 96, 98], 0.09, 1.8, 0.15, 0.75);
    A._tone(v, 'sine', 110, 55, 0.75, 1.2, 0.8);
    A._noise(v, 'highpass', 6000, 4000, 0.75, 2.2, 0.2, { a: 0.02 });
  },
  tick(A, v, i) {
    const f = 1600 + i * 800;
    A._tone(v, 'sine', f, f * 0.9, 0, 0.03, 0.7, { a: 0.001 });
    A._tone(v, 'triangle', f / 2, f / 2, 0, 0.02, 0.3, { a: 0.001 });
  },
  whoosh(A, v, i, s, p) {
    const d = 0.25 + i * 0.3 + s * 0.3;
    A._noise(v, 'bandpass', 300 * p, 2200 * p, 0, d, 1.4, { a: d * 0.7, q: 2 });
    A._noise(v, 'lowpass', 300, 900, 0, d, 1.5, { buf: 'brown', a: d * 0.6 });
    A._noise(v, 'highpass', 3000, 6000, d * 0.3, d * 0.6, 0.15, { a: d * 0.4 });
  },
  replay(A, v) {
    A._tone(v, 'sawtooth', 1200, 80, 0, 0.5, 0.25, { a: 0.02, lp: 2500, vib: [18, 60] });
    A._noise(v, 'bandpass', 5000, 300, 0, 0.5, 0.8, { a: 0.05, q: 4, am: [24, 0.5] });
    A._noise(v, 'bandpass', 300, 4000, 0.5, 0.1, 0.8, { a: 0.35, q: 3 });
    A._tone(v, 'sine', 120, 45, 0.9, 0.4, 0.8);
    A._arp(v, [76, 83], 0.08, 0.6, 0.3, 0.9);
  },
};

export default GameAudio;
