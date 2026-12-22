import { create } from 'zustand';
import { usePrefs } from '../audio/prefs.ts';
import { parseHash } from '../router.ts';

/**
 * One shot from a single pixel to the whole hall. `full` is for the first visit, `short` only draws
 * back from the console. It belongs to a visit that starts at the front door: a link into the course
 * never plays it, and any key, click or turn of the wheel sends it to its end.
 */
export type Mode = 'none' | 'full' | 'short';

/** Seconds of the full opening. The first pixel waits (at most `patience`) until the hall behind it is ready. */
export const CUE = { hold: 1.3, patience: 5, screen: 3.3, lights: 3.1, light: 0.34, wide: 5.1, letters: 4.0, last: 5.9, end: 6.3 } as const;
const SHORT = 1.05;

/** `x`, `y`: where the first pixel is on the picture, from its middle, in half pictures. */
export const opening = { mode: 'none' as Mode, t: 0, waited: 0, ready: false, rate: 1, x: 0, y: 0 };
export const useOpening = create<{ readonly mode: Mode }>(() => ({ mode: 'none' }));

const front = (hash: string) => {
  const r = parseHash(hash);
  return r.name === 'map' && !r.view;
};
let again = false;
let due = typeof window !== 'undefined' && front(window.location.hash);

/** Which opening this visit still owes the visitor. */
export function dueOpening(reduced: boolean): Mode {
  if (reduced) return 'none';
  if (again) return 'full';
  if (!due) return 'none';
  return new URLSearchParams(window.location.search).get('opening') === 'full' || !usePrefs.getState().opening ? 'full' : 'short';
}
/** Asked for again from the settings, wherever the visitor is: the home page plays it, now or when it opens. */
export function replayOpening(): void {
  again = true;
  if (front(window.location.hash)) beginOpening('full');
}
export function beginOpening(mode: Mode): void {
  due = again = false;
  if (mode === 'none') return;
  Object.assign(opening, { mode, t: 0, waited: 0, rate: 1, x: 0, y: 0 });
  useOpening.setState({ mode });
}
export function endOpening(): void {
  if (opening.mode === 'none') return;
  if (opening.mode === 'full') usePrefs.getState().markOpening();
  opening.mode = 'none';
  useOpening.setState({ mode: 'none' });
}
/** The visitor has seen enough: the rest runs by in a moment instead of being cut off. */
export function hurryOpening(): void {
  if (opening.mode === 'none') return;
  opening.rate = 9;
  opening.ready = true;
  opening.waited = CUE.patience;
}

/** Called once a frame. */
export function stepOpening(dt: number): void {
  if (opening.mode === 'none') return;
  const step = Math.min(dt, 0.05) * opening.rate;
  if (opening.mode === 'full' && opening.t >= CUE.hold && !opening.ready && opening.waited < CUE.patience) {
    opening.waited += step;
    return;
  }
  opening.t += step;
  if (opening.t >= (opening.mode === 'full' ? CUE.end : SHORT)) endOpening();
}

const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * t * (t * (6 * t - 15) + 10);
};
/** 0 at the pixel, 1 at the console, 2 at the whole hall. */
export function shot(): number {
  if (opening.mode === 'none') return 2;
  if (opening.mode === 'short') return 1 + ease(opening.t / SHORT);
  return ease((opening.t - CUE.hold) / (CUE.screen - CUE.hold)) + ease((opening.t - CUE.lights + 0.3) / (CUE.wide - CUE.lights + 0.3));
}
/** When the lamp over an exhibit is switched on: the pair nearest the console first, the middle of the arc last. */
export function lampOn(i: number): boolean {
  if (opening.mode !== 'full' || i === 0) return true;
  return opening.t > CUE.lights + (3 - Math.abs(i - 4)) * CUE.light;
}
/** Progress of the letters, 0…1: they are complete unless the full opening is still bringing them. */
export const lettering = (): number => (opening.mode === 'full' ? Math.max(0, Math.min(1, (opening.t - CUE.letters) / (CUE.last - CUE.letters))) : 1);
