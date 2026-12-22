import { depths } from './console/session.ts';
import { useSyncExternalStore } from 'react';
import { hasLesson, isWorldId, LESSON_BY_ID } from './catalog.ts';
import type { WorldId } from './contracts.ts';
import { isAppId } from './apps.ts';

export type MapView = 'atlas' | `play/${typeof depths[number]}`;
export type Route =
  | { readonly name: 'map'; readonly view?: MapView }
  | { readonly name: 'world'; readonly world: WorldId }
  | { readonly name: 'app'; readonly appId: string; readonly act?: string }
  | { readonly name: 'level'; readonly world: WorldId; readonly lessonId: string };

/** `#/` map · `#/w/cpu` world · `#/w/cpu/R04` level · `#/app/arm` application · `#/app/arm/build` one act. Unknown paths fall back to the map. */
export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts.length === 1 && parts[0] === 'atlas') return { name: 'map', view: 'atlas' };
  const depth = depths.find(d => d === parts[1]);
  if (parts.length === 2 && parts[0] === 'play' && depth) return { name: 'map', view: `play/${depth}` };
  if (parts[0] === 'app' && parts[1] && isAppId(parts[1])) return { name: 'app', appId: parts[1], ...(parts[2] ? { act: parts[2] } : {}) };
  if (parts[0] === 'w' && parts[1] && isWorldId(parts[1])) {
    const world = parts[1];
    if (parts[2] && hasLesson(parts[2]) && LESSON_BY_ID[parts[2]].world === world) {
      return { name: 'level', world, lessonId: parts[2] };
    }
    return { name: 'world', world };
  }
  return { name: 'map' };
}

export function routeToHash(route: Route): string {
  if (route.name === 'app') return `#/app/${route.appId}${route.act ? `/${route.act}` : ''}`;
  if (route.name === 'world') return `#/w/${route.world}`;
  if (route.name === 'level') return `#/w/${route.world}/${route.lessonId}`;
  return route.view ? '#/' + route.view : '#/';
}

/** Writes the hash directly (no transition). */
export function writeRoute(route: Route): void {
  const next = routeToHash(route);
  if (window.location.hash !== next) window.location.hash = next;
}

export interface NavigateOptions {
  /** Screen point of the gesture (anchors the electrical contact). */
  readonly origin?: { readonly x: number; readonly y: number };
  /** World-space point the stage camera dives towards while leaving. */
  readonly at?: readonly [number, number, number];
}

let navigator_: ((route: Route, opts?: NavigateOptions) => void) | null = null;

/** The app installs the transition director here; without one, navigation is an instant hash write. */
export function installNavigator(fn: ((route: Route, opts?: NavigateOptions) => void) | null): void {
  navigator_ = fn;
}

export function navigate(route: Route, opts?: NavigateOptions): void {
  if (navigator_) navigator_(route, opts);
  else writeRoute(route);
}

/** Origin options from a DOM click, centred on the pressed control. */
export function fromEvent(e: { readonly clientX: number; readonly clientY: number; readonly currentTarget?: unknown }): NavigateOptions {
  const el = e.currentTarget instanceof Element ? e.currentTarget : null;
  if (el && e.clientX === 0 && e.clientY === 0) {
    // keyboard activation: use the control's centre
    const r = el.getBoundingClientRect();
    return { origin: { x: r.left + r.width / 2, y: r.top + r.height / 2 } };
  }
  return { origin: { x: e.clientX, y: e.clientY } };
}

export function lessonRoute(lessonId: string): Route {
  const lesson = LESSON_BY_ID[lessonId];
  return lesson ? { name: 'level', world: lesson.world, lessonId } : { name: 'map' };
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => '');
  return parseHash(hash);
}
