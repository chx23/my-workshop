import { useStore } from 'zustand';
import { LESSON_BY_ID, WORLD_BY_ID, getLevelLoader } from '../catalog.ts';
import { APP_BY_ID } from '../apps.ts';
import { chapterByStep } from '../chapters.ts';
import { installNavigator, parseHash, writeRoute, type Route } from '../router.ts';
import { prefersReducedMotion } from '../three/quality.ts';
import { installStageBridge } from '../three/stageBridge.ts';
import { createDirector, type DirectorState, type TransitionKind, type TransitionPhase } from './director.ts';

type BeatListener = (phase: TransitionPhase, kind: TransitionKind) => void;
const beatListeners = new Set<BeatListener>();

/** Reduced motion: the OS setting, or the in-app switch (see prefs). */
let motionOff = false;
export function setMotionOff(off: boolean): void {
  motionOff = off;
}
export function motionReduced(): boolean {
  return motionOff || prefersReducedMotion();
}

export const director = createDirector({
  now: () => performance.now(),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (h) => window.clearTimeout(h as number),
  writeRoute,
  reducedMotion: motionReduced,
  accentFor: (route: Route) => (route.name === 'map' ? 'var(--gold)' : route.name === 'app' ? 'var(--app)' : `var(--w-${route.world})`),
  titleFor: (route: Route) => {
    if (route.name === 'map') return route.view === 'atlas' ? '旅程图' : '像素之下';
    if (route.name === 'app') return APP_BY_ID[route.appId].title;
    if (route.name === 'world') return WORLD_BY_ID[route.world].meta.title;
    const l = LESSON_BY_ID[route.lessonId];
    return l ? `${l.kind === 'sandbox' ? '沙盒' : l.id}  ${l.title}` : '';
  },
  preload: (route) => {
    if (route.name === 'map' && route.view === 'atlas') return import('../shell/AtlasPage.tsx');
    if (route.name === 'level') return getLevelLoader(route.lessonId)?.();
    if (route.name === 'app') return APP_BY_ID[route.appId].load();
  },
  continuous: (from, to) =>
    (from.name === 'level' && to.name === 'level' && chapterByStep[from.lessonId] === chapterByStep[to.lessonId]) ||
    (from.name === 'app' && to.name === 'app' && from.appId === to.appId),
  onBeat: (phase, kind) => beatListeners.forEach((fn) => fn(phase, kind)),
});

installNavigator((route, opts) => director.go(route, opts));

export function onTransitionBeat(fn: BeatListener): () => void {
  beatListeners.add(fn);
  return () => beatListeners.delete(fn);
}

export function useTransitionState<T>(select: (s: DirectorState) => T): T {
  return useStore(director.store, select);
}

/* ---- Stage bridge: camera arrival / leave moves and first-frame readiness ---- */
installStageBridge({
  currentNavId: () => director.store.getState().navId,
  ready: (navId) => director.stageReady(navId),
  settled: (navId) => director.stageSettled(navId),
  interrupt: () => director.interrupt(),
  transfer: () => director.store.getState(),
  consumeArrival: (navId) => director.consumeArrival(navId),
  onLeave: (fn) =>
    onTransitionBeat((phase, kind) => {
      if (phase === 'out') fn(kind, director.store.getState().at);
    }),
  motionReduced,
});

/* The director must see every hash change before React renders the new page (Stages read navId
   while mounting), so it listens here, ahead of the router's subscription. */
director.routeChanged(parseHash(window.location.hash));
window.addEventListener('hashchange', () => director.routeChanged(parseHash(window.location.hash)));
