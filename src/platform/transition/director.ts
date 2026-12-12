import { create } from 'zustand';
import type { Route } from '../router.ts';

/**
 * Page-transition director. Every in-app navigation runs three beats:
 *
 *   out  (OUT_MS)  panels leave, the stage camera dives / slides / pulls back, the veil closes
 *   hold           the hash changes and the new page mounts under the closed veil; ends when the
 *                  new Stage reports its first frames (or after HOLD_MAX_MS)
 *   in   (IN_MS)   the veil opens, the new camera arrives, panels stagger in
 *
 * Navigations the director did not start (back / forward, a typed URL) skip `out` and play a
 * short `in`. With reduced motion every navigation is an instant swap.
 *
 * Pure module: timers and the hash write are injected so the state machine is unit-tested.
 */

export type TransitionPhase = 'idle' | 'out' | 'hold' | 'in';
export type TransitionKind = 'dive' | 'slide' | 'back' | 'pop';

export interface NavOptions {
  /** Screen point the gesture came from (veil closes around it). */
  readonly origin?: { readonly x: number; readonly y: number };
  /** World-space point the stage camera dives towards during `out`. */
  readonly at?: readonly [number, number, number];
}

export const OUT_MS = 260;
export const IN_MS = 410;
export const POP_IN_MS = 230;
export const HOLD_MAX_MS = 900;

export interface DirectorState {
  readonly phase: TransitionPhase;
  readonly kind: TransitionKind;
  /** Increments whenever the route actually changes; Stages remember the value they mounted with. */
  readonly navId: number;
  /** CSS colour of the destination (veil tint). */
  readonly accent: string;
  /** Destination name, etched on the veil while the new page loads. */
  readonly title: string;
  readonly origin: { readonly x: number; readonly y: number } | null;
  readonly at: readonly [number, number, number] | null;
  /** navId whose Stage still owes an arrival camera move (consumed once). */
  readonly arrivalFor: number | null;
}

export interface DirectorEnv {
  readonly now: () => number;
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
  readonly writeRoute: (route: Route) => void;
  readonly reducedMotion: () => boolean;
  readonly accentFor: (route: Route) => string;
  readonly titleFor?: (route: Route) => string;
  readonly preload?: (route: Route) => void;
  readonly onBeat?: (phase: TransitionPhase, kind: TransitionKind) => void;
}

const DEPTH: Record<Route['name'], number> = { map: 0, world: 1, level: 2 };

export function kindFor(from: Route, to: Route): TransitionKind {
  const d = DEPTH[to.name] - DEPTH[from.name];
  if (d > 0) return 'dive';
  if (d < 0) return 'back';
  if (to.name === 'level' && from.name === 'level' && to.world === from.world) return 'slide';
  return to.name === 'world' && from.name === 'world' ? 'slide' : 'dive';
}

const INITIAL: DirectorState = { phase: 'idle', kind: 'dive', navId: 0, accent: '#f5c451', title: '', origin: null, at: null, arrivalFor: null };

export function createDirector(env: DirectorEnv) {
  const store = create<DirectorState>(() => INITIAL);
  let timer: unknown = null;
  let current: Route | null = null;
  /** Route the director itself is writing; the matching route-change callback is not a "pop". */
  let pending: Route | null = null;

  const set = (patch: Partial<DirectorState>) => {
    store.setState(patch);
    if (patch.phase) env.onBeat?.(patch.phase, store.getState().kind);
  };
  const schedule = (fn: () => void, ms: number) => {
    if (timer !== null) env.clearTimeout(timer);
    timer = env.setTimeout(() => {
      timer = null;
      fn();
    }, ms);
  };
  const finishIn = (ms: number) => {
    set({ phase: 'in' });
    schedule(() => set({ phase: 'idle', origin: null, at: null }), ms);
  };

  const same = (a: Route | null, b: Route) => a !== null && JSON.stringify(a) === JSON.stringify(b);

  return {
    store,
    /** Called by the app on every route it renders (including the first). */
    routeChanged(route: Route) {
      if (current === null) {
        current = route;
        return;
      }
      if (same(current, route)) return;
      current = route;
      const navId = store.getState().navId + 1;
      if (pending && same(pending, route)) {
        pending = null;
        store.setState({ navId, arrivalFor: env.reducedMotion() ? null : navId });
        if (store.getState().phase !== 'out') return;
        set({ phase: 'hold' });
        schedule(() => finishIn(IN_MS), HOLD_MAX_MS);
        return;
      }
      // back / forward / typed URL: short reveal only
      pending = null;
      if (env.reducedMotion()) {
        if (timer !== null) env.clearTimeout(timer);
        timer = null;
        store.setState({ ...store.getState(), navId, phase: 'idle', arrivalFor: null });
        return;
      }
      store.setState({ navId, kind: 'pop', accent: env.accentFor(route), title: '', origin: null, at: null, arrivalFor: navId });
      finishIn(POP_IN_MS);
    },
    /** In-app navigation entry point. */
    go(to: Route, opts: NavOptions = {}) {
      const s = store.getState();
      if (current && same(current, to)) return;
      env.preload?.(to);
      if (s.phase === 'out' || s.phase === 'hold') {
        // a second click while leaving: retarget, keep the beat
        pending = to;
        store.setState({ accent: env.accentFor(to), title: env.titleFor?.(to) ?? '' });
        if (s.phase === 'hold') env.writeRoute(to);
        return;
      }
      if (env.reducedMotion() || current === null) {
        pending = to;
        env.writeRoute(to);
        return;
      }
      pending = to;
      store.setState({ kind: kindFor(current, to), accent: env.accentFor(to), title: env.titleFor?.(to) ?? '', origin: opts.origin ?? null, at: opts.at ?? null });
      set({ phase: 'out' });
      // writes whatever is pending when the beat ends (a click during `out` retargets it)
      schedule(() => {
        if (pending) env.writeRoute(pending);
      }, OUT_MS);
    },
    /** A Stage that mounted with `navId` rendered its first frames. */
    stageReady(navId: number) {
      const s = store.getState();
      if (s.phase === 'hold' && navId === s.navId) finishIn(IN_MS);
    },
    /** Returns the arrival kind once for the Stage mounted with `navId`. */
    consumeArrival(navId: number): TransitionKind | null {
      const s = store.getState();
      if (s.arrivalFor !== navId) return null;
      store.setState({ arrivalFor: null });
      return s.kind;
    },
    /** Test / teardown helper. */
    reset() {
      if (timer !== null) env.clearTimeout(timer);
      timer = null;
      current = null;
      pending = null;
      store.setState(INITIAL);
    },
  };
}

export type Director = ReturnType<typeof createDirector>;
