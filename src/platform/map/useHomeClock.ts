import { useEffect, useRef, useState } from 'react';
import { makeTimeline, momentAt } from './acts.ts';

export function useHomeClock(still: boolean, pause: boolean) {
  const [timeline] = useState(() => makeTimeline(Math.floor(Math.random() * 2 ** 31)));
  const elapsed = useRef(0);
  const [moment, setMoment] = useState(() => momentAt(timeline, 0));
  useEffect(() => {
    if (still || pause) return;
    let prev = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      if (!document.hidden) elapsed.current += Math.min(0.24, (now - prev) / 1000);
      prev = now;
      const next = momentAt(timeline, elapsed.current);
      setMoment((m) => (m.act === next.act && m.shape === next.shape ? m : next));
    }, 125);
    return () => clearInterval(timer);
  }, [timeline, pause, still]);
  return still ? momentAt(timeline, 4) : moment;
}
