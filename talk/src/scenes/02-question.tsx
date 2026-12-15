import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading, Kicker } from './ui.tsx';

const LAYERS = [
  { name: '游戏画面', note: '迷宫里亮起的一格', color: 'var(--cyan)' },
  { name: '显存', note: 'Ch2、Ch7　内存寻址', color: 'var(--gold)' },
  { name: '处理器', note: 'Ch2　机器语言', color: 'var(--w-cpu)' },
  { name: '程序与编译', note: 'Ch5　程序设计语言', color: 'var(--violet)' },
  { name: '门电路', note: 'Ch1–2　布尔逻辑与加法器', color: 'var(--cyan)' },
  { name: '比特', note: '0 和 1', color: 'var(--gold)' },
];

const ROW = 118; // distance between stack rows
const STACK = { left: 1180, top: 300 }; // matches .stack in scenes.css
const DROP = 2.6; // seconds for the pixel to fall through all six layers

/** Where the falling pixel ends, on the stage: the next scene picks it up from here. */
export const PIXEL_LANDING = { x: STACK.left + 37 + 12, y: STACK.top + 28 + 12 + 5 * ROW };

function Question({ beat }: { beat: number }) {
  return (
    <div className="question">
      {/* The question opens alone in the middle, then moves up to make room. */}
      <motion.div
        className="question__head"
        initial={false}
        animate={beat >= 1 ? { y: 0, scale: 1 } : { y: 250, scale: 1.18 }}
        transition={{ duration: 1, ease: EASE }}
      >
        <Kicker>02　出发点</Kicker>
        <Heading text={'屏幕上亮起一格，\n计算机里发生了什么？'} size={84} />
      </motion.div>
      <div className="question__left">
        <Appear show={beat >= 1} delay={0.3}>
          <h3>这门课讲了很多层</h3>
          <p>比特、门电路、指令、编译、进程调度，每章单独学都能懂，可我一直没看清它们怎么拼成一台能用的机器。</p>
        </Appear>
        <Appear show={beat >= 2} delay={0.2}>
          <h3>我挑了一格像素往下追</h3>
          <p>从迷宫里亮起的一格出发，经过显存、处理器、编译器，一直看到加法器里的进位。</p>
        </Appear>
        <Appear show={beat >= 2} delay={DROP}>
          <h3 className="gold">每一层都能上手操作</h3>
          <p>可以自己点、自己改，旁边标着对应的课件章节和页码。</p>
        </Appear>
      </div>
      <div className="stack">
        <motion.span
          className="stack__rail"
          initial={{ scaleY: 0 }}
          animate={{ scaleY: beat >= 1 ? 1 : 0 }}
          transition={{ duration: 1.2, ease: EASE, delay: 0.3 }}
        />
        {LAYERS.map((l, i) => (
          <motion.div
            key={l.name}
            className="stack__row"
            style={{ ['--c' as string]: l.color, top: i * ROW }}
            initial={{ opacity: 0, x: 60 }}
            animate={beat >= 1 ? { opacity: 1, x: 0 } : { opacity: 0, x: 60 }}
            transition={{ duration: 0.7, ease: EASE, delay: beat >= 1 ? 0.35 + i * 0.14 : 0 }}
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
            initial={{ top: 0, opacity: 0 }}
            animate={{ top: [0, 5 * ROW], opacity: [0, 1, 1, 1] }}
            transition={{ duration: DROP, ease: [0.45, 0, 0.55, 1], delay: 0.2 }}
          />
        )}
      </div>
    </div>
  );
}

export const question: Segment = { id: 'question', title: '一格像素的来历', seconds: 40, beats: 3, game: 'hidden', View: Question };
