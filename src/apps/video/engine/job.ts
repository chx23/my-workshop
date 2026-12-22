import { farthest, longestWait, packClip, parcels, planOf, show, type Clip, type Plan } from './clip.ts';
import { FRAMES, movie } from './movie.ts';

/**
 * The commission of the last act: the whole second in one tin, every place found quickly, every
 * pixel close enough. The verdict packs the film, throws the pictures away and judges what comes
 * out of the bytes again.
 */
export const MOST_OFF = 4;
export const MOST_WAIT = 6;
/** One way that works: a complete picture at the cut and one on the way there, two B between references. */
export const ONE_WAY: Plan = planOf('IBBPBBIBBPBBPBBIBBPBBPBBP');

let limit = 0;
/** What that way needs, and a little room for others. */
export const byteLimit = () => (limit ||= Math.ceil((packClip(ONE_WAY, MOST_OFF).stream.length * 1.03) / 500) * 500);

export interface Delivery {
  readonly clip: Clip;
  readonly bytes: number;
  readonly wait: number;
  /** Largest error of any pixel after unpacking, in grey levels, and the picture it is in. */
  readonly off: number;
  readonly offAt: number;
}
export function deliver(plan: Plan, slack: number): Delivery {
  const clip = packClip(plan, slack), film = movie();
  const far = show(parcels(clip.stream), FRAMES).map((p, i) => farthest(p, film[i])), off = Math.max(...far);
  return { clip, bytes: clip.stream.length, wait: longestWait(plan), off, offAt: far.indexOf(off) };
}
export type CheckId = 'size' | 'wait' | 'off';
export const judge = (d: Delivery): readonly { readonly id: CheckId; readonly passed: boolean }[] => [
  { id: 'size', passed: d.bytes <= byteLimit() },
  { id: 'wait', passed: d.wait <= MOST_WAIT },
  { id: 'off', passed: d.off <= MOST_OFF },
];
