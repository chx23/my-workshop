import type { AppAct, AppModule } from '../../platform/apps.ts';
import type { TimedAction } from '../../platform/contracts.ts';
import { MOST_OFF, MOST_WAIT, ONE_WAY } from './engine/job.ts';
import { CUT, FRAMES, rawBytes } from './engine/movie.ts';
import { ASKED, askedSizes, enter, firstSpoiled, nextDecoded, reduce, restore, serialize, thousands, verdict, type VideoAction, type VideoState } from './model.ts';
import { runSeconds, view } from './scenes/layout.ts';
import { VideoScene } from './scenes/VideoScene.tsx';
import { trace } from './trace.ts';
import { VideoPanel } from './ui/VideoPanel.tsx';

const ACTS: readonly AppAct[] = [
  {
    id: 'play',
    title: '拉开一秒',
    goal: '捏住片头往左拉，把一秒的 25 张画面全拉出来，放一遍。再换成「看变化」，沿着胶片找一找：哪一张和前一张完全不同？停在它上面，按「就是这一张」。',
    hints: ['片头是胶片左端那个黄铜夹子。拉到最左边，卷盘就空了。', '「看变化」会把这一张叠在前一张上，没变的地方变暗。', '拖黄铜框，或摇手柄，一张一张往后看。'],
    takeaway: '动起来的画面是一张张静止的图。一张要用 宽 × 高 × 位数 ÷ 8 个字节，再乘上张数，很快就大得吓人。可是相邻两张大半相同，真正变的只有一小片。',
    behind: [
      { lessonId: 'D04', idea: '一张图怎样变成一格一格的数' },
      { lessonId: 'D06', idea: '这么多字节要放在哪里' },
    ],
    ends: 'watch',
  },
  {
    id: 'inspect',
    title: '拆开看',
    goal: '看片台上有三件事要试：只存变化能省多少，机器先解哪一张，剪掉一张会坏几张。每件都先猜，再揭晓。',
    hints: [`每一张存之前都先写短：一长串一样的数合着记，常见的数用短编码。所以整张也只有 ${thousands(askedSizes().whole)} 字节，不是 ${thousands(rawBytes(1))}。`, 'I 帧存整张。P 帧只存和前面一张参考画面的差别。B 帧前后都能抄，所以常常最小。', '看胶片上方的弧线：线从哪里来，就得先有哪一张。', `剪坏以后，把第 ${ASKED + 1} 张后面不远的一张夹成 I，花屏就会停在它前面。`],
    takeaway: '只存变化，省下一大半。代价是画面要靠别的画面：丢了一张参考画面，靠它的 B 帧先坏，后面的也跟着坏，直到下一张整张存的 I 帧。',
    behind: [
      { lessonId: 'D05', idea: '一长串 0 和常见的差值怎样写短' },
      { lessonId: 'D02', idea: '差可以是负数，补码照样相加' },
      { lessonId: 'L04', idea: '参考加差值，用加法器就行' },
    ],
    ends: 'watch',
  },
  {
    id: 'build',
    title: '自己排',
    goal: `给 25 张画面夹上 I、P、B，让整段装进片盒。拖到哪一张，最多解 ${MOST_WAIT} 张就要能看到。亮度分 256 级，每个像素最多差 ${MOST_OFF} 级（拓展）。`,
    hints: ['先用「一次夹三张」的 BBP，一路夹过去，再看哪几条纸带特别长。', `第 ${CUT + 1} 张换了镜头，和前一张几乎没有一处像。那里存差别不划算。`, '要解的张数从前面最近的 I 帧数起。太长了，就在中间换一张成 I。旋钮让每个像素差一点点，也能省很多。'],
    takeaway: '整张存的 I 帧最费地方，却能让画面随时从头开始。P 和 B 省地方，却要等别的画面。MPEG 还会找出物体挪到了哪里，能省得更多，三种帧的分工和这里一样。后来的 H.264 大体也这样分，只是规则更灵活（拓展）。',
    behind: [
      { lessonId: 'D05', idea: '哈夫曼编码把常见的写短' },
      { lessonId: 'D04', idea: '像素差几级，眼睛看不看得出' },
      { lessonId: 'D06', idea: '省下的空间值多少' },
    ],
    ends: 'submit',
  },
];

function autoSolve(s: VideoState, act: string): readonly TimedAction<VideoAction>[] {
  const out: TimedAction<VideoAction>[] = [];
  let now = s;
  const say = (action: VideoAction, delayMs: number, caption?: string) => {
    out.push({ action, delayMs, caption });
    now = reduce(now, action);
  };
  const roll = (caption: string) => {
    say({ type: 'run' }, 900, caption);
    say({ type: 'ran' }, runSeconds(now) * 1000 + 200);
  };
  if (act === 'play') {
    for (const to of [6, 13, 19, FRAMES]) say({ type: 'pull', to }, 800, to === 6 ? '捏住片头往左拉，画面一张一张出来' : to === FRAMES ? `25 张，一秒钟，一共 ${thousands(rawBytes(FRAMES))} 字节` : undefined);
    roll('放一遍：这里放慢了，好看清每一张');
    say({ type: 'look', at: 4 }, 900, '停在第 5 张');
    say({ type: 'view', view: 'less' }, 1200, '把它叠在第 4 张上。亮的地方变了，暗的地方没变');
    for (const at of [7, 10, 13]) say({ type: 'look', at }, 1300, at === 7 ? '往后几张也一样，只有骑车的人在变' : undefined);
    say({ type: 'look', at: CUT }, 1500, `到第 ${CUT + 1} 张，整张都变了：这里换了镜头`);
    say({ type: 'claim' }, 1600, '就是这一张');
  } else if (act === 'inspect') {
    say({ type: 'look', at: ASKED }, 900, '现在每张都存整张。先看第 4 张');
    say({ type: 'guess', value: 50 }, 1300, '猜一猜：只存和前一张的差别，还剩一半？');
    say({ type: 'reveal' }, 1400, '揭晓：夹上 P，纸带缩到不足三成');
    say({ type: 'clip', at: 6, tool: 'B' }, 2200, '再给第 7 张夹上 B。它前后两张都能抄，纸带更短');
    say({ type: 'probe', probe: 'order' }, 2400, '第二件事：机器按什么次序解开它们');
    say({ type: 'guess', value: nextDecoded() }, 1800, '第 2 张是 B，要参考后面的第 4 张。猜接下来先解第 4 张');
    say({ type: 'reveal' }, 1200, '揭晓：看灯按什么次序亮');
    say({ type: 'ran' }, runSeconds(now) * 1000 + 200);
    say({ type: 'probe', probe: 'cut' }, 1400, '第三件事：剪掉第 4 张，会坏掉哪些');
    say({ type: 'guess', value: 4 }, 1600, '猜第 5 张最先坏');
    say({ type: 'reveal' }, 1300, `剪下去，放一遍：第 ${firstSpoiled() + 1} 张就花了，一直花到第 10 张 I 帧之前`);
    say({ type: 'ran' }, runSeconds(now) * 1000 + 200);
    say({ type: 'clip', at: 4, tool: 'I' }, 2200, '不接回去，把第 5 张改成 I，花屏就停在它前面');
  } else {
    say({ type: 'slack', value: 1 }, 1000, '每个像素允许差 1 级，纸带就短了一截');
    say({ type: 'slack', value: MOST_OFF }, 1400, `一直放宽到 ${MOST_OFF} 级，还是装不下`);
    // the clips of the known way, three at a time where they follow the pattern
    let first = true;
    for (let i = 1; i < FRAMES; ) {
      const three = ONE_WAY.slice(i, i + 3).join('') === 'BBP', tool = three ? 'BBP' : ONE_WAY[i];
      if (now.plan[i] !== ONE_WAY[i] || three) say({ type: 'clip', at: i, tool }, first ? 1500 : 620, first ? '相邻的画面很像，一路夹上 BBP' : undefined);
      first = false;
      i += three ? 3 : 1;
    }
    say({ type: 'look', at: CUT }, 1200, `第 ${CUT + 1} 张换了镜头，留着整张的 I`);
    say({ type: 'look', at: FRAMES - 2 }, 1200, '拖到靠后的地方，看要解几张');
    roll('装得下了，放一遍看看');
  }
  return out;
}

const video: AppModule<VideoState, VideoAction> = {
  acts: ACTS,
  view,
  createInitialState: restore,
  reduce,
  enter,
  verdict,
  autoSolve,
  serializeDraft: serialize,
  trace,
  Scene: VideoScene,
  Panel: VideoPanel,
};
export default video;
