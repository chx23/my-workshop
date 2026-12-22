import type { AppAct, AppModule } from '../../platform/apps.ts';
import type { TimedAction } from '../../platform/contracts.ts';
import { ASKED_RATE, FORK_HZ } from './engine/tone.ts';
import { pull } from './engine/wave.ts';
import { clipOf, enter, reduce, restore, serialize, thousands, verdict, type SoundAction, type SoundState } from './model.ts';
import { SWEEP_SECONDS, view } from './scenes/layout.ts';
import { SoundScene } from './scenes/SoundScene.tsx';
import { trace } from './trace.ts';
import { SoundPanel } from './ui/SoundPanel.tsx';

const ACTS: readonly AppAct[] = [
  {
    id: 'play',
    title: '录一声',
    goal: '捏一捏发光的弦，按录音，把它量成一串数。先放原声，再放数字声，然后推推子，听听差在哪里。',
    hints: ['左边的推子管每秒量几次，右边的管每次分几级。先推到最低，再推到最高。信噪比说的是声音比误差强多少，越大越干净。', '录音前可以先捏弦，也可以直接选一种现成的音色。「课件例子」就是课件第 38 页那条声波：先用 5 位录，再改成 4 位，看 1.5 记成了几。', '「我的声音」会用话筒录 2 秒。声音只在这个页面的内存里处理，不保存，也不上传。'],
    takeaway: '把声音变成数字，要定两件事。每秒量几次叫采样率；把量到的高低归到最近的一级叫量化。量得勤、分得细，就更像原声，也更占地方。',
    behind: [
      { lessonId: 'D01', idea: '几位二进制能分出多少级' },
      { lessonId: 'D02', idea: '高低两边的数怎样写成补码' },
      { lessonId: 'D04', idea: '图像也是一格一格量出来的' },
    ],
    ends: 'watch',
  },
  {
    id: 'inspect',
    title: '拆开听',
    goal: '三处都要亲手试：量得太稀，台阶太粗，两段声音加过了头。前两处是拓展，先猜再揭晓。',
    hints: ['猜之前可以敲敲琴条，听听每根有多高。', '台阶那一处，上下拖铜尺来猜。信噪比说的是声音比误差强多少，单位是分贝，越大越干净。公式能按位数直接估出信噪比，拿来和实测对一对。', '想听爆音，先选「直接加」，再把两个推子往上推。演示的音量已经压低了。'],
    takeaway: '每个来回要量到两次以上，音高才不会变，刚好两次还不够。每次多用 1 位，误差大约减半。加法超出范围，就会从最高翻到最低。',
    behind: [
      { lessonId: 'D02', idea: '补码加法越过 +127 会到哪里' },
      { lessonId: 'L05', idea: '电路怎样发现溢出' },
      { lessonId: 'D03', idea: '台阶太粗会带来多大误差' },
    ],
    ends: 'watch',
  },
  {
    id: 'build',
    title: '自己录',
    goal: '把两秒的人声和铃声装进 36,000 字节：铃声不能变调，信噪比（声音比误差强多少）至少 40 分贝，相加不能溢出。（拓展）',
    hints: ['字节数 = 每秒次数 × 位数 × 轨数 × 秒数 ÷ 8。全拉满要 384,000 字节。', '铃声是 5,200 赫兹。每秒量的次数，要超过它的两倍。信噪比说的是声音比误差强多少，每次多用 1 位，大约多 6 分贝。', '混成一轨能省一半，但两段声音相加可能放不下。三种加法都试录一遍。'],
    takeaway: '每个数字都有用处：次数保住最高的音，位数压低误差，加之前先让出空间。省错了地方，一听就知道。',
    behind: [
      { lessonId: 'D02', idea: '相加为什么会溢出' },
      { lessonId: 'D05', idea: '不丢内容，还能再压小' },
      { lessonId: 'D06', idea: '存储空间为什么要省着用' },
    ],
    ends: 'submit',
  },
];

function autoSolve(s: SoundState, act: string): readonly TimedAction<SoundAction>[] {
  const out: TimedAction<SoundAction>[] = [];
  let now = s;
  const say = (action: SoundAction, delayMs: number, caption?: string) => {
    out.push({ action, delayMs, caption });
    now = reduce(now, action);
  };
  /** How long the sound that is on needs to finish. */
  const rest = () => clipOf(now)!.seconds * 1000 + 250;
  const hear = () => say({ type: 'heard' }, rest());
  if (act === 'play') {
    say({ type: 'bend', shape: pull(now.shape, 0.3, 0.82), root: now.root }, 1000, '捏住弦往上一拉，声音的样子就变了');
    say({ type: 'record' }, 1300, '录音：梳齿一根一根落下，各量一次高度');
    say({ type: 'tick' }, SWEEP_SECONDS.string * 1000, '高度靠到最近的一级，记成一个数');
    say({ type: 'listen', what: 'original' }, 1000, '先放原声');
    hear();
    say({ type: 'listen', what: 'digital' }, 500, '再放数字声，它走的是阶梯');
    hear();
    say({ type: 'rate', value: 12_000 }, 600, '每秒多量几次，台阶变窄');
    say({ type: 'bits', value: 8 }, rest(), '每次多分几级，台阶变矮，差别几乎听不出来');
    hear();
  } else if (act === 'inspect') {
    say({ type: 'listen', what: 'fork' }, 1000, `敲一下音叉，${thousands(FORK_HZ)} 赫兹`);
    hear();
    say({ type: 'bar', hz: 2000 }, 500, `每秒只量 ${thousands(ASKED_RATE)} 次，猜会听成 2,000 赫兹`);
    hear();
    say({ type: 'reveal' }, 500, '揭晓：看每根梳齿落在哪里');
    say({ type: 'tick' }, SWEEP_SECONDS.fork * 1000, '把量到的点连起来，成了 1,000 赫兹');
    hear();
    say({ type: 'aliasRate', value: 8000 }, 700, '每个来回量到两次以上，音高就对了');
    hear();
    say({ type: 'probe', probe: 'noise' }, 900, '再看台阶太粗会怎样');
    say({ type: 'guessLeft', value: 75 }, 1500, '猜多用 1 位，误差还剩四分之三');
    say({ type: 'reveal' }, 1200, '揭晓：只剩一半');
    hear();
    say({ type: 'noiseBits', value: 8 }, 600, '用 8 位，误差已经很难听见');
    hear();
    say({ type: 'probe', probe: 'mix' }, 900, '最后，把两段声音加到放不下');
    say({ type: 'level', track: 'a', value: 3 }, 1600, '低音推到顶');
    say({ type: 'level', track: 'b', value: 3 }, rest(), '高音也推到顶：和超过 127，翻到了另一头');
    hear();
    say({ type: 'mode', mode: 'clip' }, 800, '限幅：停在最高处，不再翻，但波形削平了');
    say({ type: 'mode', mode: 'half' }, rest(), '先减半再加：全放得下，也没有削平');
    hear();
  } else {
    say({ type: 'listen', what: 'source' }, 900, '先听素材：人声加铃声');
    hear();
    say({ type: 'choose', patch: { rate: 12_000 } }, 800, '铃声 5,200 赫兹，每秒 12,000 次刚好够');
    say({ type: 'choose', patch: { channels: 1 } }, 1500, '混成一轨，省下一半');
    say({ type: 'choose', patch: { mode: 'half' } }, 1500, '先减半再加，怎么加都放得下');
    say({ type: 'choose', patch: { bits: 12 } }, 1500, '用 12 位，正好 36,000 字节');
    say({ type: 'trial' }, 1500, '试录一遍');
    hear();
  }
  return out;
}

const sound: AppModule<SoundState, SoundAction> = {
  acts: ACTS,
  view,
  createInitialState: restore,
  reduce,
  enter,
  verdict,
  autoSolve,
  serializeDraft: serialize,
  trace,
  Scene: SoundScene,
  Panel: SoundPanel,
};
export default sound;
