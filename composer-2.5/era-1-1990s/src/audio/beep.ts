/** Square-wave bleeps via Web Audio API */
export class BeepEngine {
  private ctx: AudioContext | null = null;

  private ac(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  play(freq: number, durMs: number, vol = 0.08): void {
    try {
      const ctx = this.ac();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.value = vol;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durMs / 1000);
    } catch {
      /* audio optional */
    }
  }

  fire(): void {
    this.play(220, 60);
  }
  explode(): void {
    this.play(80, 120);
  }
  menu(): void {
    this.play(440, 40);
  }
}