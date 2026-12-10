import { useSyncExternalStore } from 'react';
import { hasLesson, isWorldId, LESSON_BY_ID } from './catalog.ts';
import type { WorldId } from './contracts.ts';

export type Route =
  | { readonly name: 'map' }
  | { readonly name: 'world'; readonly world: WorldId }
  | { readonly name: 'level'; readonly world: WorldId; readonly lessonId: string };

/** `#/` map · `#/w/cpu` world · `#/w/cpu/R04` level. Unknown paths fall back to the map. */
export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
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
  if (route.name === 'world') return `#/w/${route.world}`;
  if (route.name === 'level') return `#/w/${route.world}/${route.lessonId}`;
  return '#/';
}

export function navigate(route: Route): void {
  const next = routeToHash(route);
  if (window.location.hash !== next) window.location.hash = next;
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
