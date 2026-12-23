import { motion } from 'motion/react';
import { SPEAKER } from '../config.ts';
import { hall, openingRuns, playOpening } from '../pilot/game.ts';
import { useGame, useStory } from '../player/story.ts';
import type { Segment } from '../player/types.ts';
import { EASE } from './ui.tsx';

function Open({ beat }: { beat: number }) {
  const { ready } = useStory();
  const running = useGame(openingRuns, false);
  const dark = beat === 0 || (!running && !ready);
  return (
    <>
      {/* the black page the pixel waits on; the game's own opening starts from the same picture */}
      <div className="dark" data-on={dark} />
      {beat === 1 && ready && (
        <>
          <div className="floor" aria-hidden />
          <motion.div className="who" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.2 }}>
            <h1>{SPEAKER.name}</h1>
            <p>
              {SPEAKER.course}
              {SPEAKER.studentId && <span>{SPEAKER.studentId}</span>}
            </p>
          </motion.div>
        </>
      )}
    </>
  );
}

export const open: Segment = {
  id: 'open',
  title: '开场',
  seconds: 30,
  beats: 2,
  game: 'full',
  pixel: (b) => (b === 0 ? { x: 960, y: 540, size: 40 } : { x: 960, y: 540, size: 40, light: 0 }),
  driver: {
    async restore(b, p, s) {
      if (b === 0) return hall(p, s);
      await playOpening(p, s);
      await hall(p, s);
      await p.sleep(300, s);
    },
  },
  View: Open,
};
