import { motion } from 'motion/react';
import type { Segment } from '../player/types.ts';
import { Appear, EASE, Heading, Kicker } from './ui.tsx';

/*
 * The maze game from source to screen. Five stations in a loop, ending in the live game itself,
 * which shrank into the last slot on the way here from the C01 demo (GameFrame shape 'node').
 * Numbers: lines of src/worlds/<world>/engine/*.ts without tests; the maze source and its
 * compiled size from src/worlds/compiler/engine/maze.ts (measured 2026-12-15).
 */
const W = 470;
const H = 200;
const COLS = [120, 725, 1330];
const ROWS = [296, 596];

const STATIONS = [
  { at: [COLS[0], ROWS[0]], label: '源码', name: 'Mini-C 程序', what: '第 8 次作业的迷宫', num: '57 行' },
  { at: [COLS[1], ROWS[0]], label: '编译', name: '编译器', what: '词法分析 → 语法树 → 汇编', num: '3,163 行' },
  { at: [COLS[2], ROWS[0]], label: '机器码', name: 'CS-RISC-16', what: '32 位指令，16 位数据', num: '689 条指令' },
  { at: [COLS[2], ROWS[1]], label: '执行', name: 'CPU 模拟器', what: '按时钟一拍一拍执行', num: '3,765 行' },
  { at: [COLS[1], ROWS[1]], label: '存储', name: '显存', what: '从 0xF00 起，一格一个地址', num: '0xF92' },
] as const;

// The wire through all stations, ending at the live game's slot (GameFrame 'node': x 120, y 590, 470 × 290).
const mid = (i: number) => STATIONS[i].at[1] + H / 2;
const WIRE = [
  `M ${COLS[0] + W} ${mid(0)}`,
  `H ${COLS[1]}`,
  `M ${COLS[1] + W} ${mid(1)}`,
  `H ${COLS[2]}`,
  `M ${COLS[2] + W / 2} ${ROWS[0] + H}`,
  `V ${ROWS[1]}`,
  `M ${COLS[2]} ${mid(3)}`,
  `H ${COLS[1] + W}`,
  `M ${COLS[1]} ${mid(4)}`,
  `H ${COLS[0] + W}`,
].join(' ');
// One continuous route for the travelling light (centre to centre).
const ROUTE = `M ${COLS[0] + W / 2} ${mid(0)} H ${COLS[2] + W / 2} V ${mid(3)} H ${COLS[0] + W / 2}`;

function Architecture({ beat }: { beat: number }) {
  return (
    <div className="arch">
      <Kicker>06　实现</Kicker>
      <Heading text="迷宫小游戏，从源码到屏幕" size={72} />
      <svg className="arch__wire" viewBox="0 0 1920 1080" aria-hidden>
        <motion.path
          d={WIRE}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 2.4, ease: 'linear', delay: 0.6 }}
        />
      </svg>
      {STATIONS.map((s, i) => (
        <motion.div
          key={s.name}
          className="station"
          style={{ left: s.at[0], top: s.at[1], width: W, height: H }}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: EASE, delay: 0.5 + i * 0.45 }}
        >
          <span className="station__label">
            {String(i + 1).padStart(2, '0')}　{s.label}
          </span>
          <b>{s.name}</b>
          <span className="station__what">{s.what}</span>
          <span className="station__num mono">{s.num}</span>
        </motion.div>
      ))}
      <motion.div
        className="station station--live"
        style={{ left: COLS[0], top: ROWS[1] - 50 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: 0.5 + 5 * 0.45 }}
      >
        <span className="station__label">06　画面（正在运行）</span>
      </motion.div>
      {/* Beat 1: a light runs the loop again and again; the CPU station explains what happens on every key press. */}
      {beat >= 1 && (
        <motion.i
          className="arch__pulse"
          style={{ offsetPath: `path('${ROUTE}')` }}
          initial={{ offsetDistance: '0%', opacity: 0 }}
          animate={{ offsetDistance: ['0%', '100%'], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 3.2, ease: 'easeInOut', repeat: Infinity, repeatDelay: 0.6, times: [0, 0.05, 0.92, 1] }}
        />
      )}
      <Appear show={beat >= 1} delay={0.3} from="left" className="arch__key" style={{ left: COLS[1], top: ROWS[1] + H + 24, width: COLS[2] + W - COLS[1] }}>
        每按一次方向键，能不能走、往哪走，都由这颗 CPU 跑程序算出来
      </Appear>
      <Appear show={beat >= 2} from="up" className="arch__foot">
        <p>
          <b>没有服务器</b>编译、运行、判题全在浏览器里完成
        </p>
        <p>
          <b className="mono">7.1 万行</b>TypeScript，465 个文件
        </p>
        <p>
          <b className="mono">1.8 万行</b>八个世界的引擎，不依赖界面，可以单独测试
        </p>
      </Appear>
    </div>
  );
}

export const architecture: Segment = {
  id: 'arch',
  title: '实现',
  seconds: 45,
  beats: 3,
  game: 'node',
  driver: { restore: (_b, p, s) => p.go('#/', s) },
  View: Architecture,
};
