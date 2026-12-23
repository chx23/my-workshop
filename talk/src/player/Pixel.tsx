import { motion, useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import type { Spot } from './types.ts';

/**
 * The talk's one actor: a single gold pixel that never leaves the stage. Like the player in the maze it
 * only moves along rows and columns, first across, then up or down, and leaves a short trail of cells.
 */
const TRAIL = 7;
const same = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y && a.size === b.size && a.light === b.light;

export function Pixel({ spot }: { spot: Spot }) {
  const still = useReducedMotion();
  const now = useRef(spot);
  const was = useRef(spot);
  if (!same(now.current, spot)) {
    was.current = now.current;
    now.current = spot;
  }
  const from = was.current;
  const size = spot.size ?? 28;
  const light = spot.light ?? 1;
  const far = Math.abs(spot.x - from.x) + Math.abs(spot.y - from.y);
  const time = still ? 0 : Math.min(1.25, 0.35 + far / 1700);
  // the corner of the path comes when the first leg is done
  const turn = far ? Math.max(0.15, Math.min(0.85, Math.abs(spot.x - from.x) / far)) : 0.5;
  return (
    <div className="pixel-actor" aria-hidden>
      {Array.from({ length: TRAIL }, (_, i) => {
        const lead = i === 0;
        return (
          <motion.i
            key={i}
            data-lead={lead}
            initial={false}
            animate={{
              x: [null, spot.x - size / 2, spot.x - size / 2],
              y: [null, from.y - (from.size ?? 28) / 2, spot.y - size / 2],
              width: size,
              height: size,
              opacity: lead ? light : [0, light ? 0.5 - i * 0.06 : 0, 0],
            }}
            transition={{ duration: time, ease: [0.5, 0, 0.2, 1], times: [0, turn, 1], delay: still ? 0 : i * 0.035, width: { duration: time }, height: { duration: time } }}
          />
        );
      })}
    </div>
  );
}
