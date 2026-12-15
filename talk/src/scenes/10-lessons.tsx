import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { EASE, Heading, Kicker } from './ui.tsx';

const CARDS = [
  ['并行开发时互相改到同一个文件', '给每个目录定好负责人，世界之间不互相引用，合入前用检查脚本拦截'],
  ['「看演示」通关被算成自己做出来', '把「独立挑战」和「检查点」分开记，进度数字只算自己验证通过的'],
  ['宽屏上三维标签比零件还宽', '写检查脚本，把全站 182 个页面在两种屏幕尺寸下逐个量一遍，超宽清零'],
  ['AI 说「完成了」不等于真的完成', '证据先行：测试日志、截图、可重跑命令；高风险改动必须独立审查'],
];

function Lessons({ beat }: { beat: number }) {
  return (
    <div className="lessons">
      <Kicker>10 · 经验</Kicker>
      <Heading text="踩过的坑，和换来的规矩" size={72} />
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
                  <span className="tag-bad small">{q}</span>
                  <span className="tag-good">做法</span>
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

export const lessons: Segment = { id: 'lessons', title: '踩过的坑', seconds: 40, beats: 5, game: 'hidden', View: Lessons };
