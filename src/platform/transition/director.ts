import { create } from 'zustand';
import type { Route } from '../router.ts';

export type TransitionPhase = 'idle' | 'out' | 'hold' | 'in';
export type TransitionKind = 'dive' | 'slide' | 'back' | 'pop';

export interface NavOptions {
  readonly origin?: { readonly x: number; readonly y: number };
  readonly at?: readonly [number, number, number];
}

export const OUT_MS = 165;
export const IN_MS = 330;
export const POP_IN_MS = 230;
export const HOLD_MAX_MS = 900;

export interface DirectorState {
  readonly phase: TransitionPhase;
  readonly kind: TransitionKind;
  readonly navId: number;
  readonly accent: string;
  readonly title: string;
  readonly origin: { readonly x: number; readonly y: number } | null;
  readonly at: readonly [number, number, number] | null;
  readonly arrivalFor: number | null;
}

export interface DirectorEnv {
  readonly now: () => number;
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
  readonly writeRoute: (route: Route) => void;
  readonly reducedMotion: () => boolean;
  readonly accentFor: (route: Route) => string;
  /** Two routes inside one continuous scene: the camera glides, nothing fades. */
  readonly continuous?: (from: Route, to: Route) => boolean;
  readonly titleFor?: (route: Route) => string;
  readonly preload?: (route: Route) => void | Promise<unknown>;
  readonly onBeat?: (phase: TransitionPhase, kind: TransitionKind) => void;
}

const DEPTH: Record<Route['name'], number> = { map: 0, world: 1, level: 2, app: 2 };
export function kindFor(from: Route, to: Route): TransitionKind {
  if (from.name === 'map' && to.name === 'map') return to.view === 'atlas' ? 'dive' : 'back';
  const d = DEPTH[to.name] - DEPTH[from.name];
  if (d > 0) return 'dive';
  if (d < 0) return 'back';
  if (to.name === 'level' && from.name === 'level' && to.world === from.world) return 'slide';
  return to.name === 'world' && from.name === 'world' ? 'slide' : 'dive';
}

const INITIAL: DirectorState = { phase: 'idle', kind: 'dive', navId: 0, accent: 'var(--gold)', title: '', origin: null, at: null, arrivalFor: null };
/** The hall and the depths below its console are one scene. The journey map is a room of its own. */
const sameScene = (a: Route, b: Route) => a.name === 'map' && b.name === 'map' && (a.view === 'atlas') === (b.view === 'atlas');
const same = (a: Route | null, b: Route) => a !== null && JSON.stringify(a) === JSON.stringify(b);

/** One intent owns a preload and one eventual hash change. Ready and settled are
 * independent acknowledgements from the live stage. A lost context cannot strand
 * the navigation, and every stale preload or render callback is ignored. */
export function createDirector(env: DirectorEnv) {
  const store = create<DirectorState>(() => INITIAL);
  let timer: unknown = null;
  let current: Route | null = null;
  let pending: Route | null = null;
  let leaveBy = 0;
  let sequence = 0;
  const set = (patch: Partial<DirectorState>) => {
    store.setState(patch);
    if (patch.phase) env.onBeat?.(patch.phase, store.getState().kind);
  };
  function cancel() {
    sequence++;
    pending = null;
    if (timer !== null) env.clearTimeout(timer);
    timer = null;
  }
  const schedule = (fn: () => void, ms: number) => {
    if (timer !== null) env.clearTimeout(timer);
    timer = env.setTimeout(() => {
      timer = null;
      fn();
    }, ms);
  };
  function finish() {
    cancel();
    set({ phase: 'idle', origin: null, at: null, arrivalFor: null });
  }
  const startArrival = (ms: number) => {
    set({ phase: 'in' });
    schedule(finish, ms + HOLD_MAX_MS);
  };

  return {
    store,
    routeChanged(route: Route) {
      if (current === null) {
        current = route;
        return;
      }
      if (same(current, route) || sameScene(current, route)) {
        current = route;
        if (pending && !same(pending, route)) finish();
        return;
      }
      if (env.continuous?.(current, route)) {
        current = route;
        if (store.getState().phase !== 'idle' || pending) finish();
        return;
      }
      const requested = same(pending, route);
      current = route;
      const navId = store.getState().navId + 1;
      cancel();
      if (env.reducedMotion()) {
        store.setState({ ...INITIAL, navId });
      } else if (requested) {
        set({ phase: 'hold', navId, arrivalFor: navId });
        schedule(() => startArrival(IN_MS), HOLD_MAX_MS);
      } else {
        store.setState({ navId, kind: 'pop', accent: env.accentFor(route), title: '', origin: null, at: null, arrivalFor: navId });
        startArrival(POP_IN_MS);
      }
    },
    go(to: Route, opts: NavOptions = {}) {
      const s = store.getState();
      if (same(current, to)) {
        if (s.phase === 'out') finish();
        return;
      }
      if (env.reducedMotion() || current === null || sameScene(current, to)) {
        cancel();
        if (s.phase !== 'idle') set({ phase: 'idle', arrivalFor: null });
        env.writeRoute(to);
        return;
      }
      if (env.continuous?.(current, to)) {
        cancel();
        const intent = sequence;
        const commit = () => {
          if (sequence === intent) env.writeRoute(to);
        };
        const loading = env.preload?.(to);
        if (loading) void loading.then(commit, commit);
        else commit();
        return;
      }
      if (same(pending, to)) return;
      cancel();
      const intent = sequence;
      pending = to;
      if (s.phase !== 'out') leaveBy = env.now() + OUT_MS;
      set({ phase: 'out', kind: kindFor(current, to), title: env.titleFor?.(to) ?? '', accent: env.accentFor(to),
        origin: opts.origin ?? null, at: opts.at ?? null, arrivalFor: null });
      const commit = () => {
        if (sequence !== intent) return;
        schedule(() => env.writeRoute(to), Math.max(0, leaveBy - env.now()));
      };
      const loading = env.preload?.(to);
      // Keep the source interactive until the module is ready. LevelPage owns the
      // explicit failure state and retry button if the module import failed.
      if (loading) void loading.then(commit, commit);
      else commit();
    },
    interrupt() {
      const phase = store.getState().phase;
      if (phase === 'out' || phase === 'in') finish();
    },
    stageReady(navId: number) {
      const s = store.getState();
      if (s.phase === 'hold' && navId === s.navId) startArrival(IN_MS);
    },
    stageSettled(navId: number) {
      const s = store.getState();
      if (s.phase === 'in' && navId === s.navId) finish();
    },
    consumeArrival(navId: number): TransitionKind | null {
      const s = store.getState();
      if (s.arrivalFor !== navId) return null;
      store.setState({ arrivalFor: null });
      return s.kind;
    },
    reset() {
      cancel();
      current = null;
      store.setState(INITIAL);
    },
  };
}

export type Director = ReturnType<typeof createDirector>;
