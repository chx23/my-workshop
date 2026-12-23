import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { H, W } from '../player/Stage.tsx';
import type { Segment } from '../player/types.ts';
import { EASE, LOW, Say } from './ui.tsx';

/** The chapters of the course, in the order the pixel runs into them, and the room each became. */
const PAGES = [
  { word: '比特', ch: '第 1 章', room: 'D01', c: 'var(--w-bits)' },
  { word: '门电路', ch: '第 1、2 章', room: 'L04', c: 'var(--w-logic)' },
  { word: '处理器', ch: '第 2 章', room: 'R07', c: 'var(--w-cpu)' },
  { word: '编译器', ch: '第 5 章', room: 'C01', c: 'var(--w-compiler)' },
  { word: '操作系统', ch: '第 3 章', room: 'O03', c: 'var(--w-os)' },
  { word: '算法', ch: '第 4、7、8 章', room: 'A02', c: 'var(--w-algo)' },
  { word: '智能计算', ch: '第 10 章', room: 'N05', c: 'var(--w-ai)' },
  { word: '计算理论', ch: '第 11 章', room: 'T01', c: 'var(--w-theory)' },
];
/** Torn and lying about: x, y, turn, size. */
const TORN = [
  [230, 210, -14, 1.05], [1500, 120, 9, 0.95], [820, 90, 5, 0.8], [1240, 420, -7, 1.12],
  [520, 470, 12, 0.9], [1610, 520, 17, 0.84], [90, 560, 6, 0.82], [960, 560, -18, 0.86],
];
/** Strung on the line: two rows, the second read back the other way, like the path in the maze. */
const strung = (i: number) => {
  const row = i < 4 ? 0 : 1;
  const col = row ? 7 - i : i;
  return [150 + col * 424, 110 + row * 372, 0, 1] as const;
};
const LINE = 'M -40 262 H 1846 V 634 H -40';

function Pages({ beat }: { beat: number }) {
  const on = beat >= 1;
  return (
    <motion.div className="pages" animate={{ opacity: beat >= 2 ? 0 : 1 }} transition={{ duration: 0.5 }}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden>
        <motion.path d={LINE} fill="none" stroke="var(--gold)" strokeWidth="6" initial={{ pathLength: 0 }} animate={{ pathLength: on ? 1 : 0 }} transition={{ duration: on ? 2.6 : 0.2, ease: 'linear', delay: on ? 0.5 : 0 }} />
      </svg>
      {PAGES.map((p, i) => {
        const [x, y, rotate, scale] = on ? strung(i) : TORN[i];
        const when = on ? 0.45 + i * 0.3 : 0.1 + i * 0.06;
        return (
          <motion.figure key={p.word} style={{ ['--c' as string]: p.c }} initial={{ x, y: y + 60, rotate: rotate * 1.6, scale, opacity: 0 }} animate={{ x, y, rotate, scale, opacity: 1 }} transition={{ duration: 0.85, ease: EASE, delay: when }}>
            <motion.div className="page-front" animate={{ rotateY: on ? 180 : 0 }} transition={{ duration: 0.7, ease: EASE, delay: when + 0.1 }}>
              <span>{p.ch}</span>
              <b>{p.word}</b>
              <i /><i /><i /><i />
            </motion.div>
            <motion.div className="page-back" initial={{ rotateY: -180 }} animate={{ rotateY: on ? 0 : -180 }} transition={{ duration: 0.7, ease: EASE, delay: when + 0.1 }}>
              <img src={`/room/${p.room}.jpg`} alt="" />
              <b>{p.word}</b>
            </motion.div>
          </motion.figure>
        );
      })}
    </motion.div>
  );
}

/** A floor of cells that answers: a press sends a ring out, the pointer leaves a warm track. */
const CELL = 60;
function Answering() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext('2d')!;
    const cols = W / CELL;
    const rows = 14;
    const heat = new Float32Array(cols * rows);
    const rings: { x: number; y: number; t: number }[] = [];
    let raf = 0;
    let begin = 0;
    let own = 0;
    const spot = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * cols, y: (((e.clientY - r.top) / r.height) * el.height) / CELL };
    };
    const move = (e: PointerEvent) => {
      const p = spot(e);
      const i = Math.floor(p.x) + Math.floor(p.y) * cols;
      if (p.y >= 0 && p.y < rows && p.x >= 0 && p.x < cols) heat[i] = 1;
    };
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      begin ||= now;
      const t = (now - begin) / 1000;
      // it shows by itself what a press does, until somebody presses
      if (t > 0.5 + own * 1.5 && own < 30) {
        rings.push({ x: 4 + ((own * 11.3) % (cols - 8)), y: 3 + ((own * 5.7) % (rows - 6)), t });
        own++;
      }
      while (rings.length && t - rings[0].t > 3) rings.shift();
      g.clearRect(0, 0, el.width, el.height);
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const i = x + y * cols;
          heat[i] *= 0.965;
          let v = heat[i];
          for (const r of rings) {
            const age = t - r.t;
            const off = Math.abs(Math.hypot(x + 0.5 - r.x, y + 0.5 - r.y) - age * 9);
            if (off < 1.4) v = Math.max(v, (1 - off / 1.4) * Math.max(0, 1 - age / 2.6));
          }
          const s = 6 + v * 44;
          g.fillStyle = v > 0.03 ? `rgba(245,196,81,${0.16 + v * 0.84})` : 'rgba(145,159,184,.2)';
          g.fillRect(x * CELL + (CELL - s) / 2, y * CELL + (CELL - s) / 2, s, s);
        }
    };
    raf = requestAnimationFrame(draw);
    window.addEventListener('pointermove', move);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
    };
  }, []);
  return <canvas ref={canvas} className="answering" width={W} height={14 * CELL} aria-hidden />;
}

const WORDS = [
  ['每一章都懂，可我拼不出一台计算机', '比特、门电路、指令、编译、调度，合上书就散成了一堆'],
  ['我挑了一格像素，让它把整门课串起来', '它经过的每一章，都变成一间能走进去的房间'],
  ['为什么做成游戏', '游戏有很强的交互感和正向激励：我动一下，它马上回应；做对了，就往前走一步'],
];

function Why({ beat }: { beat: number }) {
  return (
    <>
      <Pages beat={beat} />
      {beat === 2 && <Answering />}
      <Say beat={beat} title={WORDS[beat][0]} note={WORDS[beat][1]} />
    </>
  );
}

export const why: Segment = {
  id: 'why',
  title: '为什么做',
  seconds: 60,
  beats: 3,
  game: 'hidden',
  pixel: () => LOW,
  // the railway is brought up unseen, ready for the next segment
  driver: { restore: (_b, p, s) => p.go('#/atlas', s, 0) },
  View: Why,
};
