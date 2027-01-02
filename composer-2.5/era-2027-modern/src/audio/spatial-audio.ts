/** Procedural spatial weapon / explosion audio via Web Audio API. */
export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    }
    void this.ctx.resume();
    return this.ctx;
  }

  private panAt(xNorm: number): StereoPannerNode {
    const ctx = this.ensure();
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, xNorm / 320 - 1));
    p.connect(this.master!);
    return p;
  }

  fire(x = 320): void {
    const ctx = this.ensure();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(180, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.25, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
    o.connect(g);
    g.connect(this.panAt(x));
    o.start();
    o.stop(ctx.currentTime + 0.16);
  }

  explode(x = 320, big = false): void {
    const ctx = this.ensure();
    const bufferSize = 2 * ctx.sampleRate;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * (big ? 0.35 : 0.2)));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filt = ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.value = big ? 600 : 900;
    const g = ctx.createGain();
    g.gain.value = big ? 0.5 : 0.28;
    src.connect(filt);
    filt.connect(g);
    g.connect(this.panAt(x));
    src.start();
  }

  menu(): void {
    const ctx = this.ensure();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 440;
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
    o.connect(g);
    g.connect(this.master!);
    o.start();
    o.stop(ctx.currentTime + 0.22);
  }
}