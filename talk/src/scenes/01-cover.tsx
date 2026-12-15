import { motion } from 'motion/react';
import { SPEAKER } from '../config.ts';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading } from './ui.tsx';

function Cover() {
  const who = [SPEAKER.name, SPEAKER.studentId, SPEAKER.date].filter(Boolean).join('　·　');
  return (
    <div className="cover">
      <Appear show from="left" delay={0.1}>
        <p className="cover__course">{SPEAKER.course}</p>
      </Appear>
      <Heading text="像素之下" size={176} delay={0.35} className="cover__title" />
      <Appear show from="left" delay={0.95}>
        <p className="cover__sub">把计算机拆开来看</p>
      </Appear>
      <Appear show from="none" delay={1.3}>
        <p className="cover__who">{who}</p>
      </Appear>
      <motion.span className="live-badge" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6, duration: 0.6, ease: EASE }}>
        <i />
        实时运行
      </motion.span>
      <motion.p className="cover__note" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.9, duration: 0.6 }}>
        右边是正在运行的游戏本身，不是截图。接下来的演示都在它上面完成。
      </motion.p>
      <motion.p
        className="cover__hint"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.8, 0.35, 0.8] }}
        transition={{ delay: 2.6, duration: 3, repeat: Infinity, repeatType: 'reverse' }}
      >
        按空格开始 · 按 ? 查看按键
      </motion.p>
    </div>
  );
}

export const cover: Segment = {
  id: 'cover',
  title: '像素之下',
  seconds: 20,
  beats: 1,
  game: 'window',
  driver: { restore: (_b, p, s) => p.go('#/', s) },
  View: Cover,
};
