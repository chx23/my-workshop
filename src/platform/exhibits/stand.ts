import { create } from 'zustand';
import { parseHash } from '../router.ts';
import { placeOfExhibit } from './catalog.ts';
import { createTable, inFront, turnBy, turnTo, wrap } from './turntable.ts';

/**
 * Where the hall was left. It outlives the page on purpose: coming back from an application the
 * same exhibit is still in front.
 */
export const table = createTable();

interface Stand {
  /** Exhibit in front, following the table while it turns. */
  readonly front: number;
  /** Exhibit under the pointer, in the scene or on the guide strip. */
  readonly hover: number | null;
  /** The camera is on its way into this one. */
  readonly entering: number | null;
}
export const useStand = create<Stand>(() => ({ front: 0, hover: null, entering: null }));

/** Called once a frame: tells React only when another exhibit comes to the front. */
export function syncFront(): boolean {
  const front = inFront(table);
  if (front === useStand.getState().front) return false;
  useStand.setState({ front });
  return true;
}
export function showExhibit(i: number): void {
  turnTo(table, wrap(i));
}
export function stepExhibit(places: number): void {
  turnBy(table, places);
}
export function placeExhibit(i: number): void {
  Object.assign(table, { pos: wrap(i), goal: wrap(i), v: 0, held: false });
  useStand.setState({ front: wrap(i), entering: null, hover: null });
}

/** Set when the hall is entered from an application: the camera then starts inside that machine. */
export const arrival = { from: -1 };
if (typeof window !== 'undefined') {
  // Registered before the router's own listener, so the hall is already turned when the page renders.
  window.addEventListener('hashchange', (e) => {
    const before = parseHash(new URL(e.oldURL).hash);
    const now = parseHash(new URL(e.newURL).hash);
    arrival.from = -1;
    if (now.name !== 'map') return;
    if (now.view?.startsWith('play/')) placeExhibit(0);
    else if (!now.view && before.name === 'app') {
      const i = placeOfExhibit(before.appId);
      placeExhibit(i);
      arrival.from = i;
    }
  });
}
