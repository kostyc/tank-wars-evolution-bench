import { PLAYFIELD_WIDTH } from '../engine/catalog';
import type { SoundEvent } from '../engine/types';

/**
 * Spatial procedural Web Audio API synthesizer for Stage 2027.
 * Generates all sound effects in code with stereo panning based on world X,
 * distance attenuation, dynamic compressor, and procedural canyon convolution reverb.
 */
export class SpatialSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  muted = false;
  volume = 0.45;
  listenerX = PLAYFIELD_WIDTH / 2;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createImpulseResponse(this.ctx, 1.35, 2.8);
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.24;

      this.compressor.connect(this.masterGain);
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createImpulseResponse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return impulse;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  setListenerX(worldX: number): void {
    this.listenerX = worldX;
  }

  private createSpatialBus(
    ctx: AudioContext,
    worldX?: number,
    reverbMix = 0.3,
  ): { input: GainNode; panner: StereoPannerNode } {
    const input = ctx.createGain();
    const panner = ctx.createStereoPanner();
    if (typeof worldX === 'number') {
      const delta = (worldX - this.listenerX) / (PLAYFIELD_WIDTH * 0.55);
      panner.pan.value = Math.max(-0.92, Math.min(0.92, delta));
      const distFactor = Math.max(0.55, 1 - Math.abs(delta) * 0.28);
      input.gain.value = distFactor;
    } else {
      panner.pan.value = 0;
      input.gain.value = 1;
    }

    input.connect(panner);
    if (this.compressor) {
      panner.connect(this.compressor);
    }
    if (reverbMix > 0 && this.reverbSend) {
      const wet = ctx.createGain();
      wet.gain.value = reverbMix;
      panner.connect(wet);
      wet.connect(this.reverbSend);
    }
    return { input, panner };
  }

  play(event: SoundEvent): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const x = event.x;

    switch (event.type) {
      case 'fire': {
        const bus = this.createSpatialBus(ctx, x, 0.35);
        this.tone(ctx, bus.input, 'triangle', 165, 42, now, 0.16, 0.42);
        this.tone(ctx, bus.input, 'sine', 95, 28, now, 0.22, 0.35);
        this.filteredNoise(ctx, bus.input, 'bandpass', 900, 1.4, now, 0.14, 0.28);
        break;
      }
      case 'explosion_small': {
        const bus = this.createSpatialBus(ctx, x, 0.4);
        this.tone(ctx, bus.input, 'sine', 130, 32, now, 0.28, 0.45);
        this.filteredNoise(ctx, bus.input, 'lowpass', 1400, 0.9, now, 0.32, 0.38);
        break;
      }
      case 'explosion_medium': {
        const bus = this.createSpatialBus(ctx, x, 0.55);
        this.tone(ctx, bus.input, 'sine', 110, 24, now, 0.45, 0.55);
        this.tone(ctx, bus.input, 'sawtooth', 75, 22, now, 0.32, 0.18);
        this.filteredNoise(ctx, bus.input, 'lowpass', 1100, 0.8, now, 0.48, 0.52);
        break;
      }
      case 'explosion_large': {
        const bus = this.createSpatialBus(ctx, x, 0.7);
        this.tone(ctx, bus.input, 'sine', 90, 18, now, 0.75, 0.7);
        this.filteredNoise(ctx, bus.input, 'lowpass', 900, 0.7, now, 0.82, 0.65);
        this.filteredNoise(ctx, bus.input, 'bandpass', 2200, 2.0, now + 0.05, 0.35, 0.22);
        break;
      }
      case 'explosion_nuke': {
        const bus = this.createSpatialBus(ctx, x, 0.95);
        this.tone(ctx, bus.input, 'sine', 78, 14, now, 1.45, 0.85);
        this.tone(ctx, bus.input, 'sawtooth', 52, 16, now + 0.04, 1.1, 0.25);
        this.filteredNoise(ctx, bus.input, 'lowpass', 650, 0.6, now, 1.55, 0.78);
        this.filteredNoise(ctx, bus.input, 'bandpass', 1800, 1.2, now + 0.08, 0.8, 0.28);
        break;
      }
      case 'railgun': {
        const bus = this.createSpatialBus(ctx, x, 0.5);
        this.tone(ctx, bus.input, 'sawtooth', 1600, 180, now, 0.26, 0.32);
        this.tone(ctx, bus.input, 'sine', 3200, 620, now, 0.14, 0.22);
        this.filteredNoise(ctx, bus.input, 'highpass', 1800, 1.0, now, 0.18, 0.24);
        break;
      }
      case 'bounce': {
        const bus = this.createSpatialBus(ctx, x, 0.25);
        this.tone(ctx, bus.input, 'triangle', 380, 640, now, 0.1, 0.24);
        break;
      }
      case 'deflect': {
        const bus = this.createSpatialBus(ctx, x, 0.45);
        this.tone(ctx, bus.input, 'sine', 520, 1380, now, 0.18, 0.32);
        this.tone(ctx, bus.input, 'triangle', 1040, 2100, now, 0.14, 0.16);
        break;
      }
      case 'shield_up': {
        const bus = this.createSpatialBus(ctx, x, 0.3);
        this.tone(ctx, bus.input, 'sine', 260, 520, now, 0.24, 0.22);
        this.tone(ctx, bus.input, 'triangle', 390, 780, now + 0.06, 0.22, 0.16);
        break;
      }
      case 'tracer': {
        const bus = this.createSpatialBus(ctx, x, 0.15);
        this.tone(ctx, bus.input, 'sine', 960, 1480, now, 0.12, 0.16);
        break;
      }
      case 'dirt': {
        const bus = this.createSpatialBus(ctx, x, 0.3);
        this.tone(ctx, bus.input, 'sine', 95, 38, now, 0.25, 0.32);
        this.filteredNoise(ctx, bus.input, 'lowpass', 520, 1.2, now, 0.34, 0.34);
        break;
      }
      case 'napalm': {
        const bus = this.createSpatialBus(ctx, x, 0.4);
        this.filteredNoise(ctx, bus.input, 'bandpass', 1100, 1.6, now, 0.55, 0.34);
        this.tone(ctx, bus.input, 'sawtooth', 120, 55, now, 0.35, 0.15);
        break;
      }
      case 'earthquake': {
        const bus = this.createSpatialBus(ctx, x, 0.65);
        this.tone(ctx, bus.input, 'sawtooth', 58, 22, now, 0.95, 0.45);
        this.filteredNoise(ctx, bus.input, 'lowpass', 320, 0.9, now, 0.98, 0.55);
        break;
      }
      case 'tank_destroy': {
        const bus = this.createSpatialBus(ctx, x, 0.65);
        this.tone(ctx, bus.input, 'sawtooth', 190, 26, now, 0.55, 0.45);
        this.tone(ctx, bus.input, 'sine', 115, 20, now + 0.06, 0.65, 0.55);
        this.filteredNoise(ctx, bus.input, 'lowpass', 1600, 0.8, now, 0.6, 0.52);
        break;
      }
      case 'repair': {
        const bus = this.createSpatialBus(ctx, x, 0.2);
        this.tone(ctx, bus.input, 'sine', 440, 554, now, 0.1, 0.18);
        this.tone(ctx, bus.input, 'sine', 554, 659, now + 0.09, 0.14, 0.18);
        break;
      }
      case 'move': {
        const bus = this.createSpatialBus(ctx, x, 0.08);
        this.tone(ctx, bus.input, 'triangle', 76, 62, now, 0.045, 0.12);
        break;
      }
      case 'ui_click': {
        const bus = this.createSpatialBus(ctx, undefined, 0.0);
        this.tone(ctx, bus.input, 'sine', 780, 920, now, 0.035, 0.1);
        break;
      }
      case 'round_win': {
        const bus = this.createSpatialBus(ctx, undefined, 0.4);
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, idx) => {
          this.tone(ctx, bus.input, 'triangle', n, n, now + idx * 0.11, 0.24, 0.2);
        });
        break;
      }
      default: {
        const _exhaustive: never = event.type;
        throw new Error(`Unhandled sound event: ${String(_exhaustive)}`);
      }
    }
  }

  private tone(
    ctx: AudioContext,
    dest: AudioNode,
    wave: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(Math.max(10, startFreq), startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(10, endFreq), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private filteredNoise(
    ctx: AudioContext,
    dest: AudioNode,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }
}
