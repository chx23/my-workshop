import { carryDemo, dive, escapeToMaze, freshMaze, jumpLayer, stepPhases, stepsTaken } from '../pilot/game.ts';
import type { Pilot } from '../pilot/pilot.ts';
import type { Segment } from '../player/types.ts';
import { Caption, type CaptionText } from './ui.tsx';

/* One pixel, traced from the maze down to the adder's carry. Beat b ≥ 2 sits on layer b − 1. */
const CAPTIONS: CaptionText[] = [
  { kicker: '现场演示 · 01 游戏机', title: '一台真的在运行的游戏机', note: '画面、指令和电路都在浏览器里实时计算，不是录像' },
  { kicker: '01 游戏机', title: '推一下摇杆，迷宫里亮起一颗像素', note: '走过的格子，是一条存储指令写进显存的结果' },
  { kicker: '02 像素', tag: 'Ch1 数据表示', title: '颜色只是一个 4 位编号', note: '查调色板，才变成红、绿、蓝三种光的强度' },
  { kicker: '03 显存', tag: 'Ch2 · Ch7 内存寻址', title: '这颗像素住在地址 0xF92', note: '0xF00 + 9 × 16 + 2：右移一格加 1，下移一行加 16' },
  { kicker: '04 处理器', tag: 'Ch2 机器语言与体系结构', title: '一条存储指令：取指、译码、执行', note: '看 PC 怎样前进，颜色在哪一拍真正写进显存' },
  { kicker: '05 源码', tag: 'Ch5 程序设计语言', title: '是哪一行 Mini-C 写下了这颗像素', note: '编译器先算好地址，再生成这条存储指令' },
  { kicker: '06 门电路', tag: 'Ch1–2 布尔逻辑与加法器', title: '四组 4 位加法器，重算这次地址加法', note: '再试 15 + 1：进位一级一级传向高位' },
  { kicker: '返回', title: '按 Esc，一层层回到游戏', note: '每一层都连着一个正式挑战，可以从这里直接进入' },
];

async function settleLayer(b: number, p: Pilot, s: AbortSignal, animate: boolean) {
  if (b === 4) await stepPhases(p, s, animate);
  if (b === 6) await carryDemo(p, s, animate);
}

function PixelDemo({ beat }: { beat: number }) {
  return <Caption beat={beat} text={CAPTIONS[beat]} style={{ left: 600, top: 92, width: 1220 }} />;
}

export const pixelDemo: Segment = {
  id: 'pixel',
  title: '演示：追一颗像素',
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
  View: PixelDemo,
};
