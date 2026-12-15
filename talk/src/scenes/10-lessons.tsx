import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { EASE, Heading, Kicker } from './ui.tsx';

const CARDS = [
  ['两个 AI 同时改了同一个文件', '每个目录指定一个负责人，世界之间不互相引用，合入前用脚本检查'],
  ['看演示过关，也被算成了自己完成', '独立挑战和检查点分开记，进度只算自己做出来的'],
  ['宽屏上，三维标签比零件还宽', '写脚本把全站 182 个页面在两种屏幕尺寸下逐个量，超宽的全部改掉'],
  ['AI 说做完了，其实没做完', '要看到测试日志、截图或能重跑的命令；改动大的，另找一个 AI 审查'],
];

function Lessons({ beat }: { beat: number }) {
  return (
    <div className="lessons">
      <Kicker>10　经验</Kicker>
      <Heading text="四个坑，以及之后定下的做法" size={72} />
      <div className="lessons__grid">
        {CARDS.map(([q, a], i) => {
          const flipped = beat > i;
          return (
            <motion.div
              key={q}
              className="flip"
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE, delay: 0.6 + i * 0.12 }}
            >
              <motion.div className="flip__inner" animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.9, ease: [0.65, 0, 0.35, 1] }}>
                <div className="flip__face">
                  <span className="tag-bad">问题</span>
                  <p>{q}</p>
                </div>
                <div className="flip__face flip__face--back">
                  <span className="flip__was">{q}</span>
                  <span className="tag-good">之后的做法</span>
                  <p>{a}</p>
                </div>
              </motion.div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export const lessons: Segment = { id: 'lessons', title: '经验', seconds: 40, beats: 5, game: 'hidden', View: Lessons };
