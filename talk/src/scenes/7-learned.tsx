import { useEffect, useRef } from 'react';
import { hall } from '../pilot/game.ts';
import type { Segment } from '../player/types.ts';
import { Say, SIDE } from './ui.tsx';

/** 37 × 37 cells: the 1369 automatic checks that had just passed, and the 7 problems found afterwards. */
const N = 37;
const BAD = [212, 407, 655, 700, 918, 1101, 1290];
const PITCH = 24;

/** One sheet of cells drawn three ways, one per lesson. */
function Sheet({ beat }: { beat: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = canvas.current!.getContext('2d')!;
    let raf = 0;
    let begin = 0;
    const cell = (i: number, size: number, fill: string) => {
      const [x, y] = [(i % N) * PITCH + PITCH / 2, Math.floor(i / N) * PITCH + PITCH / 2];
      g.fillStyle = fill;
      g.fillRect(x - size / 2, y - size / 2, size, size);
    };
    const draw = (now: number) => {
      begin ||= now;
      const t = (now - begin) / 1000;
      raf = requestAnimationFrame(draw);
      g.clearRect(0, 0, N * PITCH, N * PITCH);
      for (let i = 0; i < N * N; i++) {
        const [x, y] = [i % N, Math.floor(i / N)];
        if (beat === 0) {
          // a sheet of plan, its lines being crossed out and written again; one line at a time
          const row = Math.floor(y / 3);
          const line = y % 3 === 1 && x > 3 && x < 33 - ((row * 7) % 11);
          const again = line && row === 4;
          const pen = (t * 26) % 60;
          cell(i, line ? 16 : 5, again ? (x < pen ? '#f5c451' : '#ff6b81') : line ? '#b9c5d5' : 'rgba(145,159,184,.28)');
        } else if (beat === 1) {
          // things move too fast to follow, then slow enough to see
          const slow = t % 6 > 2.4;
          const speed = slow ? 5 : 70;
          const head = (t * speed + y * 9.7) % (N + 12);
          const back = head - x;
          const v = back > 0 && back < 8 && y % 4 === 1 ? 1 - back / 8 : 0;
          cell(i, 5 + v * 15, v > 0 ? `rgba(87,227,240,${0.3 + v * 0.7})` : 'rgba(145,159,184,.28)');
        } else {
          const lit = t * 900 > i;
          const bad = BAD.indexOf(i);
          const found = bad >= 0 && t > 2.6 + bad * 0.28;
          const age = found ? t - 2.6 - bad * 0.28 : 0;
          cell(i, found ? 18 + 34 * Math.max(0, 1 - age * 2) + 6 : lit ? 16 : 5, found ? '#ff6b81' : lit ? `rgba(110,240,166,${t > 2.6 ? 0.34 : 0.8})` : 'rgba(145,159,184,.28)');
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [beat]);
  return <canvas ref={canvas} className="sheet" width={N * PITCH} height={N * PITCH} aria-hidden />;
}

const WORDS = [
  ['先看方案，\n再让它动手', '12 月 22 日那版计划我退回去了。改一页计划很快，等 25 关做完再改，就是全部重来'],
  ['不懂代码，\n也能说清哪里不对', '「看不到」「太快了」就是最有用的意见。前提是，每一关我都亲自玩过'],
  ['AI 说做完了，\n不算数', '1369 条自动检查刚刚全部通过。我让另一个 AI 来挑毛病，它找出 7 个不能上线的问题，其中 5 个会弄丢玩家的存档'],
];

function Learned({ beat }: { beat: number }) {
  return (
    <>
      <Sheet beat={beat} />
      <Say beat={beat} at="side" title={WORDS[beat][0]} note={WORDS[beat][1]} />
    </>
  );
}

export const learned: Segment = {
  id: 'learned',
  title: '我学到什么',
  seconds: 50,
  beats: 3,
  game: 'hidden',
  pixel: () => SIDE,
  driver: { restore: (_b, p, s) => hall(p, s) },
  View: Learned,
};
