import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';

/**
 * Seconds since `trigger` last changed, re-rendering at ~30 fps until `end`. Starts (and stays)
 * at `end` on mount and under reduced motion, so a freshly opened level shows the finished state.
 */
export function useReplayClock(trigger: number, end: number): number {
  const [t, setT] = useState(end);
  const start = useRef<number | null>(null);
  const first = useRef(true);
  const last = useRef(0);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (prefersReducedMotion()) return;
    start.current = performance.now();
    last.current = 0;
    setT(0);
  }, [trigger]);
  useFrame(() => {
    if (start.current === null) return;
    const e = (performance.now() - start.current) / 1000;
    if (e >= end) {
      start.current = null;
      setT(end);
    } else if (e - last.current > 1 / 30) {
      last.current = e;
      setT(e);
    }
  });
  return t;
}
