import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef, useState } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';

/** The way between two nodes of one tree: up to where they part, then down again. */
export function treeRoute(parents: readonly (number | null)[], from: number, to: number): number[] {
  const up = (n: number) => {
    const out = [n];
    for (let p = parents[n]; p !== null && p !== undefined; p = parents[p]) out.push(p);
    return out;
  };
  const a = up(from);
  const b = up(to);
  const meet = a.find((n) => b.includes(n)) ?? to;
  return [...a.slice(0, a.indexOf(meet) + 1), ...b.slice(0, b.indexOf(meet)).reverse()];
}

/**
 * Plays a list of positions on the real board, one move at a time, starting after `delay`.
 * A new `key` starts the new list; the board always ends on its last entry.
 */
export function useWalk<T>(route: readonly T[], key: string, delay = 0, beat = 0.13): T {
  const [at, setAt] = useState(route.length - 1);
  const run = useRef({ key, wait: 0, i: route.length - 1, n: route.length });
  useLayoutEffect(() => {
    if (run.current.key === key) return;
    const still = stageBridge.motionReduced();
    run.current = { key, wait: still ? 0 : delay, i: still ? route.length - 1 : 0, n: route.length };
    setAt(run.current.i);
    // the list belongs to the key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useFrame((_, raw) => {
    const r = run.current;
    if (r.i >= r.n - 1) return;
    r.wait -= Math.min(raw, 0.05);
    if (r.wait > 0) return;
    r.wait = beat;
    r.i += 1;
    sfx('relay', { gain: 0.3, pitch: 1.2 });
    setAt(r.i);
  });
  return route[Math.min(run.current.key === key ? at : 0, route.length - 1)];
}
