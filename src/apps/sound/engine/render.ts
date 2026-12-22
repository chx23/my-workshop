import { material, masterSound, type Master } from './master.ts';
import { mix, MIX_RATE, type MixMode } from './mix.ts';
import { codeOf, comb, heightOf, noiseAt, rms } from './pcm.ts';
import { sine, smooth } from './tone.ts';
import { curveOf, CYCLE_HZ, FINE, type Shape } from './wave.ts';

/** What goes to the loudspeaker: finished samples, 48 000 a second, already at a safe level. */
export const OUT_RATE = 48_000;
export interface Clip {
  /** One track, or left and right. */
  readonly data: readonly Float32Array[];
  readonly seconds: number;
  /** What the picture must divide by to get the original height back. */
  readonly gain: number;
}
export const LOUDEST = 0.5;
const TONE_SECONDS = 1.15;
const FADE = 480;

/** Even loudness, no sample above `LOUDEST`, and no click at either end. */
function finish(tracks: readonly Float32Array[], level: number, like: readonly Float32Array[] = tracks): Clip {
  const loud = Math.max(...like.map(rms)), top = Math.max(...like.map((t) => t.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  const gain = top > 0 ? Math.min(level / loud, LOUDEST / top) : 0;
  const data = tracks.map((t) =>
    t.map((v, i) => Math.max(-LOUDEST, Math.min(LOUDEST, v * gain)) * Math.min(1, i / FADE, (t.length - 1 - i) / FADE))
  );
  return { data, gain, seconds: data[0].length / OUT_RATE };
}

/** The string itself, cycle after cycle. */
function strung(shape: Shape): Float32Array {
  const curve = curveOf(shape), step = (FINE * CYCLE_HZ) / OUT_RATE;
  return Float32Array.from({ length: Math.round(OUT_RATE * TONE_SECONDS) }, (_, i) => curve[(i * step) % FINE]);
}
export const originalClip = (shape: Shape) => finish([strung(shape)], 0.12);
/** The numbers held until the next one comes: the staircase on the screen is this very sound. */
export function digitalClip(shape: Shape, rate: number, bits: number): Clip {
  const codes = comb(curveOf(shape), rate / CYCLE_HZ, bits), hold = OUT_RATE / rate;
  const steps = Float32Array.from({ length: Math.round(OUT_RATE * TONE_SECONDS) }, (_, i) => heightOf(codes[Math.floor(i / hold) % codes.length], bits));
  return finish([steps], 0.12, [strung(shape)]);
}
export const recordingClip = (samples: Float32Array) => finish([samples], 0.12);
export function digitalRecordingClip(samples: Float32Array, rate: number, bits: number): Clip {
  const hold = OUT_RATE / rate;
  return finish([samples.map((_, i) => heightOf(codeOf(samples[Math.floor(i / hold) * hold], bits), bits))], 0.12, [samples]);
}

export const toneClip = (hz: number) => finish([sine(hz, OUT_RATE, OUT_RATE)], 0.08);
/** A pure tone measured `rate` times a second and drawn smooth again. */
export const measuredToneClip = (hz: number, rate: number) => finish([smooth(sine(hz, rate, rate), rate, OUT_RATE)], 0.08);

/** The measured tone, a short silence, then only what the measuring added, equally loud. */
export function noiseClip(bits: number): Clip {
  const { got, clean, error } = noiseAt(bits);
  const part = Math.round(OUT_RATE * 0.85), rest = Math.round(OUT_RATE * 0.12);
  const out = new Float32Array(part * 2 + rest);
  const ease = (i: number) => Math.min(1, i / FADE, (part - 1 - i) / FADE);
  for (let i = 0; i < part; i += 1) {
    out[i] = got[i] * ease(i);
    out[part + rest + i] = error[i] * ease(i);
  }
  return finish([out], 0.11, [clean]);
}

export function mixClip(levelA: number, levelB: number, mode: MixMode): Clip {
  const m = mix(levelA, levelB, mode);
  const heights = smooth(Float32Array.from(m.out, (c) => heightOf(c, 8)), MIX_RATE, OUT_RATE);
  // flipped samples are full-scale cracks: play them at a fraction of the usual level
  return finish([heights], mode === 'wrap' && m.over ? 0.035 : 0.09);
}

export const sourceClip = () => finish([material().voice, material().bell], 0.1);
export function masterClip(m: Master): Clip {
  return finish(masterSound(m), m.over && m.choice.mode === 'wrap' && m.choice.channels === 1 ? 0.04 : 0.1);
}
