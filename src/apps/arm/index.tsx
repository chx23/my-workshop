import type { AppAct, AppModule } from '../../platform/apps.ts';
import type { TimedAction } from '../../platform/contracts.ts';
import { ArmPanel, SCRIBBLES } from './ui/ArmPanel.tsx';
import { EXAM } from './engine/exam.ts';
import { enter, reduce, restore, serialize, verdict, type ArmAction, type ArmState } from './model.ts';
import { ArmScene } from './scenes/ArmScene.tsx';
import { EXAM_SECONDS, SECONDS, view } from './scenes/layout.ts';
import { trace } from './trace.ts';

const ACTS: readonly AppAct[] = [
  {
    id: 'play',
    title: '看它拼',
    goal: '在八块棋块上写下 1 到 8，打乱，再按启动。它会自己看、自己想、自己推回去。',
    hints: ['不想写的字可以用示例字。写得越像平常的字，它越容易认对。', '它说「看到两个 3」，就是把某个字认成了 3。点那块棋块重写一遍。', '棋块也能自己推：点空格旁边的一块。'],
    takeaway: '它先把字变成数，再把数变成动作。看错一个字，后面想得再好也没用。',
    behind: [
      { lessonId: 'D04', idea: '一张图怎样变成一格一格的数' },
      { lessonId: 'N01', idea: '一个神经元怎样做乘加' },
      { lessonId: 'I02', idea: '数距离为什么能少走冤枉路' },
    ],
    ends: 'watch',
  },
  {
    id: 'inspect',
    title: '拆开看',
    goal: '三处都要亲手试：把字转歪，比两种找法，再涂坏一个字并把它救回来。卷积网络和「每个数字只出现一次」是拓展。',
    hints: ['先猜再揭晓，猜错不扣分。', '数距离把每块棋离家还差几步加起来（也叫曼哈顿距离），再加上已经走了的步数，先翻看和最小的局面。课件第 10 章 p70 只比还差多少，找到的路不一定最短；把走过的步数也算上，找到的就是最短的。', '涂坏字的时候，沿着笔画旁边添一两笔，最容易看成别的数字。', '打开「每个数字只出现一次」，它会把八块棋块放在一起判断。'],
    takeaway: '模板只会比对，字转得越歪，错得越多。网络练过左右 14° 以内的歪字，稳得多，转得太歪也会错。规则不看图，却能指出图里哪个字不合理。',
    behind: [
      { lessonId: 'N03', idea: '多加一层，能分开原来分不开的东西' },
      { lessonId: 'I01', idea: '盲搜怎样一圈一圈往外找' },
      { lessonId: 'I02', idea: '估计怎样让搜索有方向' },
    ],
    ends: 'watch',
  },
  {
    id: 'build',
    title: '自己装',
    goal: '给控制器选眼、规则和脑，让它拼完 12 盘陌生人的字：一盘都不许做错，最多一盘请人看，平均不超过 50 万次运算。没把握就停手是拓展。',
    hints: ['认得最准的不一定最合适：先看看它花了多少运算。', '小网络会认错个别字。什么办法不用再看一遍图，也能发现它错了？', '还有一盘连规则也拿不准。让它学会在没把握的时候停手，但别什么都不敢做。', '数错位是数有几块棋不在家（也叫错位块数），数距离是把每块还差几步加起来（也叫曼哈顿距离）。课件 p87 数错位时把空格也算一块，得 6；这里不算空格，估计才不会多，找到的路才一定最短。'],
    takeaway: '一只便宜的眼，加一条对的规则，加一点自知之明，顶得上一只昂贵的眼，运算只要八分之一左右。',
    behind: [
      { lessonId: 'N04', idea: '权重是怎样学出来的' },
      { lessonId: 'I02', idea: '启发函数的选择' },
      { lessonId: 'A05', idea: '同一件事，运算次数可以差很多倍' },
    ],
    ends: 'submit',
  },
];

function autoSolve(s: ArmState, act: string): readonly TimedAction<ArmAction>[] {
  const out: TimedAction<ArmAction>[] = [];
  let now = s;
  const say = (action: ArmAction, delayMs: number, caption?: string) => {
    out.push({ action, delayMs, caption });
    now = reduce(now, action);
  };
  if (act === 'play') {
    say({ type: 'sampleAll' }, 900, '用示例字把八块棋块写满');
    say({ type: 'shuffle' }, 1500, '打乱');
    say({ type: 'bet', on: { steps: 12 } }, 1400, '先猜：要推 12 步');
    say({ type: 'start' }, 1500, '拍照：每个字变成 28 × 28 个亮度');
    const words = { scan: '', read: '认字：每一层都是一次次乘加', think: '找路：先翻看「已走步数 + 还差距离」最小的局面', move: '照着找到的路推', end: '拼好了' };
    while (now.run && now.run.stage !== 'end') {
      const wait = SECONDS[now.run.stage] * 1000;
      const next = reduce(now, { type: 'tick' }).run!.stage;
      say({ type: 'tick' }, wait, now.run.stage === next ? undefined : words[next]);
    }
  } else if (act === 'inspect') {
    say({ type: 'guess', what: 'tilt', value: 70 }, 1400, '先猜：转 30° 后，模板还能认对七成');
    say({ type: 'reveal' }, 1600, '揭晓：只剩不到一半，两个网络好得多');
    for (const value of [15, 0, 25, 45]) say({ type: 'angle', value }, 1300, value === 15 ? '转动棋块，看三个读数器各说什么' : undefined);
    say({ type: 'probe', probe: 'search' }, 1800, '再比两种找法');
    say({ type: 'guess', what: 'blind', value: 10_000 }, 1600, '猜盲搜翻一万个局面');
    say({ type: 'guess', what: 'guided', value: 300 }, 1000, '猜数距离翻三百个');
    say({ type: 'reveal' }, 1200, '亮起来的每一点，都是翻看过的一个局面');
    say({ type: 'probe', probe: 'smudge' }, 6500, '最后，涂坏一个字');
    for (const points of SCRIBBLES) if (!reduceBroken(now)) say({ type: 'scribble', points }, 1300, '在 5 上添几笔，直到小网络认错');
    say({ type: 'bet', on: { saved: true } }, 1900, '先猜：打开规则，它能改回来');
    say({ type: 'rule', on: true }, 1500, '打开规则：别的数字都有主了，它只能是 5');
  } else {
    say({ type: 'eye', eye: 'small' }, 1000, '眼：小网络，运算少，准确率够用');
    say({ type: 'partRule', on: true }, 1300, '规则：每个数字只出现一次');
    say({ type: 'brain', brain: 'distance' }, 1300, '脑：数距离，翻得最少');
    say({ type: 'stop', value: 0.8 }, 1300, '把握不到 80% 就停手');
    say({ type: 'bet', on: { done: 12 } }, 1300, '先猜：12 盘都能拼好');
    say({ type: 'exam' }, 1300, '试跑 12 盘');
    for (let i = 0; i < EXAM.length; i += 1) say({ type: 'tick' }, EXAM_SECONDS * 1000);
  }
  return out;
}
const reduceBroken = (s: ArmState) => reduce({ ...s, shown: { ...s.shown, smudge: false } }, { type: 'rule', on: true }).shown.smudge;

const arm: AppModule<ArmState, ArmAction> = {
  acts: ACTS,
  view,
  createInitialState: restore,
  reduce,
  enter,
  verdict,
  autoSolve,
  serializeDraft: serialize,
  trace,
  Scene: ArmScene,
  Panel: ArmPanel,
};
export default arm;
