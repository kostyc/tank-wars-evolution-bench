import type { SoundEvent } from '../engine/types';

/**
 * 1990s DOS-style Web Audio API synthesizer (square-wave beeps, pitch sweeps,
 * and filtered white-noise explosions). Zero external audio files.
 */
export class DosSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;
  volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      // Deterministic LFSR-like crunchy 8-bit noise
      let lfsr = 0xace1;
      for (let i = 0; i < len; i++) {
        const bit = ((lfsr >> 0) ^ (lfsr >> 2) ^ (lfsr >> 3) ^ (lfsr >> 5)) & 1;
        lfsr = (lfsr >> 1) | (bit << 15);
        data[i] = ((lfsr & 0xff) / 127.5) - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  play(event: SoundEvent): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    switch (event.type) {
      case 'fire':
        this.beep(ctx, 'square', 420, 140, 0.14, 0.5, now);
        break;
      case 'explosion_small':
        this.noiseBurst(ctx, 850, 0.22, 0.55, now);
        this.beep(ctx, 'square', 160, 48, 0.18, 0.35, now);
        break;
      case 'explosion_medium':
        this.noiseBurst(ctx, 600, 0.36, 0.7, now);
        this.beep(ctx, 'sawtooth', 130, 38, 0.28, 0.45, now);
        break;
      case 'explosion_large':
        this.noiseBurst(ctx, 420, 0.55, 0.85, now);
        this.beep(ctx, 'square', 110, 30, 0.45, 0.55, now);
        break;
      case 'explosion_nuke':
        this.noiseBurst(ctx, 280, 0.95, 1.0, now);
        this.beep(ctx, 'sawtooth', 95, 22, 0.85, 0.7, now);
        break;
      case 'railgun':
        this.beep(ctx, 'square', 1400, 260, 0.22, 0.6, now);
        this.noiseBurst(ctx, 2200, 0.12, 0.3, now);
        break;
      case 'bounce':
        this.beep(ctx, 'square', 280, 520, 0.08, 0.35, now);
        break;
      case 'deflect':
        this.beep(ctx, 'square', 660, 1320, 0.14, 0.5, now);
        break;
      case 'shield_up':
        this.beep(ctx, 'square', 330, 660, 0.1, 0.35, now);
        this.beep(ctx, 'square', 660, 990, 0.12, 0.35, now + 0.09);
        break;
      case 'tracer':
        this.beep(ctx, 'square', 880, 1180, 0.09, 0.3, now);
        break;
      case 'dirt':
        this.noiseBurst(ctx, 500, 0.2, 0.4, now);
        break;
      case 'napalm':
        this.noiseBurst(ctx, 1200, 0.45, 0.45, now);
        break;
      case 'earthquake':
        this.noiseBurst(ctx, 190, 0.75, 0.85, now);
        this.beep(ctx, 'square', 65, 35, 0.65, 0.5, now);
        break;
      case 'tank_destroy':
        this.noiseBurst(ctx, 480, 0.5, 0.8, now);
        this.beep(ctx, 'square', 220, 40, 0.42, 0.55, now);
        break;
      case 'repair':
        this.beep(ctx, 'square', 440, 554, 0.08, 0.35, now);
        this.beep(ctx, 'square', 554, 659, 0.1, 0.35, now + 0.08);
        break;
      case 'move':
        this.beep(ctx, 'square', 110, 90, 0.035, 0.2, now);
        break;
      case 'ui_click':
        this.beep(ctx, 'square', 740, 740, 0.03, 0.22, now);
        break;
      case 'round_win':
        this.beep(ctx, 'square', 523, 523, 0.1, 0.4, now);
        this.beep(ctx, 'square', 659, 659, 0.1, 0.4, now + 0.11);
        this.beep(ctx, 'square', 784, 784, 0.12, 0.4, now + 0.22);
        this.beep(ctx, 'square', 1046, 1046, 0.25, 0.45, now + 0.35);
        break;
      default: {
        const _exhaustive: never = event.type;
        throw new Error(`Unhandled sound event: ${String(_exhaustive)}`);
      }
    }
  }

  private beep(
    ctx: AudioContext,
    wave: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainScale: number,
    startTime: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }
    const peak = this.volume * gainScale;
    gain.gain.setValueAtTime(peak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private noiseBurst(
    ctx: AudioContext,
    cutoffHz: number,
    duration: number,
    gainScale: number,
    startTime: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.volume * gainScale, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }
}
