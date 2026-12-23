import { motion } from 'motion/react';
import { SPEAKER } from '../config.ts';
import { hall } from '../pilot/game.ts';
import { DOT } from '../player/GameFrame.tsx';
import type { Segment } from '../player/types.ts';
import { EASE, LOW, Say } from './ui.tsx';

function End({ beat }: { beat: number }) {
  if (beat === 0) return <Say beat={0} title="代码是 AI 写的" note="想做什么、要不要、够不够好，是我定的" />;
  return (
    <motion.div className="thanks" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE, delay: 1.7 }}>
      <h1>谢谢大家</h1>
      <img src="/img/qr.png" alt={'二维码，' + SPEAKER.site} />
      <p>扫码来玩</p>
    </motion.div>
  );
}

export const end: Segment = {
  id: 'end',
  title: '结尾',
  seconds: 30,
  beats: 2,
  game: (b) => (b === 0 ? 'full' : 'dot'),
  pixel: (b) => (b === 0 ? LOW : { x: DOT.x, y: DOT.y, size: DOT.size }),
  driver: { restore: (_b, p, s) => hall(p, s) },
  View: End,
};
