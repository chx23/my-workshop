import type { AppAct, AppModule } from '../../platform/apps.ts';
import type { TimedAction } from '../../platform/contracts.ts';
import { rodName } from './engine/board.ts';
import { CHECKED, NARROW, NARROW_DEPTH, PUZZLES } from './engine/exam.ts';
import { BUDGET, KEEP, METHODS } from './engine/methods.ts';
import { winningMoves } from './engine/prove.ts';
import { think } from './engine/search.ts';
import { answerTo } from './mind.ts';
import { choices, enter, reduce, restore, serialize, thoughtOf, thousands, verdict, type TreeAction, type TreeState } from './model.ts';
import { growSeconds, LINE_SECONDS, view } from './scenes/layout.ts';
import { TreeScene } from './scenes/TreeScene.tsx';
import { trace } from './trace.ts';
import { TreePanel } from './ui/TreePanel.tsx';

const ACTS: readonly AppAct[] = [
  {
    id: 'play',
    title: '下一盘',
    goal: '和机器下一盘立体四子棋，四颗连成直线就赢，斜着往上也算。它走完后，点穹顶上的星点，看它想过的局面。（棋是拓展）',
    hints: [
      '把左边木碗里的棋子拖到铜柱上，或者直接点铜柱。一方放一颗算一步。',
      '蓝色的星对机器有利，橙色的对你有利，和棋子的颜色无关。最亮的那条线，是它认为双方都走得最好时的下法。',
      '时间不多就点「接着下半盘」，那盘棋你有必胜的走法。也可以让它少看几步。',
      '课件第 10 章 p91 的表里有 Qubic，也是 4×4×4 的立体四子棋。这里的棋子要从底下往上堆，规则是拓展。',
    ],
    takeaway: '它把可能的走法试下去，给最底下的局面打分，再把分数带回来。看得越深，漏掉的越少。怎样打分、怎样少看，下一幕拆开看。1997 年的深蓝能预估后面 12 步棋，以 3.5 比 2.5 赢了卡斯帕罗夫。',
    behind: [
      { lessonId: 'I01', idea: '一层一层把可能的局面找出来' },
      { lessonId: 'A04', idea: '同一个函数一层一层调用自己' },
      { lessonId: 'DS04', idea: '一棵树怎样存、怎样走遍' },
    ],
    ends: 'watch',
  },
  {
    id: 'inspect',
    title: '剪一剪',
    goal: '三处都要亲手试：剪掉没用的枝，比四种搜法，再把策略网络剪到出错，然后修好它。先猜再揭晓。（两种剪法都是拓展）',
    hints: [
      '剪枝的道理：它已经有一步能保证 0.5 分。再看另一步，只要你有一种应法能把它压到 0.5 以下，这一步就不用看完了。',
      `价值网络看一眼局面，给一个分数。策略网络给走法排先后，这里每步只看前 ${KEEP} 种。想一想：少看几种走法，能多看几步？`,
      '最后一处先留 3 种走法让它走，等它走错，你来连成四颗。再把数目调大。',
    ],
    takeaway: '剪掉没用的枝，答案不变。价值网络让它不用下到底，策略网络让它少看几种走法，太窄会漏掉杀招。AlphaGo 也有这两张网络，搜法不同：蒙特卡洛树搜索。',
    behind: [
      { lessonId: 'I02', idea: '估计怎样让搜索少走冤枉路' },
      { lessonId: 'N03', idea: '网络怎样从输入算出一个判断' },
      { lessonId: 'I03', idea: '搜不完的时候，靠抽样估计好坏' },
    ],
    ends: 'watch',
  },
  {
    id: 'build',
    title: '自己配',
    goal: `给机器配一套搜法，走对八道残局。每题最多看 ${thousands(BUDGET)} 个局面。（剪法是拓展）`,
    hints: ['先「试走八题」，再点题号，看它错在哪里。', '看得深要花局面数，剪枝能省下来。', '看不到底的时候，它需要一个会打分的帮手。训练过的网络，是看机器自己和自己下的棋学出来的；没训练过的只会乱打分。'],
    takeaway: '棋力来自两件事：看得深，看得准。剪枝和策略网络省下局面数，让它看得更深；价值网络让它看得更准。',
    behind: [
      { lessonId: 'I02', idea: '好的估计能省下多少搜索' },
      { lessonId: 'A05', idea: '每层少几种走法，总数能差很多倍' },
      { lessonId: 'N04', idea: '训练过和没训练过差在哪里' },
    ],
    ends: 'submit',
  },
];

/** What a careful player would do: win if it can be forced, otherwise think as hard as the machine. */
function advice(s: TreeState): number {
  for (const within of [1, 3, 5, 7]) {
    const [rod] = winningMoves(s.moves, within);
    if (rod !== undefined) return rod;
  }
  return think(s.moves, METHODS.value, { depth: 4, budget: BUDGET }).rod;
}

/** What pruning leaves of one of the exhibited positions. */
const left = (at: number) => {
  const { full, cut } = answerTo({ kind: 'same', at }).answer;
  return `${((100 * cut.last) / full.last).toFixed(1)}%`;
};

function autoSolve(s: TreeState, act: string): readonly TimedAction<TreeAction>[] {
  const out: TimedAction<TreeAction>[] = [];
  const say = (action: TreeAction, delayMs: number, caption?: string) => out.push({ action, delayMs, caption });
  if (act === 'play') {
    // small searches: the whole game can be known before it is shown
    let now = s, turn = 0;
    const play = (action: TreeAction, delayMs: number, caption?: string) => {
      say(action, delayMs, caption);
      now = reduce(now, action);
    };
    play({ type: 'start', how: 'half' }, 900, '接着下半盘棋，轮到你走。你是浅色的棋子');
    play({ type: 'look', value: 2 }, 1300, '机器这盘只往前看 2 步');
    while (now.stage === 'yours' && turn < 8) {
      const rod = advice(now);
      play({ type: 'drop', rod }, turn ? 1500 : 1700, turn ? `你放到 ${rodName(rod)}` : `你放到 ${rodName(rod)}，机器开始想`);
      if (!now.job) break;
      play({ type: 'settle' }, 700, turn ? undefined : '它把走法一种一种试下去。掉下来的枝，是已经看出没用、不再看的');
      const t = thoughtOf(now)!;
      play({ type: 'land' }, (growSeconds(t.last) + LINE_SECONDS) * 1000 + 200, turn ? undefined : `最亮的线是它选的路，落子在 ${rodName(t.rod)}`);
      if (turn === 0) {
        const ids = choices(t.tree!);
        play({ type: 'pick', id: ids[Math.min(1, ids.length - 1)] }, 1700, '点一个星点，木架上用半透明的棋子摆出那个假想的局面');
        play({ type: 'pick', id: null }, 2600, '收起假想的棋子，接着下');
      }
      turn += 1;
    }
  } else if (act === 'inspect') {
    say({ type: 'guessLeft', value: 30 }, 1200, '先猜：剪枝以后，还要看原来的三成');
    say({ type: 'reveal' }, 1500, '揭晓：先让穷举把每一个局面都看一遍');
    say({ type: 'settle' }, 1200, '再把 α-β 剪枝没看过的枝剪掉，它们一片一片掉下来');
    say({ type: 'sameAt', value: 1 }, 8200, '换一个局面再剪一次');
    say({ type: 'settle' }, 1000, `只看了原来的 ${left(1)}，选的还是同一步，分数也一样`);
    say({ type: 'probe', probe: 'force' }, 8200, '再看：同样的局面数，四种搜法各能看多深');
    say({ type: 'guessDeepest', id: 'policy' }, 1500, '猜策略网络看得最深');
    say({ type: 'reveal' }, 1300, `每种都只许看 ${thousands(BUDGET)} 个局面`);
    say({ type: 'settle' }, 3000, '树越高，看得越深');
    say({ type: 'best', id: 'full' }, 5200, '穷举最浅，走法太多，几步就把局面数用完了');
    say({ type: 'best', id: 'value' }, 3200, '价值网络不下到底，看着局面就能打分');
    say({ type: 'probe', probe: 'narrow' }, 3600, '最后，把每一步留下的走法剪得太少');
    say({ type: 'keep', value: 2 }, 1500, '每步只留 2 种走法');
    say({ type: 'duel' }, 1200, '让机器走一步');
    say({ type: 'settle' }, 1500, `它往前看了 ${NARROW_DEPTH} 步，却没看见你下一步就能赢`);
    say({ type: 'land' }, 4200);
    say({ type: 'strike', rod: NARROW.block }, 1800, `你放到 ${rodName(NARROW.block)}，四颗连成一线`);
    say({ type: 'keep', value: 12 }, 2600, '多留几种走法，同样的局面再来一次');
    say({ type: 'duel' }, 1200);
    say({ type: 'settle' }, 1500, '这一次它看见了');
    say({ type: 'land' }, 5000, `它走 ${rodName(NARROW.block)}，挡住了`);
  } else {
    say({ type: 'set', patch: { cut: true } }, 1000, '先拉上 α-β 剪枝的闸，不影响结果，只省局面数');
    say({ type: 'set', patch: { judge: 'net' } }, 1400, '接上训练过的价值网络，看不到底也能打分');
    say({ type: 'set', patch: { depth: DEMO.depth, width: DEMO.width } }, 1400, `往前看 ${DEMO.depth} 步`);
    say({ type: 'trial' }, 1300, '试走八道残局');
    say({ type: 'settle' }, 3500, `每道题的答案都由程序往后算过 ${CHECKED} 步`);
    PUZZLES.slice(1, 4).forEach((p, i) => say({ type: 'focus', index: i + 1 }, 1800, i ? undefined : `例如第 2 题，${p.kind === 'win' ? `要在 ${p.within} 步里赢` : '走错就会输'}`));
  }
  return out;
}
const DEMO = { depth: 5, width: 16 };

const tree: AppModule<TreeState, TreeAction> = {
  acts: ACTS,
  view,
  createInitialState: restore,
  reduce,
  enter,
  verdict,
  autoSolve,
  serializeDraft: serialize,
  trace,
  Scene: TreeScene,
  Panel: TreePanel,
};
export default tree;
