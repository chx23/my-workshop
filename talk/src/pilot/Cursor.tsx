import { useEffect, useRef, useState } from 'react';
import { pilot } from './pilot.ts';

/**
 * The pilot's hand: a gold cursor that glides to each control before it is pressed, and key caps
 * for keyboard input, so the audience can see what was operated. Lives outside the scaled stage
 * (viewport pixels, same as the pilot's coordinates).
 */
export function PilotCursor() {
  const [pos, setPos] = useState<{ x: number; y: number; press: number; shown: boolean }>({ x: -80, y: -80, press: 0, shown: false });
  const [key, setKey] = useState<{ label: string; n: number } | null>(null);
  const hide = useRef(0);
  const keyTimer = useRef(0);

  useEffect(
    () =>
      pilot.on((e) => {
        if (e.type === 'cursor') {
          window.clearTimeout(hide.current);
          setPos((p) => ({ x: e.x, y: e.y, press: e.press ? p.press + 1 : p.press, shown: true }));
          hide.current = window.setTimeout(() => setPos((p) => ({ ...p, shown: false })), 2200);
        } else if (e.type === 'cursor-hide') {
          setPos((p) => ({ ...p, shown: false }));
        } else {
          window.clearTimeout(keyTimer.current);
          setKey((k) => ({ label: e.label, n: (k?.n ?? 0) + 1 }));
          keyTimer.current = window.setTimeout(() => setKey(null), 1300);
        }
      }),
    [],
  );

  return (
    <>
      <div className="pilot-cursor" data-shown={pos.shown} style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }} aria-hidden>
        <svg viewBox="0 0 32 32" width="34" height="34">
          <path d="M6 3 L26 17 L16.5 18.6 L11.5 28 Z" fill="var(--gold)" stroke="#2a1d00" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
        {pos.press > 0 && <span key={pos.press} className="pilot-ripple" />}
      </div>
      {key && (
        <div key={key.n} className="pilot-key" aria-hidden>
          <kbd>{key.label}</kbd>
        </div>
      )}
    </>
  );
}
