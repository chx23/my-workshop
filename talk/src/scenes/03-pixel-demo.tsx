import { carryDemo, dive, escapeToMaze, freshMaze, jumpLayer, stepPhases, stepsTaken } from '../pilot/game.ts';
import type { Pilot } from '../pilot/pilot.ts';
import { motion } from 'motion/react';
import { useStory } from '../player/story.ts';
import { PIXEL_LANDING } from './02-question.tsx';
import type { Segment } from '../player/types.ts';
import { Caption, type CaptionText } from './ui.tsx';

/* One pixel, traced from the maze down to the adder's carry. Beat b ≥ 2 sits on layer b − 1. */
const CAPTIONS: CaptionText[] = [
  { kicker: '演示一　游戏机', title: '先从项目首页的迷宫开始', note: '画面、指令和电路都由浏览器实时算出来' },
  { kicker: '01 游戏机', title: '往上走一步，走过的格子亮起来', note: '格子变色，是程序往显存里写了一个数' },
  { kicker: '02 像素', tag: 'Ch1 数据表示', title: '颜色存成一个 4 位编号', note: '编号查调色板，得到红、绿、蓝三个分量' },
  { kicker: '03 显存', tag: 'Ch2、Ch7 内存寻址', title: '这一格对应显存地址 0xF92', note: '0xF00 + 9 × 16 + 2：每行 16 格，往右加 1，往下加 16' },
  { kicker: '04 处理器', tag: 'Ch2 机器语言', title: '写入它的是一条 STR 指令', note: '取指、译码、执行三拍，颜色在执行这一拍写进 0xF92' },
  { kicker: '05 源码', tag: 'Ch5 程序设计语言', title: '源码第 53 行调用 pixel', note: 'pixel(x, y, color)：编译器先算好地址，再生成上一层那条 STR' },
  { kicker: '06 门电路', tag: 'Ch1–2 布尔逻辑', title: '用加法器把地址再算一遍', note: '四个 4 位加法器串起来；换成 15 + 1，看进位一位一位往上传' },
  { kicker: '返回', title: '按 Esc 一层层退回迷宫', note: '每一层面板上都有对应挑战的入口' },
];

async function settleLayer(b: number, p: Pilot, s: AbortSignal, animate: boolean) {
  if (b === 4) await stepPhases(p, s, animate);
  if (b === 6) await carryDemo(p, s, animate);
}

// Wide: over the top of the game. Pushed in on the readout panel (left): a card on the right.
const TOP = { left: 600, top: 92, width: 1220 };
const SIDE = { left: 1110, top: 300, width: 750 };

/** Arriving from the question page: its falling pixel drops on into the console's screen. */
function Handover() {
  return (
    <motion.span
      className="handover-pixel"
      initial={{ x: PIXEL_LANDING.x - 12, y: PIXEL_LANDING.y - 12, scale: 1, opacity: 1 }}
      animate={{ x: [PIXEL_LANDING.x - 12, 1240, 1118], y: [PIXEL_LANDING.y - 12, 380, 560], scale: [1, 1.6, 0.6], opacity: [1, 1, 0] }}
      transition={{ duration: 1.5, ease: [0.45, 0, 0.3, 1], times: [0, 0.55, 1] }}
    />
  );
}

function PixelDemo({ beat }: { beat: number }) {
  const { zoomed, from } = useStory();
  return (
    <>
      {from === 'question' && beat === 0 && <Handover />}
      <Caption beat={beat} text={CAPTIONS[beat]} style={zoomed ? SIDE : TOP} />
    </>
  );
}

export const pixelDemo: Segment = {
  id: 'pixel',
  title: '演示：追一格像素',
  seconds: 120,
  beats: CAPTIONS.length,
  game: 'full',
  driver: {
    async restore(b, p, s) {
      if (b <= 1) return freshMaze(p, s, b === 1);
      if (b === 7) return freshMaze(p, s, true);
      await jumpLayer(p, s, b - 1);
      await settleLayer(b, p, s, false);
    },
    async run(b, p, s) {
      if (b === 1) {
        await p.sleep(400, s);
        await p.key('ArrowUp', s, '↑');
        await p.waitFor(() => stepsTaken(p) === 1, s, '向上走一步');
        return;
      }
      if (b === 7) return escapeToMaze(p, s);
      await dive(p, s, b - 1);
      await settleLayer(b, p, s, true);
    },
  },
  // Layers 02–06: the readout panel carries the numbers the speaker talks about (0xF92, 执行, L53, 15 + 1).
  focus: (b) => (b >= 2 && b <= 6 ? { sel: '.readout', pad: 14, max: 1.75 } : null),
  View: PixelDemo,
};
