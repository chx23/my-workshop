import { carryDemo, dive, freshMaze, jumpLayer, stepPhases, stepsTaken } from '../pilot/game.ts';
import { useGame } from '../player/story.ts';
import type { Pilot } from '../pilot/pilot.ts';
import type { Segment } from '../player/types.ts';
import { Say } from './ui.tsx';

/* One pixel, traced from the maze down to an adder. Beat b ≥ 2 sits on layer b − 1. */
const WORDS = [
  ['回到开头那一格像素', '这台游戏机真的在运行。我往上走一步'],
  ['这一格亮了。\n凭什么？', '一层一层往下追'],
  ['颜色，是一个编号', '拿编号去查表，得到红、绿、蓝各要多亮'],
  ['编号，住在内存里', '屏幕上每一格，在内存里都有自己的门牌号'],
  ['有一条指令，\n把它写了进去', '取出来、看明白、照着做，写入发生在最后这一拍'],
  ['这条指令，\n来自一行代码', '是我们第 8 次作业的迷宫程序，先被翻译成机器能懂的话'],
  ['门牌号，\n是门电路加出来的', '到底了：只剩开和关，进位一位一位往上传'],
];
/** The last line of what the game's own panel works out: a colour, an address, an instruction. */
const seen = (p: Pilot) => {
  const at = p.q('.readout .formula') ?? p.q('.readout .trace-number');
  return (at?.innerText ?? '').trim().split('\n').at(-1)!.replace(/\s+/g, ' ');
};
/** The way down, one step a layer: the pixel itself goes down it. */
const STEP = { x: 112, top: 236, gap: 101 };

function Trace({ beat }: { beat: number }) {
  const formula = useGame(seen, '');
  return (
    <>
      <div className="aside" aria-hidden />
      <Say beat={beat} at="side" title={WORDS[beat][0]} note={WORDS[beat][1]} />
      {beat >= 2 && formula && (
        <p className="live mono" data-testid="live">
          {formula}
        </p>
      )}
      <ol className="depth" aria-hidden>
        {WORDS.map((_, i) => (
          <li key={i} data-on={i < beat} style={{ left: STEP.x, top: STEP.top + i * STEP.gap }} />
        ))}
      </ol>
    </>
  );
}

async function settle(b: number, p: Pilot, s: AbortSignal, animate: boolean) {
  if (b === 4) await stepPhases(p, s, animate);
  if (b === 6) await carryDemo(p, s, animate);
}

export const trace: Segment = {
  id: 'trace',
  title: '追到底',
  seconds: 90,
  beats: WORDS.length,
  game: 'full',
  pixel: (b) => ({ x: STEP.x, y: STEP.top + b * STEP.gap, size: 34 }),
  driver: {
    async restore(b, p, s) {
      if (b <= 1) return freshMaze(p, s, b === 1);
      await jumpLayer(p, s, b - 1);
      await settle(b, p, s, false);
    },
    async run(b, p, s) {
      if (b === 1) {
        await p.key('ArrowUp', s, '↑');
        await p.waitFor(() => stepsTaken(p) === 1, s, '向上走一步');
        return;
      }
      await dive(p, s, b - 1);
      await settle(b, p, s, true);
    },
  },
  View: Trace,
};
