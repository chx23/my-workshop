import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading, Kicker } from './ui.tsx';

const LAYERS = [
  { name: '游戏画面', note: '迷宫里的一颗像素', color: 'var(--cyan)' },
  { name: '显存', note: 'Ch2、Ch7 内存寻址', color: 'var(--gold)' },
  { name: '处理器', note: 'Ch2 机器语言与体系结构', color: 'var(--w-cpu)' },
  { name: '程序与编译', note: 'Ch5 程序设计语言', color: 'var(--violet)' },
  { name: '门电路', note: 'Ch1–2 布尔逻辑与加法器', color: 'var(--cyan)' },
  { name: '比特', note: '0 和 1', color: 'var(--gold)' },
];

const DROP = 2.6; // seconds for the pixel to fall through all six layers

function Question({ beat }: { beat: number }) {
  return (
    <div className="question">
      <Kicker>02 · 起点</Kicker>
      <Heading text={'屏幕亮起一颗像素，\n计算机里发生了什么？'} size={80} />
      <div className="question__left">
        <Appear show={beat >= 1} delay={0.2}>
          <h3>课上的概念一层压一层</h3>
          <p>比特、门电路、指令、编译、调度……每章都讲清楚了，但很难看到它们怎样连成一台机器。</p>
        </Appear>
        <Appear show={beat >= 2} delay={0.2}>
          <h3>用一颗像素把它们串起来</h3>
          <p>从游戏画面一层层往下追，直到门电路里的一次进位。</p>
        </Appear>
        <Appear show={beat >= 2} delay={DROP}>
          <h3 className="gold">先动手，再看因果</h3>
          <p>每一层都能亲手操作，并且对得上课件的章节和页码。</p>
        </Appear>
      </div>
      <div className="stack">
        <motion.span
          className="stack__rail"
          initial={{ scaleY: 0 }}
          animate={{ scaleY: beat >= 1 ? 1 : 0 }}
          transition={{ duration: 1.2, ease: EASE, delay: 0.2 }}
        />
        {LAYERS.map((l, i) => (
          <motion.div
            key={l.name}
            className="stack__row"
            style={{ ['--c' as string]: l.color }}
            initial={{ opacity: 0, x: 60 }}
            animate={beat >= 1 ? { opacity: 1, x: 0 } : { opacity: 0, x: 60 }}
            transition={{ duration: 0.7, ease: EASE, delay: beat >= 1 ? 0.25 + i * 0.14 : 0 }}
          >
            <motion.i
              className="stack__dot"
              animate={beat >= 2 ? { scale: [1, 1.9, 1], boxShadow: ['0 0 0 0 var(--c)', '0 0 28px 6px var(--c)', '0 0 10px 1px var(--c)'] } : { scale: 1 }}
              transition={{ duration: 0.6, delay: beat >= 2 ? 0.2 + (i / (LAYERS.length - 1)) * DROP : 0 }}
            />
            <b>{l.name}</b>
            <span>{l.note}</span>
          </motion.div>
        ))}
        {beat >= 2 && (
          <motion.span
            className="stack__pixel"
            initial={{ top: 30, opacity: 0 }}
            animate={{ top: [30, 30 + 5 * 118], opacity: [0, 1, 1, 0.9] }}
            transition={{ duration: DROP, ease: [0.45, 0, 0.55, 1], delay: 0.2 }}
          />
        )}
      </div>
    </div>
  );
}

export const question: Segment = { id: 'question', title: '一颗像素的来历', seconds: 40, beats: 3, game: 'hidden', View: Question };
