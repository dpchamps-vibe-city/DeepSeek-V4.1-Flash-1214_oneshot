import type { ThemeSpec } from './themes';

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

interface ChordDef {
  pad: number[];
  arp: number[];
}

/** Four bars in D major: warm, looping, a little music-box. */
const CHORDS: ChordDef[] = [
  { pad: [50, 57, 61, 66], arp: [66, 69, 73, 74, 78, 74, 73, 69] },
  { pad: [47, 54, 57, 62, 64], arp: [71, 74, 78, 81, 78, 76, 74, 71] },
  { pad: [43, 50, 54, 59, 66], arp: [67, 71, 74, 78, 79, 78, 74, 71] },
  { pad: [45, 52, 54, 59, 61], arp: [69, 73, 76, 78, 81, 78, 76, 73] },
];

const BPM = 74;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const EIGHTH = BEAT / 2;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private delay!: DelayNode;
  private delayWet!: GainNode;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private unlocked = false;
  private schedulerId: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private transpose = 0;
  private barIndex = 0;
  private musicVolume = 0.74;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.linearRampToValueAtTime(enabled ? 0.9 : 0, now + 0.12);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Must be called from a user gesture at least once. */
  unlock(): void {
    if (!this.ctx) {
      try {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctor();
        this.buildGraph();
      } catch (err) {
        console.warn('WebAudio unavailable', err);
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.unlocked) {
      this.unlocked = true;
      this.nextNoteTime = this.ctx.currentTime + 0.12;
      this.schedulerId = window.setInterval(() => this.schedule(), 90);
      this.schedule();
    }
  }

  private buildGraph(): void {
    const ctx = this.ctx!;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVolume;
    this.musicBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.master);

    // dreamy tempo-synced echo for plucks
    this.delay = ctx.createDelay(1.2);
    this.delay.delayTime.value = BEAT * 0.75;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0.28;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    this.delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(this.delay);
    damp.connect(this.delayWet);
    this.delayWet.connect(this.musicBus);

    // noise buffer for footsteps / scuffs
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  setTheme(theme: ThemeSpec): void {
    this.transpose = theme.bgmTranspose;
  }

  startMusic(): void {
    this.unlock();
  }

  // -------------------------------------------------------------------------
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // After a throttled background tab, skip missed notes instead of playing them all at once.
    if (this.nextNoteTime < ctx.currentTime - 0.4) {
      this.nextNoteTime = ctx.currentTime + 0.08;
    }
    const horizon = ctx.currentTime + 0.32;
    let guard = 0;
    while (this.nextNoteTime < horizon && guard++ < 32) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.step++;
      this.nextNoteTime += EIGHTH;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const stepInBar = step % 8;
    const bar = Math.floor(step / 8) % 4;
    const chord = CHORDS[bar];
    if (stepInBar === 0) {
      // pad chord at the start of each bar
      for (const note of chord.pad) {
        this.pad(midiToFreq(note + this.transpose), time, BAR + 0.6);
      }
      this.barIndex++;
    }
    // gentle music-box arpeggio
    const note = chord.arp[stepInBar];
    if (note !== undefined) {
      const skip = (bar === 1 && stepInBar === 3) || (bar === 3 && stepInBar === 6);
      if (!skip) {
        this.pluck(midiToFreq(note + this.transpose), time, 0.12 + (stepInBar % 2 === 0 ? 0.035 : 0));
      }
    }
    // sparse twinkles high above the arpeggio
    if ((bar === 2 && stepInBar === 4) || (bar === 0 && stepInBar === 6) || (bar === 3 && stepInBar === 2)) {
      this.tinkle(midiToFreq(note + 12 + this.transpose), time + 0.03);
    }
  }

  private pad(freq: number, time: number, dur: number): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 900;
    filt.Q.value = 0.4;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sine';
    o2.type = 'triangle';
    o1.frequency.value = freq;
    o2.frequency.value = freq * 1.003;
    const g2 = ctx.createGain();
    g2.gain.value = 0.2;
    o1.connect(filt);
    o2.connect(g2);
    g2.connect(filt);
    filt.connect(gain);
    gain.connect(this.musicBus);
    const peak = 0.052;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.9);
    gain.gain.setValueAtTime(peak, time + Math.max(0.9, dur - 1.0));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 1.0);
    o1.start(time);
    o2.start(time);
    o1.stop(time + dur + 1.1);
    o2.stop(time + dur + 1.1);
  }

  private pluck(freq: number, time: number, velocity: number): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(2600, time);
    filt.frequency.exponentialRampToValueAtTime(700, time + 0.5);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'triangle';
    o2.type = 'sine';
    o1.frequency.value = freq;
    o2.frequency.value = freq * 2.005;
    const g2 = ctx.createGain();
    g2.gain.value = 0.26;
    o1.connect(filt);
    o2.connect(g2);
    g2.connect(filt);
    filt.connect(gain);
    gain.connect(this.musicBus);
    const send = ctx.createGain();
    send.gain.value = 0.35;
    gain.connect(send);
    send.connect(this.delay);

    const peak = velocity * 0.34;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.62);
    o1.start(time);
    o2.start(time);
    o1.stop(time + 0.7);
    o2.stop(time + 0.7);
  }

  private tinkle(freq: number, time: number): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    o.connect(gain);
    gain.connect(this.musicBus);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    gain.connect(send);
    send.connect(this.delay);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.06, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 1.1);
    o.start(time);
    o.stop(time + 1.2);
  }

  // -------------------------------------------------------------------------
  private tone(
    freq: number,
    startDelay: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    opts: { slideTo?: number; bus?: AudioNode; attack?: number } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + Math.max(0, startDelay);
    const gain = ctx.createGain();
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + (opts.attack ?? 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(opts.bus ?? this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(startDelay: number, dur: number, peak: number, filterFreq: number, type: BiquadFilterType = 'lowpass'): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + startDelay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.sfxBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  click(): void {
    this.tone(660, 0, 0.055, 'sine', 0.11, { slideTo: 880 });
  }

  jump(): void {
    this.tone(310, 0, 0.13, 'triangle', 0.16, { slideTo: 560 });
    this.tone(620, 0.01, 0.09, 'sine', 0.055, { slideTo: 900 });
    this.noise(0, 0.05, 0.04, 1800, 'highpass');
  }

  land(strength = 1): void {
    const v = Math.min(1, Math.max(0.3, strength));
    this.tone(130, 0, 0.08, 'sine', 0.11 * v, { slideTo: 70 });
    this.noise(0, 0.045, 0.055 * v, 520, 'lowpass');
  }

  coin(index = 0): void {
    const base = 880 * Math.pow(1.0595, index % 3);
    this.tone(base, 0, 0.22, 'sine', 0.14);
    this.tone(base * 1.5, 0.055, 0.3, 'sine', 0.13);
    this.tone(base * 2, 0.055, 0.22, 'triangle', 0.035);
  }

  moon(): void {
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98, 1760];
    notes.forEach((f, i) => {
      this.tone(f, i * 0.075, 0.55, 'sine', 0.12 - i * 0.008);
      this.tone(f * 2, i * 0.075, 0.25, 'triangle', 0.03);
    });
  }

  checkpoint(): void {
    const notes = [293.66, 440, 587.33, 739.99];
    notes.forEach((f, i) => {
      this.tone(f, i * 0.075, 0.85, 'sine', 0.11);
      this.tone(f * 2.002, i * 0.075, 0.5, 'triangle', 0.04);
    });
    this.tone(1174.66, 0.3, 0.9, 'sine', 0.065);
  }

  star(): void {
    this.tone(1318.5, 0, 0.35, 'sine', 0.1);
    this.tone(1760, 0.07, 0.45, 'sine', 0.09);
  }

  creak(): void {
    this.noise(0, 0.16, 0.09, 850, 'bandpass');
    this.tone(190, 0, 0.2, 'sawtooth', 0.045, { slideTo: 110 });
  }

  respawn(): void {
    this.tone(220, 0, 0.3, 'triangle', 0.09, { slideTo: 520 });
    this.noise(0, 0.25, 0.04, 1400, 'bandpass');
  }

  hurt(): void {
    this.noise(0, 0.22, 0.22, 700, 'lowpass');
    this.tone(280, 0, 0.32, 'sawtooth', 0.11, { slideTo: 70 });
    this.tone(140, 0.02, 0.25, 'square', 0.055, { slideTo: 50 });
  }

  fall(): void {
    this.tone(620, 0, 0.5, 'sine', 0.11, { slideTo: 140 });
    this.tone(310, 0.03, 0.45, 'triangle', 0.05, { slideTo: 90 });
    this.noise(0.02, 0.35, 0.04, 900, 'bandpass');
  }

  clear(): void {
    const melody = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1479.98];
    melody.forEach((f, i) => {
      const delay = i * 0.095;
      this.tone(f, delay, 0.55, 'triangle', 0.14);
      this.tone(f, delay, 0.5, 'sine', 0.1);
      this.tone(f * 2, delay, 0.3, 'sine', 0.035);
    });
    // final warm chord
    [293.66, 440, 587.33, 739.99, 880].forEach((f, i) => {
      this.tone(f, 0.66 + i * 0.015, 1.7, 'sine', 0.075, { attack: 0.05 });
    });
    [1174.66, 1479.98, 1760].forEach((f, i) => this.tone(f, 0.9 + i * 0.08, 0.7, 'sine', 0.055));
  }

  summitFanfare(): void {
    this.clear();
    const notes = [1174.66, 1318.51, 1479.98, 1760, 1975.53, 2349.32, 2959.96];
    notes.forEach((f, i) => {
      this.tone(f, 1.1 + i * 0.11, 0.8, 'sine', 0.08);
      this.tone(f * 0.5, 1.1 + i * 0.11, 0.7, 'triangle', 0.04);
    });
  }
}

export const audio = new AudioEngine();
