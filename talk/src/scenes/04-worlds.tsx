import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Count, EASE, Heading, Kicker } from './ui.tsx';

const WORLDS = [
  { name: '比特之源', lesson: 'D01 比特与开关', ch: 'Ch1', img: 'D01', color: 'var(--w-bits)' },
  { name: '门电路工坊', lesson: 'L04 全加器', ch: 'Ch1–2', img: 'L04', color: 'var(--w-logic)' },
  { name: '处理器核心', lesson: 'R07 五级流水线', ch: 'Ch2', img: 'R07', color: 'var(--w-cpu)' },
  { name: '编译器', lesson: 'C01 语法树', ch: 'Ch5', img: 'C01', color: 'var(--w-compiler)' },
  { name: '操作系统', lesson: 'O07 哲学家就餐', ch: 'Ch3', img: 'O07', color: 'var(--w-os)' },
  { name: '算法与数据结构', lesson: 'A02 二分查找', ch: 'Ch4、7、8', img: 'A02', color: 'var(--w-algo)' },
  { name: '智能计算', lesson: 'N08 迷你 GPT', ch: 'Ch10', img: 'N08', color: 'var(--w-ai)' },
  { name: '计算理论', lesson: 'T01 图灵机', ch: 'Ch11', img: 'T01', color: 'var(--w-theory)' },
];

const STATS = [
  { n: 70, label: '正式挑战' },
  { n: 73, label: '知识检查点' },
  { n: 8, label: '沙盒' },
];

function Worlds({ beat }: { beat: number }) {
  return (
    <div className="worlds" data-beat={beat}>
      <Kicker>04 · 全景</Kicker>
      <Heading text="八个世界，覆盖整门课" size={72} />
      <motion.div
        className="worlds__stats"
        animate={beat >= 1 ? { y: -222, scale: 0.55, x: 1080 } : { y: 0, scale: 1, x: 0 }}
        transition={{ duration: 0.9, ease: EASE }}
      >
        {STATS.map((s, i) => (
          <div key={s.label}>
            <b>
              <Count to={s.n} show delay={0.5 + i * 0.25} />
            </b>
            <span>{s.label}</span>
          </div>
        ))}
      </motion.div>
      <div className="worlds__grid">
        {WORLDS.map((w, i) => (
          <motion.figure
            key={w.name}
            style={{ ['--c' as string]: w.color }}
            initial={{ opacity: 0, y: 80, rotateX: 28 }}
            animate={beat >= 1 ? { opacity: 1, y: 0, rotateX: 0 } : { opacity: 0, y: 80, rotateX: 28 }}
            transition={{ duration: 0.8, ease: EASE, delay: beat >= 1 ? 0.35 + i * 0.09 : 0 }}
          >
            <img src={`/img/${w.img}.jpg`} alt="" />
            <figcaption>
              <b>
                <i />
                {w.name}
              </b>
              <span>{w.lesson}</span>
              <em>{w.ch}</em>
            </figcaption>
          </motion.figure>
        ))}
      </div>
    </div>
  );
}

export const worlds: Segment = {
  id: 'worlds',
  title: '八个世界',
  seconds: 40,
  beats: 2,
  game: 'backdrop',
  driver: { restore: (_b, p, s) => p.go('#/atlas', s) },
  View: Worlds,
};
