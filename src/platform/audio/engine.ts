import { createVoices, type SoundName, type VoiceOptions } from './voices.ts';
import type { Prefs } from './prefs.ts';
import type { score } from './score.ts';
export type { SoundName, VoiceOptions };

// Chromium can open the default output asynchronously. Opening the physical
// device in the first pointerdown otherwise blocks that paint on cold start.
type OutputContext = AudioContext & { setSinkId: (id: string) => Promise<void> };
const MIX_GAIN = 1.9;
/** What is left of the score while something else asks to be heard. */
const HUSHED = 0.12;
const QUIET_GAP: Partial<Record<SoundName, number>> = {
  hover: 0.13, pluck: 0.065, tick: 0.044, whoosh: 0.16, arrive: 0.16, swell: 1.7, wall: 0.10,
};

export class SoundEngine {
  private ctx?: AudioContext;
  private master!: GainNode;
  private effects!: GainNode;
  private music!: GainNode;
  private duck!: GainNode;
  private playVoice?: ReturnType<typeof createVoices>;
  private orchestra?: ReturnType<typeof score>;
  private last = new Map<SoundName, number>();
  private hidden = false;
  private place = 'map';
  private depth = 0;
  private hushed = false;
  private sleepTimer?: number;

  constructor(private prefs: Prefs) {}

  get started() { return Boolean(this.ctx); }

  /** Only called from a gesture. Defer the score until the instant controls are available. */
  start() {
    if (!this.prefs.sound || this.hidden) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.sync();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const asyncOutput = typeof (AC.prototype as OutputContext).setSinkId === 'function';
    const options = { sinkId: { type: 'none' }, latencyHint: 'interactive' as const };
    const ctx = this.ctx = new AC(asyncOutput ? options : undefined);
    if (asyncOutput) {
      void (ctx as OutputContext).setSinkId('').catch((error) => {
        console.warn('无法打开默认音频输出，下次操作将重新连接', error);
        this.orchestra?.running(false);
        this.orchestra = undefined;
        this.ctx = undefined;
        this.last.clear();
        void ctx.close();
      });
    }
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.music = ctx.createGain();
    this.effects = ctx.createGain();
    this.duck = ctx.createGain();
    this.duck.gain.value = this.hushed ? HUSHED : 1;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.26;
    this.music.connect(this.duck).connect(limiter);
    this.effects.connect(limiter);
    limiter.connect(this.master).connect(ctx.destination);
    this.playVoice = createVoices(ctx, this.effects);
    this.music.gain.value = this.prefs.music / 100;
    this.effects.gain.value = this.prefs.effects / 100;
    this.sync();
    void import('./score.ts').then(({ score }) => {
      if (ctx !== this.ctx) return;
      const band = this.orchestra = score(ctx, this.music);
      band.mix(this.place, this.depth);
      band.running(this.prefs.sound && !this.hidden && this.prefs.music > 0);
    }).catch((error) => console.warn('配乐加载失败', error));
  }

  setPrefs(prefs: Prefs) {
    this.prefs = prefs;
    this.sync();
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.sync();
  }

  private sync() {
    const ctx = this.ctx;
    if (!ctx) return;
    const audible = this.prefs.sound && !this.hidden;
    this.orchestra?.running(audible && this.prefs.music > 0);
    clearTimeout(this.sleepTimer);
    if (audible && ctx.state === 'suspended') void ctx.resume();
    this.music.gain.setTargetAtTime(this.prefs.music / 100, ctx.currentTime, 0.025);
    this.effects.gain.setTargetAtTime(this.prefs.effects / 100, ctx.currentTime, 0.025);
    this.master.gain.setTargetAtTime(audible ? MIX_GAIN : 0, ctx.currentTime, audible ? 0.09 : 0.016);
    if (!audible) {
      this.sleepTimer = window.setTimeout(() => {
        if (ctx.state === 'running') void ctx.suspend();
      }, 125);
    }
  }

  /** The score steps back for as long as something on the page has to be listened to. */
  hush(on: boolean) {
    this.hushed = on;
    if (!this.ctx) return;
    const g = this.duck.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(on ? HUSHED : 1, t, on ? 0.04 : 0.4);
  }

  setPlace(place: string) {
    this.place = place;
    this.orchestra?.mix(place, this.depth);
  }

  setDepth(depth: number) {
    this.depth = depth;
    this.orchestra?.mix(this.place, depth);
  }

  play(name: SoundName, opts: VoiceOptions = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.prefs.sound || this.hidden || !this.prefs.effects || opts.gain === 0) return;
    const t = ctx.currentTime;
    if (t - (this.last.get(name) ?? -1e3) < (QUIET_GAP[name] ?? 0.028)) return;
    this.last.set(name, t);
    if (!this.hushed && (name === 'success' || name === 'error' || name === 'whoosh')) {
      const g = this.duck.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.42, t, 0.028);
      g.setTargetAtTime(1, t + (name === 'success' ? 0.66 : 0.24), 0.23);
    }
    this.playVoice?.(name, opts);
  }
}
