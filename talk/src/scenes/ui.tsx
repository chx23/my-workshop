import { motion } from 'motion/react';
import type { ReactNode } from 'react';

export const EASE = [0.16, 1, 0.3, 1] as const;

/** Large words with, at most, one line of explanation. `beat` makes them change together. */
export function Say({ beat, title, note, at = 'low', wait = 0.25 }: { beat: number | string; title: ReactNode; note?: ReactNode; at?: 'low' | 'side' | 'big'; wait?: number }) {
  return (
    <>
      {at === 'low' && <div className="floor" aria-hidden />}
      <div className="say" data-at={at}>
        <motion.h1 key={'t' + beat} initial={{ opacity: 0, x: 26 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, ease: EASE, delay: wait }}>
          {title}
        </motion.h1>
        {note && (
          <motion.p key={'n' + beat} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: wait + 0.25 }}>
            {note}
          </motion.p>
        )}
      </div>
    </>
  );
}

/** Where the pixel waits beside `Say`. */
export const LOW = { x: 112, y: 946, size: 30 } as const;
export const BIG = { x: 124, y: 508, size: 64 } as const;
export const SIDE = { x: 112, y: 328, size: 30 } as const;

/** Someone types: the pixel is the caret, so only the letters are drawn here. */
export function Typed({ text, wait = 0.3, speed = 0.055 }: { text: string; wait?: number; speed?: number }) {
  return (
    <span aria-label={text}>
      {[...text].map((ch, i) => (
        <motion.span key={i} aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.01, delay: wait + i * speed }}>
          {ch}
        </motion.span>
      ))}
    </span>
  );
}
