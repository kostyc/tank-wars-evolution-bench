// PC-speaker style sound: square waves and crunchy noise, synthesised live.
export class Sound {
  constructor() { this.ctx = null; this.volume = 0.6; this.music = true; this.musicTimer = null; this.step = 0; }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      this.out = this.ctx.createGain();
      this.out.gain.value = this.volume * 0.25;
      this.out.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      let v = 0, lfsr = 0x7fff;
      for (let i = 0; i < len; i++) {
        if (i % 6 === 0) { const bit = ((lfsr >> 0) ^ (lfsr >> 1)) & 1; lfsr = (lfsr >> 1) | (bit << 14); v = lfsr & 1 ? 1 : -1; }
        d[i] = v;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolume(v) { this.volume = v; if (this.out) this.out.gain.value = v * 0.25; }

  tone(f0, f1, dur, { at = 0, vol = 0.5, type = 'square' } = {}) {
    if (!this.ctx || this.volume <= 0) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(this.out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  noise(dur, rate = 1, vol = 0.8) {
    if (!this.ctx || this.volume <= 0) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    s.playbackRate.setValueAtTime(rate, t);
    s.playbackRate.exponentialRampToValueAtTime(rate * 0.3, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.01, t + dur);
    s.connect(g); g.connect(this.out);
    s.start(t); s.stop(t + dur + 0.02);
  }

  seq(notes, len = 0.08, vol = 0.4) { notes.forEach((f, i) => f && this.tone(f, f, len * 0.9, { at: i * len, vol })); }

  play(name, arg = 0) {
    switch (name) {
      case 'blip': this.tone(880, 880, 0.03, { vol: 0.25 }); break;
      case 'tick': this.tone(1200, 1200, 0.012, { vol: 0.12 }); break;
      case 'ok': this.seq([660, 990], 0.05); break;
      case 'no': this.tone(140, 110, 0.15); break;
      case 'buy': this.seq([990, 1320], 0.06); break;
      case 'fire': this.tone(900, 150, 0.18); this.noise(0.12, 1.5, 0.4); break;
      case 'boom': this.noise(0.25 + arg / 60, arg > 35 ? 0.5 : 1, 0.9); this.tone(160, 40, 0.2 + arg / 100, { vol: 0.4 }); break;
      case 'death': this.noise(0.8, 0.7); this.seq([440, 330, 220, 110], 0.09); break;
      case 'rail': this.tone(2000, 100, 0.3); this.tone(1500, 80, 0.3, { type: 'sawtooth', vol: 0.3 }); break;
      case 'shield': this.tone(300, 1200, 0.2, { vol: 0.35 }); break;
      case 'deflect': this.tone(1500, 600, 0.12); break;
      case 'tracer': this.tone(600, 1400, 0.15, { vol: 0.25 }); break;
      case 'split': this.seq([1200, 1500, 1800], 0.04, 0.3); break;
      case 'dirt': this.noise(0.3, 0.4, 0.6); break;
      case 'napalm': this.noise(1.2, 2, 0.3); break;
      case 'quake': this.noise(1.4, 0.25, 1); break;
      case 'splash': this.noise(0.4, 2.5, 0.4); break;
      case 'repair': this.seq([520, 660, 780], 0.06, 0.3); break;
      case 'turn': this.tone(520, 520, 0.05, { vol: 0.2 }); break;
      case 'win': this.seq([523, 659, 784, 1047, 0, 784, 1047], 0.11); break;
      case 'end': this.seq([392, 523, 659, 784, 659, 784, 1047, 1047], 0.14); break;
      default: break;
    }
  }

  // Short looping chiptune for the menus.
  setMusic(on) {
    if (on && !this.musicTimer && this.music) {
      const bass = [110, 110, 131, 110, 147, 110, 165, 147, 98, 98, 123, 98, 131, 98, 147, 123];
      const lead = [440, 0, 523, 659, 0, 587, 523, 0, 392, 0, 494, 587, 0, 523, 494, 0, 440, 0, 523, 659, 880, 0, 784, 659, 587, 0, 494, 0, 392, 0, 0, 0];
      this.musicTimer = setInterval(() => {
        if (!this.ctx || !this.music) return;
        const i = this.step++;
        this.tone(bass[i % 16], bass[i % 16], 0.12, { vol: 0.18, type: 'triangle' });
        const f = lead[i % 32];
        if (f) this.tone(f, f, 0.1, { vol: 0.07 });
      }, 150);
    } else if (!on && this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}
