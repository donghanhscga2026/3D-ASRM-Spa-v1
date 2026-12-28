import { ToolId } from '../types/game';

const MAX_VOICES = 12;

class AsmrAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private padTimer: number | null = null;
  private padStep = 0;
  private activeVoices = 0;
  private volume = 0.85;
  private isMuted = false;
  private isRainOn = false;
  private isPadOn = false;

  public init(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.volume;
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -10;
      this.limiter.knee.value = 12;
      this.limiter.ratio.value = 8;
      this.limiter.attack.value = 0.004;
      this.limiter.release.value = 0.12;
      this.masterGain.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.pinkBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const out = this.pinkBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private getOutputNode(): AudioNode | null {
    return this.masterGain || this.ctx?.destination || null;
  }

  private canSpawnVoice(): boolean {
    return this.activeVoices < MAX_VOICES;
  }

  private trackVoice(durationSec: number): void {
    this.activeVoices += 1;
    const ms = Math.max(80, Math.round((durationSec + 0.06) * 1000));
    window.setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, ms);
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(v: number): void {
    const clamped = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.85;
    this.volume = clamped;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : clamped, this.ctx.currentTime, 0.03);
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
    if (muted) {
      if (this.isRainOn) this.stopRain();
      if (this.isPadOn) this.stopPad();
    }
  }

  public stopRain(): void {
    if (this.rainSource) {
      try {
        this.rainSource.stop();
        this.rainSource.disconnect();
      } catch {
        // Ignore
      }
      this.rainSource = null;
    }
    if (this.rainGain) {
      try {
        this.rainGain.disconnect();
      } catch {
        // Ignore
      }
      this.rainGain = null;
    }
    this.isRainOn = false;
  }

  public toggleRain(deepMode = false): boolean {
    try {
      this.init();
      if (!this.ctx || !this.pinkBuffer) return false;
      if (this.isRainOn) {
        this.stopRain();
        return false;
      }
      this.isMuted = false;

      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = deepMode ? 680 : 520;

      const gain = this.ctx.createGain();
      const t = this.ctx.currentTime;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(deepMode ? 0.52 : 0.4, t + 0.6);

      const outNode = this.getOutputNode();
      if (!outNode) return false;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(outNode);
      src.start();

      this.rainSource = src;
      this.rainGain = gain;
      this.isRainOn = true;
      return true;
    } catch {
      return false;
    }
  }

  public stopPad(): void {
    if (this.padTimer !== null) {
      window.clearInterval(this.padTimer);
      this.padTimer = null;
    }
    this.isPadOn = false;
  }

  public togglePad(): boolean {
    try {
      this.init();
      if (!this.ctx) return false;
      if (this.isPadOn) {
        this.stopPad();
        return false;
      }
      this.isMuted = false;
      this.isPadOn = true;

      const playBowl = () => {
        if (!this.ctx || this.isMuted || !this.isPadOn) return;
        // Soft pentatonic singing bowl chords (C4, D4, E4, G4, A4, C5)
        const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
        const f1 = scale[this.padStep % scale.length];
        const f2 = scale[(this.padStep + 2) % scale.length];
        this.padStep += 1;
        this.playSoftTone(f1, 2.8, 0.032, 'sine', 0);
        this.playSoftTone(f2 * 0.5, 3.1, 0.022, 'triangle', 0.25);
        this.playSoftTone(f1 * 2, 2.2, 0.014, 'sine', 0.5);
      };

      playBowl();
      this.padTimer = window.setInterval(playBowl, 3400);
      return true;
    } catch {
      return false;
    }
  }

  private playSoftPink(
    duration: number,
    freq: number,
    q: number,
    volume: number,
    filterType: BiquadFilterType = 'lowpass'
  ): void {
    const outNode = this.getOutputNode();
    if (!this.ctx || !this.pinkBuffer || !outNode || !this.canSpawnVoice()) return;
    this.trackVoice(duration);
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    src.loop = true;
    const offset = Math.random() * 1.4;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    const t = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(outNode);
    src.start(t, offset, duration + 0.02);
  }

  private playSoftTone(
    freq: number,
    duration: number,
    volume: number,
    type: OscillatorType = 'sine',
    delay = 0
  ): void {
    const outNode = this.getOutputNode();
    if (!this.ctx || !outNode || !this.canSpawnVoice()) return;
    this.trackVoice(duration + delay);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    const t = this.ctx.currentTime + delay;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.96, t + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain);
    gain.connect(outNode);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  public playPop(): void {
    if (this.isMuted) return;
    try {
      this.init();
      const outNode = this.getOutputNode();
      if (!this.ctx || !outNode || !this.canSpawnVoice()) return;
      this.trackVoice(0.14);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = this.ctx.currentTime;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(840, t + 0.055);
      osc.frequency.exponentialRampToValueAtTime(220, t + 0.11);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

      osc.connect(gain);
      gain.connect(outNode);
      osc.start(t);
      osc.stop(t + 0.13);
      // Tiny crisp bubble fizz
      this.playSoftPink(0.08, 1900, 1.4, 0.28, 'bandpass');
    } catch {
      // Ignore
    }
  }

  public playTool(tool: ToolId): void {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx || !this.pinkBuffer) return;
      if (tool === 'brush') {
        this.playSoftPink(0.22, 680 + Math.random() * 140, 0.7, 0.85, 'bandpass');
      } else if (tool === 'foam') {
        this.playSoftPink(0.16, 1200 + Math.random() * 250, 0.8, 0.65, 'bandpass');
        if (Math.random() > 0.52) {
          this.playSoftTone(360 + Math.random() * 160, 0.08, 0.055, 'sine');
        }
      } else if (tool === 'swab') {
        this.playSoftPink(0.12, 460 + Math.random() * 90, 0.9, 0.78, 'lowpass');
      } else if (tool === 'roller') {
        this.playSoftPink(0.26, 260 + Math.random() * 55, 0.75, 0.95, 'lowpass');
      } else if (tool === 'mist') {
        this.playSoftPink(0.32, 2200 + Math.random() * 320, 0.45, 0.55, 'bandpass');
      } else if (tool === 'tweezer') {
        this.playSoftTone(920 + Math.random() * 140, 0.06, 0.085, 'sine');
      } else if (tool === 'mask') {
        this.playSoftPink(0.24, 520 + Math.random() * 110, 0.85, 0.8, 'lowpass');
      } else if (tool === 'gloss') {
        this.playSoftPink(0.18, 1500 + Math.random() * 220, 1.0, 0.48, 'bandpass');
        if (Math.random() > 0.6) {
          this.playSoftTone(740 + Math.random() * 120, 0.07, 0.04, 'sine');
        }
      }
    } catch {
      // Ignore audio errors
    }
  }

  public playChime(kind: 'reward' | 'complete' | 'levelup' | 'click' | 'step'): void {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx) return;
      if (kind === 'click') {
        this.playSoftTone(620, 0.065, 0.036, 'sine');
      } else if (kind === 'step') {
        this.playSoftTone(523.25, 0.16, 0.055, 'sine', 0);
        this.playSoftTone(659.25, 0.2, 0.06, 'sine', 0.08);
      } else if (kind === 'reward') {
        this.playSoftTone(523.25, 0.16, 0.06, 'triangle', 0);
        this.playSoftTone(659.25, 0.18, 0.06, 'triangle', 0.07);
        this.playSoftTone(783.99, 0.24, 0.07, 'triangle', 0.14);
      } else if (kind === 'complete') {
        this.playSoftTone(523.25, 0.22, 0.06, 'sine', 0);
        this.playSoftTone(659.25, 0.22, 0.06, 'sine', 0.09);
        this.playSoftTone(783.99, 0.26, 0.065, 'sine', 0.18);
        this.playSoftTone(1046.5, 0.42, 0.075, 'sine', 0.27);
      } else if (kind === 'levelup') {
        this.playSoftTone(587.33, 0.18, 0.06, 'triangle', 0);
        this.playSoftTone(739.99, 0.18, 0.06, 'triangle', 0.08);
        this.playSoftTone(880, 0.22, 0.065, 'triangle', 0.16);
        this.playSoftTone(1174.66, 0.36, 0.075, 'triangle', 0.25);
      }
    } catch {
      // Ignore
    }
  }

  public playCharacterAsmr(
    profile:
      | 'brush'
      | 'bubble'
      | 'chime'
      | 'whisper'
      | 'wood'
      | 'mist'
      | 'rain'
      | 'ceramic'
      | 'ice'
      | 'starlight'
  ): void {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx || !this.pinkBuffer) return;
      if (profile === 'brush') {
        this.playSoftPink(0.28, 720, 0.8, 0.72, 'bandpass');
      } else if (profile === 'bubble') {
        this.playSoftTone(380, 0.09, 0.06, 'sine', 0);
        this.playSoftTone(520, 0.09, 0.055, 'sine', 0.06);
        this.playSoftTone(680, 0.1, 0.05, 'sine', 0.12);
      } else if (profile === 'chime') {
        this.playSoftTone(659.25, 0.45, 0.05, 'sine', 0);
        this.playSoftTone(987.77, 0.52, 0.04, 'sine', 0.08);
      } else if (profile === 'whisper') {
        this.playSoftPink(0.36, 1150, 0.65, 0.55, 'bandpass');
      } else if (profile === 'wood') {
        this.playSoftTone(293.66, 0.14, 0.06, 'triangle', 0);
        this.playSoftTone(440, 0.18, 0.045, 'triangle', 0.12);
      } else if (profile === 'mist') {
        this.playSoftPink(0.38, 2400, 0.45, 0.48, 'bandpass');
      } else if (profile === 'rain') {
        this.playSoftPink(0.42, 620, 0.55, 0.62, 'lowpass');
      } else if (profile === 'ceramic') {
        this.playSoftTone(740, 0.18, 0.048, 'sine', 0);
        this.playSoftTone(880, 0.24, 0.04, 'sine', 0.1);
      } else if (profile === 'ice') {
        this.playSoftTone(1174.66, 0.34, 0.036, 'sine', 0);
        this.playSoftTone(1567.98, 0.4, 0.028, 'sine', 0.09);
      } else if (profile === 'starlight') {
        this.playSoftTone(523.25, 0.32, 0.042, 'sine', 0);
        this.playSoftTone(783.99, 0.38, 0.036, 'sine', 0.07);
        this.playSoftTone(1046.5, 0.48, 0.03, 'sine', 0.14);
      }
    } catch {
      // Ignore
    }
  }
}

export const audioEngine = new AsmrAudioEngine();
