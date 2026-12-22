import type { StageSet } from '../../../platform/three/sets/types.ts';
import { atScales, type LockState } from '../model.ts';

/**
 * One wall with a round door in it. In front of it the public hall, behind it, three steps down,
 * the vault. Each place looks the same way, so what stands left, middle and right outside has its
 * counterpart at the same spot inside.
 */
export type Vec = readonly [number, number, number];
export const PLACES = {
  hall: [0, 0, 0],
  vault: [5.2, -1.6, -25],
  guess: [36, 0, 0],
  bench: [36, -1.6, -25],
} as const satisfies Record<string, Vec>;
export type Place = keyof typeof PLACES;
export const WALL = -4;
export const DOOR = { at: [5.3, 4.15, WALL + 0.5] as const, scale: 1.36 } as const;
/** The brass mouth in the wall beside the door: what is put in here falls into the tray inside. */
export const SLOT = [11.15, 2.25, WALL + 0.1] as const;
/** Behind the wall. */
export const VAULT = { x0: -16, x1: 52, back: -30.2, floor: -1.6 } as const;

/** How long each thing takes, in seconds: the scene plays them, demonstrations wait for them. */
export const SECONDS = { tube: 1.7, door: 2.3, dial: 2.1, weight: 1.15, solved: 1.5, spin: { 4: 2.6, 10: 5.2 } } as const;

export const placeOf = (s: LockState, act: string): Place => (act === 'play' ? (s.side === 'in' ? 'vault' : 'hall') : act === 'build' ? (s.closing ? 'hall' : 'bench') : s.probe === 'guess' ? 'guess' : s.probe === 'rule' ? 'vault' : 'bench');

const EYE = [1.2, 7.4, 15] as const, LOOK = [1.2, 2.2, -1] as const;
const at = (p: Vec, d: Vec): Vec => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];

/** What metal mirrors: daylight and pale stone outside, copper lamps inside. Each is baked once. */
const COLD: StageSet['env'] = {
  top: '#3b444f',
  horizon: '#4d5258',
  bottom: '#1a1815',
  intensity: 0.72,
  panels: [
    { size: [14, 5], color: '#f4f8ff', power: 3.2, at: [0, 14, 5] },
    { size: [5, 13], color: '#cfe0f6', power: 5.0, at: [-16, 7, 5] },
    { size: [3.2, 10], color: '#ffb768', power: 3.6, at: [16, 5, 4] },
    { size: [18, 2.2], color: '#ffe2b8', power: 1.6, at: [0, 6, -16] },
    { size: [20, 6], color: '#dbe4ee', power: 2.6, at: [2, 6, 17] },
  ],
};
const WARM: StageSet['env'] = {
  top: '#4a3524',
  horizon: '#5c432c',
  bottom: '#1d1109',
  intensity: 0.74,
  panels: [
    { size: [12, 5], color: '#ffe0b0', power: 3.4, at: [0, 14, 5] },
    { size: [5, 12], color: '#ffc988', power: 5.0, at: [-16, 7, 5] },
    { size: [3, 10], color: '#b9d2f2', power: 2.2, at: [16, 5, 4] },
    { size: [18, 2.2], color: '#ffd59a', power: 1.9, at: [0, 6, -16] },
    { size: [20, 6], color: '#ffd9a8', power: 1.4, at: [2, 6, 17] },
  ],
};

const hall = (x: number, open: boolean): StageSet => ({
  id: 'strongroom',
  background: '#0b0f14',
  fog: [26, 70],
  exposure: 1.06,
  ambient: 0.16,
  sky: ['#c9dcf2', '#15110c', 0.5],
  // daylight that falls through the pavement lights
  sun: { at: [x - 7, 14, 9.5], look: [x + 1.4, 1.6, -2], color: '#dfeaf8', intensity: 1.9, span: 12 },
  // the copper lamp over the scales; once the door is open its light comes from within
  lamp: open ? { at: [5.3, 6.4, -17], color: '#ffb661', intensity: 240, distance: 30 } : { at: [x + 0.6, 9.4, 1.2], color: '#ffc27d', intensity: 78, distance: 18 },
  env: COLD,
  occlusion: { radius: 0.8, intensity: 2.4 },
});
const vault = (x: number): StageSet => ({
  id: 'strongroom',
  background: '#130c07',
  fog: [24, 62],
  exposure: 1.06,
  ambient: 0.15,
  sky: ['#ffdcb0', '#160c05', 0.46],
  sun: { at: [x - 6.5, 11.5, -14.5], look: [x + 1.4, 0, -27], color: '#ffd9a6', intensity: 1.9, span: 12 },
  lamp: { at: [x - 1.0, 7.4, -21.6], color: '#ffae5c', intensity: 120, distance: 19 },
  env: WARM,
  occlusion: { radius: 0.8, intensity: 2.4 },
});
const camera = (p: Place) => ({ position: at(PLACES[p], EYE), target: at(PLACES[p], LOOK) });
const VIEWS = {
  hall: { set: hall(0, false), camera: camera('hall') },
  /** The door stands open: the same hall, lit from the vault. */
  open: { set: hall(0, true), camera: camera('hall') },
  vault: { set: vault(PLACES.vault[0]), camera: camera('vault') },
  guess: { set: hall(PLACES.guess[0], false), camera: camera('guess') },
  bench: { set: vault(PLACES.bench[0]), camera: camera('bench') },
  closing: { set: hall(0, true), camera: { position: [5.0, 4.7, 14.4], target: [5.35, 2.15, -2] } as const },
} as const;
export const view = (s: LockState, act: string) => {
  const place = placeOf(s, act);
  if (place !== 'hall') return VIEWS[place];
  return act === 'build' ? VIEWS.closing : atScales(s) ? VIEWS.hall : VIEWS.open;
};
