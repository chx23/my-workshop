import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { EASE, Kicker, Heading, Odometer } from './ui.tsx';

const WORLDS = [
  { name: '比特之源', what: '整数、小数、文字、图像怎样存成 0 和 1', lesson: 'D01 比特与开关', ch: 'Ch1', img: 'D01', color: 'var(--w-bits)' },
  { name: '门电路工坊', what: '只用与非门，搭到一台 8 位计算机', lesson: 'L04 全加器', ch: 'Ch1–2', img: 'L04', color: 'var(--w-logic)' },
  { name: '处理器核心', what: '指令怎样被取出、译码、执行', lesson: 'R07 五级流水线', ch: 'Ch2', img: 'R07', color: 'var(--w-cpu)' },
  { name: '编译器', what: '一行代码怎样变成机器指令', lesson: 'C01 语法树', ch: 'Ch5', img: 'C01', color: 'var(--w-compiler)' },
  { name: '操作系统', what: '多个进程怎样分一颗 CPU', lesson: 'O07 哲学家就餐', ch: 'Ch3', img: 'O07', color: 'var(--w-os)' },
  { name: '算法与数据结构', what: '查找、排序、递归、链表和树', lesson: 'A02 二分查找', ch: 'Ch4、7、8', img: 'A02', color: 'var(--w-algo)' },
  { name: '智能计算', what: '从搜索树到神经网络和小型 GPT', lesson: 'N08 迷你 GPT', ch: 'Ch10', img: 'N08', color: 'var(--w-ai)' },
  { name: '计算理论', what: '图灵机、停机问题、P 与 NP', lesson: 'T01 图灵机', ch: 'Ch11', img: 'T01', color: 'var(--w-theory)' },
];

const STATS = [
  { n: '70', label: '正式挑战' },
  { n: '73', label: '知识检查点' },
  { n: '8', label: '沙盒' },
];

/** Card grid on the stage (matches .worlds__grid in scenes.css). */
const GRID = { left: 120, top: 296, colW: 402, rowH: 340, gap: 24 };
const NEXT = 3; // the compiler world: the next demo opens its first lesson
/** The compiler card's picture on the stage: the C01 demo grows the live game out of it. */
export const NEXT_CARD = { x: GRID.left + NEXT * (GRID.colW + GRID.gap), y: GRID.top, w: GRID.colW, h: 176 };

function Worlds({ beat }: { beat: number }) {
  return (
    <div className="worlds" data-beat={beat}>
      <Kicker>04　全部内容</Kicker>
      <Heading text="八个世界，对应课程的主要章节" size={72} />
      <motion.div
        className="worlds__stats"
        initial={false}
        animate={beat >= 1 ? { x: 1104, y: -255, scale: 0.6, opacity: beat >= 2 ? 0 : 1 } : { x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={{ duration: 0.9, ease: EASE }}
      >
        {STATS.map((s, i) => (
          <div key={s.label}>
            <b>
              <Odometer value={s.n} show delay={0.4 + i * 0.2} />
            </b>
            <span>{s.label}</span>
          </div>
        ))}
      </motion.div>
      <div className="worlds__grid">
        {WORLDS.map((w, i) => {
          const dim = beat >= 2 && i !== NEXT;
          const lit = beat >= 2 && i === NEXT;
          return (
            <motion.figure
              key={w.name}
              style={{ ['--c' as string]: w.color }}
              data-lit={lit}
              initial={{ opacity: 0, y: 80, rotateX: 28 }}
              animate={beat >= 1 ? { opacity: dim ? 0.28 : 1, y: 0, rotateX: 0, scale: lit ? 1.04 : 1 } : { opacity: 0, y: 80, rotateX: 28, scale: 1 }}
              transition={{ duration: 0.8, ease: EASE, delay: beat === 1 ? 0.3 + i * 0.09 : 0 }}
            >
              <img src={`/img/${w.img}.jpg`} alt="" />
              <figcaption>
                <b>{w.name}</b>
                <span>{w.what}</span>
                <em>
                  {w.lesson}
                  <i>{w.ch}</i>
                </em>
              </figcaption>
            </motion.figure>
          );
        })}
      </div>
      <motion.p
        className="worlds__next"
        initial={false}
        animate={beat >= 2 ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={{ duration: 0.6, ease: EASE, delay: beat >= 2 ? 0.4 : 0 }}
      >
        下面打开编译器世界的第一关 C01 ↓
      </motion.p>
    </div>
  );
}

export const worlds: Segment = {
  id: 'worlds',
  title: '八个世界',
  seconds: 40,
  beats: 3,
  game: 'backdrop',
  driver: { restore: (_b, p, s) => p.go('#/atlas', s) },
  View: Worlds,
};
