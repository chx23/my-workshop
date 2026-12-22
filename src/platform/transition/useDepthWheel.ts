import { useLayoutEffect, useRef, useState } from 'react';

// A trackpad gesture can outlive an entire route. Keep the latch across mounts,
// releasing it on reversal or after the inertial tail ends.
let last = 0;
let sum = 0;
let latched = false;
export function useDepthWheel(action: (deeper: boolean) => void, enabled = true) {
  const latest = useRef(action);
  useLayoutEffect(() => {
    latest.current = action;
  });
  useLayoutEffect(() => {
    if (!enabled) return;
    const wheel = (e: WheelEvent) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.buttons ||
        !e.deltaY ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ||
        !(e.target instanceof HTMLCanvasElement) ||
        !e.target.closest('.stage') ||
        document.querySelector('[role=dialog]')
      )
        return;
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
      const now = performance.now();
      if (now - last > 155 || sum * d < 0) {
        sum = 0;
        latched = false;
      }
      last = now;
      sum += d;
      e.preventDefault();
      e.stopPropagation();
      if (!latched && Math.abs(sum) >= 36) {
        latched = true;
        // scrolling on goes further in, as on any page
        latest.current(sum > 0);
      }
    };
    document.addEventListener('wheel', wheel, { capture: true, passive: false });
    return () => document.removeEventListener('wheel', wheel, true);
  }, [enabled]);
}

// Only a lesson entered through a node's wheel gesture borrows its reverse.
// The first native zoom or drag returns control to the lesson camera.
let entered = '';
export function enterByWheel(id: string) {
  entered = id;
}
export function useWheelReturn(id: string, back: () => void) {
  const [armed, setArmed] = useState(() => entered === id);
  useLayoutEffect(() => {
    entered = '';
    if (!armed) return;
    const release = () => setArmed(false);
    document.addEventListener('pointerdown', release, { once: true });
    return () => document.removeEventListener('pointerdown', release);
  }, [armed]);
  useDepthWheel((deeper) => (deeper ? setArmed(false) : back()), armed);
}
