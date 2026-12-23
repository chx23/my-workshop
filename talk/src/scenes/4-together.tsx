import { motion } from 'motion/react';
import { create } from 'zustand';
import { ARM, armEnd, armReady, armRun, armScore, armShuffle, armStage } from '../pilot/game.ts';
import { useGame, useStory } from '../player/story.ts';
import type { Pilot } from '../pilot/pilot.ts';
import type { Segment } from '../player/types.ts';
import { EASE, LOW, Say } from './ui.tsx';

/** No board of this puzzle needs more pushes than this. */
const MOST = 31;
/**
 * `score`: what came of this board and this bet, [pushed, guessed]; `dealt`: that board is still on the table.
 * Looking back never deals another one under the same bet. If the board is gone before the arm was done,
 * the bet goes with it: `guessed` is then null and only the pushes are shown.
 */
const useGuess = create<{ digits: string; dealt: boolean; score: readonly [number, number | null] | null }>(() => ({ digits: '', dealt: false, score: null }));
const guess = () => Math.max(1, Math.min(MOST, Number(useGuess.getState().digits) || 15));

const DOING: Record<string, [string, string]> = {
  idle: ['它准备好了', ''],
  scan: ['先看一眼棋盘', '摄像头把八块棋块拍下来'],
  read: ['认出每个数字', '一个小神经网络在认字'],
  think: ['想好怎么推最少', '还没动手，它已经把路走完了一遍'],
  move: ['动手推', '照着想好的走法，一块一块推'],
};

function Together({ beat }: { beat: number }) {
  const digits = useGuess((s) => s.digits);
  const { ready } = useStory();
  const stage = useGame(armStage, 'idle');
  const score = useGuess((s) => s.score);
  const done = beat === 2 && ready && score;

  if (beat === 0) return <Say beat={beat} title="一只会看、会想的机械臂" note="八块数字打乱以后，它要自己认、自己想、自己推回原样" />;
  if (beat === 1)
    return (
      <>
        <Say beat={beat} title="举手猜：它最少要推几步？" note={`最多不会超过 ${MOST} 步`} />
        <motion.div className="guess" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.5 }}>
          <b className="mono" data-testid="guess">{digits || '?'}</b>
          <span>步</span>
        </motion.div>
      </>
    );
  if (beat === 2 && !done) {
    const [title, note] = DOING[stage] ?? DOING.idle;
    return (
      <>
        <Say beat={'run' + title} title={title} note={note} wait={0} />
        <div className="guess guess--small">
          <span>大家猜</span>
          <b className="mono">{guess()}</b>
          <span>步</span>
        </div>
      </>
    );
  }
  if (done) {
    const [pushed, guessed] = done;
    const off = guessed === null ? 0 : Math.abs(pushed - guessed);
    const verdict = guessed === null ? '拼好了' : off === 0 ? '一步不差' : off <= 2 ? '就差一点点' : pushed > guessed ? '比大家想的要多' : '比大家想的要少';
    return (
      <>
        <Say beat="done" title={verdict} note="它给出的是最少的走法，再少一步都拼不回去" />
        <motion.div className="guess guess--two" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, ease: EASE }} data-testid="score">
          <span>它推了</span><b className="mono">{pushed}</b>
          {guessed !== null && <><span>大家猜</span><b className="mono">{guessed}</b></>}
        </motion.div>
      </>
    );
  }
  return <Say beat={beat} title="它用的三样本事，都在前面的关卡里" note="把字变成点阵，用神经元认字，再用搜索找最短的路" />;
}

async function deal(p: Pilot, s: AbortSignal) {
  useGuess.setState({ digits: '', dealt: false, score: null });
  await armShuffle(p, s);
  useGuess.setState({ dealt: true });
}
async function play(p: Pilot, s: AbortSignal) {
  // it may already be at work: it goes on by itself while the talk is a page further
  if (armStage(p) === 'idle') await armRun(p, s, guess());
  else await armEnd(p, s);
  const [pushed, guessed] = await p.waitFor(() => (armScore(p).length === 2 ? armScore(p) : null), s, '机械臂的成绩');
  useGuess.setState({ score: [pushed, guessed] });
}

export const together: Segment = {
  id: 'together',
  title: '一起猜一局',
  seconds: 105,
  beats: 4,
  game: 'raised',
  pixel: () => LOW,
  onKey(beat, key) {
    if (beat !== 1) return false;
    const { digits } = useGuess.getState();
    if (/^\d$/.test(key)) {
      const next = digits.length >= 2 ? key : digits + key;
      useGuess.setState({ digits: Number(next) > MOST ? key : next === '0' ? '' : next });
      return true;
    }
    if (key === 'Backspace' && digits) {
      useGuess.setState({ digits: digits.slice(0, -1) });
      return true;
    }
    return false;
  },
  driver: {
    async restore(b, p, s) {
      if (b === 1) return deal(p, s);
      const { score, dealt } = useGuess.getState();
      const here = dealt && p.hash === ARM;
      if (b === 2 && !score) {
        if (here) return play(p, s);
        await armShuffle(p, s);
        await armRun(p, s, guess());
        return useGuess.setState({ score: [armScore(p)[0], null] });
      }
      if (here && armStage(p) !== 'idle') return;
      useGuess.setState({ dealt: false });
      return armReady(p, s);
    },
    async run(b, p, s) {
      if (b === 1) await deal(p, s);
      if (b === 2) await play(p, s);
    },
  },
  View: Together,
};
