/**
 * Procedural sound: every sound is synthesised in the browser with WebAudio (no audio files).
 * The engine is created lazily on the first user gesture (browsers block audio before that) and
 * degrades to silence where WebAudio is missing.
 */

export type SoundName = 'tick' | 'relay' | 'power' | 'press' | 'hover' | 'toggle' | 'pluck' | 'whoosh' | 'arrive' | 'error' | 'success' | 'swell';

type Ctx = AudioContext;

/** Root note (Hz) of the ambient drone per place; each world hums in its own key. */
const ROOTS: Record<string, number> = {
  map: 65.41, // C2
  bits: 73.42, // D2
  logic: 82.41, // E2
  cpu: 55.0, // A1
  compiler: 61.74, // B1
  os: 87.31, // F2
  algo: 69.3, // C#2
  ai: 77.78, // D#2
  theory: 51.91, // G#1
};

const MIN_GAP: Partial<Record<SoundName, number>> = { hover: 0.06, pluck: 0.07, tick: 0.03 };
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];

export class SoundEngine {
  private ctx: Ctx | null = null;
  private master!: GainNode;
  private bus!: GainNode;
  private verbSend!: GainNode;
  private noise!: AudioBuffer;
  private drone: { osc: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private last = new Map<SoundName, number>();
  private muted = false;
  private hidden = false;
  private sleepTimer: ReturnType<typeof setTimeout> | null = null;
  private place = 'map';

  get started(): boolean {
    return this.ctx !== null;
  }

  /** Call from a user gesture. Returns false where WebAudio is unavailable. */
  start(): boolean {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.muted && !this.hidden) void this.ctx.resume();
      return true;
    }
    const AC: typeof AudioContext | undefined =
      typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return false;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    comp.connect(this.master).connect(ctx.destination);
    this.bus = ctx.createGain();
    this.bus.connect(comp);
    // synthetic plate reverb: decaying stereo noise impulse
    const verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    verb.buffer = ir;
    this.verbSend = ctx.createGain();
    this.verbSend.gain.value = 0.35;
    this.verbSend.connect(verb).connect(comp);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i += 1) nd[i] = Math.random() * 2 - 1;
    this.startDrone();
    return true;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.sync();
  }

  /** Page visibility: a hidden tab goes silent and stops the audio thread. */
  setHidden(h: boolean): void {
    this.hidden = h;
    this.sync();
  }

  /** Fade to the wanted level; when silent, suspend the context so the drone costs nothing. */
  private sync(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const audible = !this.muted && !this.hidden;
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    if (audible && ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const g = this.master.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setTargetAtTime(audible ? 0.85 : 0, ctx.currentTime, 0.08);
    if (!audible) {
      this.sleepTimer = setTimeout(() => {
        this.sleepTimer = null;
        if (ctx.state === 'running') void ctx.suspend().catch(() => undefined);
      }, 600);
    }
  }

  /** Retunes the ambient drone to a place ('map' or a world id). */
  setPlace(place: string): void {
    this.place = place;
    if (!this.ctx || !this.drone) return;
    const f = ROOTS[place] ?? ROOTS.map;
    const t = this.ctx.currentTime;
    this.drone.osc.forEach((o, i) => o.frequency.setTargetAtTime(f * [1, 1.004, 1.5, 2.0][i], t, 0.9));
  }

  play(name: SoundName, opts: { pitch?: number; gain?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[name];
    if (gap !== undefined && now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    const k = opts.gain ?? 1;
    switch (name) {
      case 'hover':
        this.blip(2600, 2400, 0.025, 0.012 * k, 'sine');
        break;
      case 'tick':
        this.blip(1700, 1250, 0.04, 0.05 * k, 'sine');
        this.noiseHit(4000, 0.012, 0.02 * k);
        break;
      case 'press':
        this.blip(520, 660, 0.12, 0.06 * k, 'triangle');
        this.blip(1040, 1320, 0.09, 0.025 * k, 'sine');
        break;
      case 'relay':
        this.noiseHit(2900, 0.04, 0.068 * k);
        this.blip(470, 110, 0.045, 0.08*k, 'triangle');
        this.bell(1240, 0.018*k, 0.13, 0.08, 0.055);
        break;
      case 'power':
        this.sweep(130, 1900, 0.33, 0.105*k);
        this.blip(72, 140, 0.38, 0.055*k, 'sine');
        break;
      case 'toggle':
        this.noiseHit(3700, 0.022, 0.046*k);
        this.blip(opts.pitch ?? 880, (opts.pitch ?? 880) * 1.02, 0.05, 0.04 * k, 'square', 2200);
        break;
      case 'pluck': {
        const n = PENTA[Math.floor(Math.random() * PENTA.length)];
        const f = (ROOTS[this.place] ?? 65.4) * 8 * Math.pow(2, n / 12);
        this.bell(f, 0.035 * k, 0.5, 0.25);
        break;
      }
      case 'whoosh':
        this.sweep(230, 1900, 0.29, 0.14 * k);
        this.blip(90, 42, 0.5, 0.09 * k, 'sine');
        break;
      case 'arrive':
        this.sweep(2200, 400, 0.6, 0.08 * k);
        [1, 1.5, 2].forEach((r, i) => this.bell((ROOTS[this.place] ?? 65.4) * 4 * r, 0.025 * k, 1.2, 0.4, i * 0.04));
        break;
      case 'error':
        this.blip(196, 150, 0.32, 0.07 * k, 'sawtooth', 900);
        this.blip(185, 140, 0.32, 0.05 * k, 'sawtooth', 900);
        break;
      case 'success': {
        const root = (ROOTS[this.place] ?? 65.4) * 4;
        [0, 4, 7, 11, 14, 19].forEach((st, i) => this.bell(root * Math.pow(2, st / 12), 0.05 * k, 1.6, 0.6, i * 0.075));
        break;
      }
      case 'swell': {
        const root = (ROOTS[this.place] ?? 65.4) * 2;
        [0, 7, 12, 16].forEach((st, i) => this.pad(root * Math.pow(2, st / 12), 0.012 * k, 3.2, i * 0.12));
        break;
      }
    }
  }

  /* ---- voices ---- */
  private env(g: GainNode, peak: number, attack: number, dur: number, at: number): void {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  }

  private blip(f0: number, f1: number, dur: number, peak: number, type: OscillatorType, lowpass?: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    this.env(g, peak, 0.004, dur, t);
    let node: AudioNode = o.connect(g);
    if (lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpass;
      node = node.connect(lp);
    }
    node.connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private bell(f: number, peak: number, dur: number, verb: number, delay = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const g = ctx.createGain();
    this.env(g, peak, 0.005, dur, t);
    g.connect(this.bus);
    const send = ctx.createGain();
    send.gain.value = verb;
    g.connect(send).connect(this.verbSend);
    [1, 2.01, 3.98].forEach((h, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.value = f * h;
      const hg = ctx.createGain();
      hg.gain.value = [1, 0.35, 0.12][i];
      o.connect(hg).connect(g);
      o.start(t);
      o.stop(t + dur + 0.1);
    });
  }

  private pad(f: number, peak: number, dur: number, delay: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + dur * 0.4);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.connect(g);
    g.connect(this.bus);
    g.connect(this.verbSend);
    [0.997, 1.003].forEach((d) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * d;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.1);
    });
  }

  private noiseHit(freq: number, dur: number, peak: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = freq;
    const g = ctx.createGain();
    this.env(g, peak, 0.001, dur, t);
    src.connect(bp).connect(g).connect(this.bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private sweep(f0: number, f1: number, dur: number, peak: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.bus);
    g.connect(this.verbSend);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  private startDrone(): void {
    const ctx = this.ctx!;
    const f = ROOTS[this.place] ?? ROOTS.map;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.03, ctx.currentTime, 2.5);
    filter.connect(gain).connect(this.bus);
    gain.connect(this.verbSend);
    const osc = [1, 1.004, 1.5, 2.0].map((r, i) => {
      const o = ctx.createOscillator();
      o.type = i < 2 ? 'sawtooth' : 'sine';
      o.frequency.value = f * r;
      const og = ctx.createGain();
      og.gain.value = [0.5, 0.5, 0.18, 0.1][i];
      o.connect(og).connect(filter);
      o.start();
      return o;
    });
    // slow breathing of the filter
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const depth = ctx.createGain();
    depth.gain.value = 140;
    lfo.connect(depth).connect(filter.frequency);
    lfo.start();
    this.drone = { osc, filter, gain };
  }
}
