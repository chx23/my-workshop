import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Ride } from './AtlasRig.tsx';
import { onLine, settle, step, type Halt } from './ride.ts';

/** Scene units travelled for one pixel of wheel or drag: three notches of a wheel make a station. */
const WHEEL = 0.0125, DRAG = 0.0105;
const REST_MS = 190;

/** Drives the tram: the wheel, a sideways drag on the table, and the arrow keys. */
export function useRideInput(ride: RefObject<Ride>, halt: Halt, enabled: boolean, arrive: (h: Halt) => void) {
  const now = useRef({ halt, arrive });
  useLayoutEffect(() => {
    now.current = { halt, arrive };
  });
  useEffect(() => {
    if (!enabled) return;
    let rest = 0, way = 0, last = 0;
    let drag: { x: number; id: number } | null = null;
    const stop = () => {
      const h = settle(ride.current!.goal, way);
      ride.current!.goal = h.s;
      way = 0;
      now.current.arrive(h);
    };
    const push = (by: number) => {
      const r = ride.current!;
      if (Math.sign(by) !== Math.sign(way)) way = 0;
      way += by;
      r.goal = onLine(r.goal + by);
      window.clearTimeout(rest);
      rest = window.setTimeout(stop, drag ? 1e6 : REST_MS);
    };
    const onStage = (e: Event) => e.target instanceof HTMLCanvasElement && Boolean(e.target.closest('.stage')) && !document.querySelector('[role=dialog]');
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.buttons || !onStage(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      // one flick of a wheel or trackpad must not cross the whole table
      const px = Math.max(-140, Math.min(140, d * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)));
      const soon = e.timeStamp - last < 24 ? 0.6 : 1;
      last = e.timeStamp;
      push(px * WHEEL * soon);
    };
    const down = (e: PointerEvent) => {
      if (e.button === 0 && onStage(e)) drag = { x: e.clientX, id: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!dx) return;
      drag.x = e.clientX;
      push(-dx * DRAG);
    };
    const up = () => {
      if (!drag) return;
      drag = null;
      window.clearTimeout(rest);
      if (way) stop();
    };
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('[role=dialog]') || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select'))) return;
      const by = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key];
      if (!by) return;
      e.preventDefault();
      const h = step(now.current.halt, by);
      ride.current!.goal = h.s;
      now.current.arrive(h);
    };
    document.addEventListener('wheel', wheel, { capture: true, passive: false });
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', key);
    return () => {
      window.clearTimeout(rest);
      document.removeEventListener('wheel', wheel, true);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', key);
    };
  }, [enabled, ride]);
}
