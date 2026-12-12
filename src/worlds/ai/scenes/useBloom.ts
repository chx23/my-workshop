import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { stageBridge } from '../../../platform/three/stageBridge.ts';

/**
 * Counts from 0 up to `total` over about `durationMs` every time `key` changes, so a result can
 * grow on screen step by step. React state is only touched ~12 times a second.
 */
export function useBloom(total: number, key: unknown, durationMs = 2600): number {
  const [shown, setShown] = useState(total);
  const t = useRef(1);
  const last = useRef(total);
  useEffect(() => {
    if (stageBridge.motionReduced()) {
      t.current = 1;
      setShown(total);
      return;
    }
    t.current = 0;
    last.current = 0;
    setShown(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (t.current >= 1) setShown(total);
  }, [total]);
  const acc = useRef(0);
  useFrame((_, dt) => {
    if (t.current >= 1) return;
    t.current = stageBridge.motionReduced() ? 1 : Math.min(1, t.current + (dt * 1000) / durationMs);
    acc.current += dt;
    const next = Math.round(total * t.current);
    if ((acc.current > 0.08 || t.current >= 1) && next !== last.current) {
      acc.current = 0;
      last.current = next;
      setShown(next);
    }
  });
  return shown;
}
