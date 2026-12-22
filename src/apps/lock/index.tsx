import type { AppAct, AppModule } from '../../platform/apps.ts';
import type { TimedAction } from '../../platform/contracts.ts';
import { timeSearch } from './engine/search.ts';
import { ASKED, atDial, atRule, atScales, enter, INSIDE, OUTSIDE, rackWeights, reduce, restore, serialize, verdict, type LockAction, type LockState } from './model.ts';
import { SECONDS, view } from './scenes/layout.ts';
import { LockScene } from './scenes/LockScene.tsx';
import { trace } from './trace.ts';
import { LockPanel } from './ui/LockPanel.tsx';

const ACTS: readonly AppAct[] = [
  {
    id: 'play',
    title: '锁上，再打开',
    goal: '在门外用公开的砝码锁一条消息：是 1 的位，把砝码放上天平，总重就是密文。投进门以后，走进去转动私钥盘，把它打开。',
    hints: ['砝码下面的小牌是这四位消息。牌子是 1，就点一下它上面的砝码。', '四位称完，指针停的数就投进门。全部投完，门才会开。', '进门以后先转轮子，再从最重的砝码开始试：放得下就是 1，放不下就是 0。'],
    takeaway: '砝码人人能拿，所以人人能锁。转回来的办法只有门里的人知道，所以只有他能打开。这就是公开的钥匙和私有的钥匙。',
    behind: [
      { lessonId: 'T05', idea: '公钥和私钥各做什么' },
      { lessonId: 'D01', idea: '一个字节就是八个 0 和 1' },
      { lessonId: 'L04', idea: '总重是一次次加出来的' },
    ],
    ends: 'watch',
  },
  {
    id: 'inspect',
    title: '拆开看',
    goal: '三处都要亲手试：在门外偷听到总重，要猜多久；门里的人为什么不用猜；乘数和模数怎样搭配，会把锁弄坏。',
    hints: ['先让机器试 4 个砝码，再猜 20、40、100 个要多久。每多一个砝码，放法就多一倍。', '从最重的开始：放得下就留下，放不下就拿走。四次就有答案。', '模数拨到 35 看看。25 和 35 都能被 5 整除。看清锁坏在哪里，再拨到没有公因数的数。'],
    takeaway: '每多一个砝码，外人要试的放法多一倍；门里的人只多看一眼。乘数和模数不能有公因数，不然连主人自己也打不开。',
    behind: [
      { lessonId: 'T04', idea: '每多一座城，路线数涨得比翻倍还快' },
      { lessonId: 'I01', idea: '一种一种地试' },
      { lessonId: 'T05', idea: '互质和倒数' },
    ],
    ends: 'watch',
  },
  {
    id: 'build',
    title: '替花店配锁',
    goal: '选四个私有砝码、一个模数、一个乘数，配一把公开的锁。客人能锁订单，外人照搬你的办法解不开，店主一封也不看错。',
    hints: ['私有砝码每一个都要比前面全部加起来还重（拓展）。旁边那一摞就是前面的总和。', '模数要大于四个砝码的总和，乘数和它不能有公因数。', '先用 1、2、4、8，模数 17，乘数 5 配通一把，再换成自己的。'],
    takeaway: '配钥匙的人掌握秘密，用钥匙的人不需要。四个砝码只有 16 种放法，一试就开。砝码多了，能挡住一种一种地试；可是这类锁后来还是被别的办法攻破了（拓展）。',
    behind: [
      { lessonId: 'T05', idea: '今天真正在用的 RSA' },
      { lessonId: 'T04', idea: '慢，也有用处' },
      { lessonId: 'D01', idea: '旅程开始的那个字节' },
    ],
    ends: 'submit',
  },
];

function autoSolve(s: LockState, act: string): readonly TimedAction<LockAction>[] {
  const out: TimedAction<LockAction>[] = [];
  let now = s;
  const say = (action: LockAction, delayMs: number, caption?: string) => {
    out.push({ action, delayMs, caption });
    now = reduce(now, action);
  };
  if (act === 'play') {
    say({ type: 'keepsake' }, 900, '要锁的是八个 0 和 1，四位一组');
    while (atScales(now)) {
      const group = atScales(now)!;
      group.forEach((b, i) => b && say({ type: 'load', index: i }, 750, `第 ${i + 1} 位是 1，把 ${OUTSIDE[i]} 放上去`));
      say({ type: 'post' }, 1500, '指针停的数就是密文，投进门');
    }
    say({ type: 'go', side: 'in' }, SECONDS.tube * 1000 + SECONDS.door * 1000, '走进门里。这里有只归你的转盘');
    for (let at = atDial(now); at; at = atDial(now)) {
      say({ type: 'turn', by: at.total }, now.opened.length ? 700 : 1900, `转动私钥盘，把 ${at.total} 变成 ${at.load}`);
      let wait = SECONDS.dial * 1000;
      for (let r = atDial(now)!; !r.done; r = atDial(now)!) {
        say({ type: 'try', index: r.next! }, wait, `${INSIDE[r.next!]} ${INSIDE[r.next!] <= r.left ? '放得下，这一位是 1' : '放不下，这一位是 0'}`);
        wait = SECONDS.weight * 1000;
      }
      say({ type: 'tick' }, SECONDS.solved * 1000, '私有砝码刚好配平，四位就出来了');
    }
  } else if (act === 'inspect') {
    say({ type: 'spin', bag: 4 }, 1000, '偷听到 46，四个砝码，16 种放法一种一种试');
    say({ type: 'tick' }, SECONDS.spin[4] * 1000, '一转眼就试完了');
    say({ type: 'spin', bag: 10 }, 1200, '课件里的十个砝码，1,024 种');
    say({ type: 'tick' }, SECONDS.spin[10] * 1000, '画面放慢了，真的机器一眨眼就试完');
    const pace = timeSearch(ASKED[0], () => performance.now());
    ASKED.forEach((n, i) => say({ type: 'guess', n, mark: [0, 3, 6][i] }, i ? 700 : 1200, '猜 20、40、100 个砝码各要多久'));
    say({ type: 'reveal' }, 1000, '揭晓：20 个真的试了一遍，另外两个按这个速度推算');
    say({ type: 'timed', pace }, 700);
    say({ type: 'probe', probe: 'rule' }, 4200, '回到门里：私有砝码为什么不用猜');
    const solve = (caption: string) => {
      let first = true;
      for (let r = atRule(now); !r.done; r = atRule(now)) {
        const w = rackWeights(now.rack)[r.next!];
        say({ type: 'rule', index: r.next! }, first ? 1600 : SECONDS.weight * 1000, first ? caption : `${w} ${w <= r.left ? '放得下，留下' : '放不下，拿走'}`);
        first = false;
      }
    };
    solve('从最重的开始，放得下就留下');
    say({ type: 'bet', answer: 'no' }, 1600, '换成公开的砝码，同样的办法还行吗？猜不行');
    solve('还是从最重的开始');
    say({ type: 'probe', probe: 'factor' }, 2400, '最后，亲手弄坏一把锁');
    say({ type: 'bench', which: 'modulus', value: 35 }, 1700, '模数从 37 拨到 35，和 25 有了公因数 5');
    say({ type: 'bench', which: 'modulus', value: 37 }, 3800, '两条消息一样重，谁也分不清。拨回 37，又分得开了');
  } else {
    const goal = { weights: [2, 5, 9, 20], modulus: 41, multiplier: 11 };
    goal.weights.forEach((value, index) => say({ type: 'weight', index, value }, index ? 700 : 1000, '每个私有砝码都比前面的总和重'));
    say({ type: 'wheel', which: 'modulus', value: goal.modulus }, 1200, `总和 36，模数取 ${goal.modulus}`);
    say({ type: 'wheel', which: 'multiplier', value: goal.multiplier }, 1200, `乘数取 ${goal.multiplier}，和 ${goal.modulus} 没有公因数`);
    say({ type: 'trial' }, 1600, '用三张订单试一遍');
  }
  return out;
}

const lock: AppModule<LockState, LockAction> = {
  acts: ACTS,
  view,
  createInitialState: restore,
  reduce,
  enter,
  verdict,
  autoSolve,
  serializeDraft: serialize,
  trace,
  Scene: LockScene,
  Panel: LockPanel,
};
export default lock;
