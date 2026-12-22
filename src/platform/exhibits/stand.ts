import { create } from 'zustand';
import { parseHash } from '../router.ts';
import { placeOfExhibit } from './catalog.ts';
import { createWalk, goBy, goTo, inFront } from './arc.ts';

/**
 * Where the hall was left. It outlives the page on purpose: coming back from an application the
 * same exhibit is still in front.
 */
export const walk = createWalk();

interface Stand {
  /** Exhibit the visitor stands at; 0 is the whole hall. */
  readonly front: number;
  /** Exhibit under the pointer or the keyboard, in the scene or on its plate. */
  readonly hover: number | null;
  /** The camera is on its way into this one. */
  readonly entering: number | null;
}
export const useStand = create<Stand>(() => ({ front: 0, hover: null, entering: null }));

/** Called once a frame: tells React only when another exhibit comes to the front. */
export function syncFront(): boolean {
  const front = inFront(walk);
  if (front === useStand.getState().front) return false;
  useStand.setState({ front });
  return true;
}
export function showExhibit(i: number): void {
  goTo(walk, i);
}
export function stepExhibit(places: number): void {
  goBy(walk, places);
}
export function placeExhibit(i: number): void {
  goTo(walk, i);
  useStand.setState({ front: walk.goal, entering: null, hover: null });
}

/** Set when the hall is entered from an application: the camera then starts inside that machine. */
export const arrival = { from: -1 };
if (typeof window !== 'undefined') {
  // Registered before the router's own listener, so the visitor already stands there when the page renders.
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
