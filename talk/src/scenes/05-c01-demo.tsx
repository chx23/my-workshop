import { freshC01, playTo, restoreTo, submit } from '../pilot/game.ts';
import type { Segment } from '../player/types.ts';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Caption, EASE, type CaptionText } from './ui.tsx';

const CAPTIONS: CaptionText[] = [
  { kicker: '现场演示 · C01 表达式与语法树', title: '任务：让第二个表达式输出 (a + b) × c − a % 3', note: '一关的流程：读任务 → 动手 → 提交判题' },
  { kicker: '编译', tag: 'Ch5 程序设计语言', title: '源码 → 单词 → 语法树 → 汇编', note: '加号在树顶、乘号在下面：所以先算 b × c，再加 a' },
  { kicker: '动手改一行', title: '加上括号，树的形状跟着变', note: '树根换成减号：左边 (a + b) × c，右边 a % 3' },
  { kicker: '点树上的节点', title: '源码、单词、指令同时亮起', note: '% 没有对应的单条指令，编译器用 DIV、MUL、SUB 拼出余数' },
  { kicker: '运行', title: '在我们自己写的 CPU 上跑', note: '7 + 3 × 4 = 19，(7 + 3) × 4 − 7 % 3 = 39' },
  { kicker: '提交判题', title: '同一套引擎核对结果', note: '看演示通过只记「检查点」，自己做出来才算「独立挑战」' },
];

const PILLARS = [
  ['动手', '三维舞台和操作面板都能直接上手'],
  ['判题', '交给同一套引擎，多组输入复核'],
  ['提示', '三级：方向、方法、几乎是答案'],
  ['计分', '独立挑战与检查点分开记'],
  ['出处', '73 个检查点都标了课件章节和页码'],
];

const BAND = { left: 160, top: 904, width: 1600 };

function C01Demo({ beat }: { beat: number }) {
  // The last beat plays two moments from one click: the result, then how every lesson works.
  const [lesson, setLesson] = useState(false);
  useEffect(() => {
    setLesson(false);
    if (beat !== 5) return;
    const t = window.setTimeout(() => setLesson(true), 3200);
    return () => window.clearTimeout(t);
  }, [beat]);
  return (
    <AnimatePresence mode="wait">
      {lesson ? (
        <motion.div
          key="pillars"
          className="pillars"
          style={BAND}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE }}
        >
          {PILLARS.map(([k, v], i) => (
            <motion.div
              key={k}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.15 + i * 0.12 }}
            >
              <b>{k}</b>
              <span>{v}</span>
            </motion.div>
          ))}
        </motion.div>
      ) : (
        <motion.div key="caption" exit={{ opacity: 0, transition: { duration: 0.25 } }}>
          <Caption band beat={beat} text={CAPTIONS[beat]} style={BAND} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export const c01Demo: Segment = {
  id: 'c01',
  title: '演示：改代码看语法树',
  seconds: 100,
  beats: CAPTIONS.length,
  game: 'stage',
  driver: {
    async restore(b, p, s) {
      if (b === 0) return freshC01(p, s);
      await restoreTo(p, s, Math.min(b, 4) - 1);
      if (b === 5) await submit(p, s, false);
    },
    async run(b, p, s) {
      if (b === 5) return submit(p, s, true);
      await playTo(p, s, b - 1);
    },
  },
  View: C01Demo,
};
