import type { AppAct, AppModule } from '../../platform/apps.ts';
import type { TimedAction } from '../../platform/contracts.ts';
import { stageBridge } from '../../platform/three/stageBridge.ts';
import { trackOf } from './engine/drive.ts';
import { homeOf } from './engine/files.ts';
import { enter, LIMIT, ms, reduce, restore, serialize, verdict, wantedOf, WANTED, type DiskAction, type DiskState } from './model.ts';
import { secondsOf } from './scenes/clock.ts';
import { DiskScene } from './scenes/DiskScene.tsx';
import { view } from './scenes/layout.ts';
import { trace } from './trace.ts';
import { DiskPanel } from './ui/DiskPanel.tsx';

const ACTS: readonly AppAct[] = [
  {
    id: 'play',
    title: '拨磁头',
    goal: '拖动磁头臂，把三个人的记录读出来。再连读 100 块，看清时间花在哪里。（时间账是拓展）',
    hints: ['块号除以 10，商是磁道，余数是扇区。屏幕上已经替你算好了。', '松手以后，磁头先走到那一道，再等扇区转过来。直接点发亮的扇区也行。', '找到一个人以后，「连读 100 块」就能按了。', '为了看得清，这张盘只有 16 道，每道 10 个扇区，真盘要多得多。时间按 7,200 转的台式硬盘算：平均寻道 9 毫秒。'],
    takeaway: '读一块要花三段时间：寻道，等盘片转，真正读。前两段占了九成以上，所以程序要尽量少去读盘。',
    behind: [
      { lessonId: 'D06', idea: '几种存储器各有多快、能装多少' },
      { lessonId: 'FS01', idea: '顺序文件为什么只能从头往后读' },
    ],
    ends: 'watch',
  },
  {
    id: 'inspect',
    title: '换放法',
    goal: '同样 136 个人，三种放法。先猜哪种读得最少再揭晓，最后把哈希弄坏，再修好。',
    hints: ['盘上发亮的就是要找的人。想一想，磁头要读过多少块才能到那里。', '查一段时，看看这段人在盘上是连着的，还是散开的。', '学号都是 5 的倍数。桶数也是 5 的倍数时，很多桶永远用不上。'],
    takeaway: '查一个人，哈希最快。查一长段，哈希要翻遍所有的桶。索引两样都行，但要先读进内存。顺序文件适合整批处理。',
    behind: [
      { lessonId: 'FS02', idea: '余数怎样变成桶号，撞在一起怎么办' },
      { lessonId: 'A02', idea: '排好序以后，怎样更快地找' },
    ],
    ends: 'watch',
  },
  {
    id: 'build',
    title: '自己放',
    goal: `单查 24 人，查 3 段，再全体改一遍。选好放法，摆好位置：全部查对，总共不超过 ${ms(LIMIT, 0)} 毫秒。（拓展）`,
    hints: ['日志固定在第 5 道，每做完一件事都要回来记一行。文件离它近，磁头就少跑路。', '两样东西不能放在同一道上，后写的会盖掉先写的。', '能过关的放法不止一种：索引文件和哈希文件都可以。'],
    takeaway: '没有一种放法什么都快。先看清要做哪些查询，再决定怎样放，放在哪里。',
    behind: [
      { lessonId: 'FS01', idea: '整批更新时，顺序文件怎样工作' },
      { lessonId: 'FS02', idea: '桶数选得不好，溢出链就长' },
    ],
    ends: 'submit',
  },
];

function autoSolve(s: DiskState, act: string): readonly TimedAction<DiskAction>[] {
  const out: TimedAction<DiskAction>[] = [];
  let now = s;
  const say = (action: DiskAction, delayMs: number, caption?: string) => {
    out.push({ action, delayMs, caption });
    now = reduce(now, action);
  };
  /** The film runs to its end, and stays for a moment. */
  const watch = (caption?: string, rest = 700) => say({ type: 'tick' }, stageBridge.motionReduced() ? 1400 : secondsOf(now.run!) * 1000 + rest, caption);
  if (act === 'play') {
    for (let first = true; now.found < WANTED.length || first; first = false) {
      const person = wantedOf(now), track = trackOf(homeOf(person.id));
      say({ type: 'aim', track }, first ? 900 : 500, `${person.name}在第 ${homeOf(person.id)} 块，也就是第 ${track} 道`);
      say({ type: 'seek', track }, 900, first ? '磁头先走到那一道，再等扇区转到磁头下面' : '再走一次：寻道，等盘片转，读');
      watch(`找到了${person.name}`);
    }
    say({ type: 'hundred' }, 800, '连读 100 块，位置随机，看平均要多久');
    watch('真正在读的时间很短，大部分都在走和等', 900);
  } else if (act === 'inspect') {
    if (!now.shown.find) {
      say({ type: 'probe', probe: 'find' }, 900, '先查一个人');
      say({ type: 'org', org: 'index' }, 900, '猜索引文件读得最少');
      say({ type: 'reveal' }, 1300, '揭晓：同一张盘，三种放法各查一次');
      watch('哈希只读一块，顺序文件要从头读');
    }
    say({ type: 'org', org: 'index' }, 1500, '换成索引文件，再找一个人');
    say({ type: 'again' }, 1000, '索引已经在内存里，这次少读一块');
    watch();
    say({ type: 'probe', probe: 'range' }, 1200, '再查一段：1400 到 1595');
    if (!now.shown.range) {
      say({ type: 'org', org: 'hash' }, 1000, '猜哈希还是最快');
      say({ type: 'reveal' }, 1300, '揭晓：连着的学号，在哈希文件里是散开的');
      watch('哈希把 41 个桶都翻了一遍，反而最慢');
    }
    say({ type: 'probe', probe: 'buckets' }, 1500, '最后，故意选一个坏桶数');
    say({ type: 'buckets', value: 40 }, 1000, '除以 40：人都挤进 8 个桶，后面拖着长长的链');
    say({ type: 'again' }, 1400, '找最慢的人，磁头要顺着链一块一块读');
    watch();
    say({ type: 'buckets', value: 41 }, 1300, '换成 41，人就分散开了');
    say({ type: 'again' }, 1200, '最慢的人也只读一块');
    watch();
  } else {
    say({ type: 'choose', patch: { org: 'index' } }, 900, '单查多，还有查一段，选索引文件');
    say({ type: 'choose', patch: { index: 'partial' } }, 1200, '每段记一项，索引只占一块');
    say({ type: 'choose', patch: { main: 6 } }, 1200, '主文件紧挨着日志放');
    say({ type: 'choose', patch: { indexTrack: 4 } }, 1200, '索引放在日志的另一边');
    say({ type: 'trial' }, 1300, '试跑一遍');
    watch(undefined, 500);
  }
  return out;
}

const disk: AppModule<DiskState, DiskAction> = {
  acts: ACTS,
  view,
  createInitialState: restore,
  reduce,
  enter,
  verdict,
  autoSolve,
  serializeDraft: serialize,
  trace,
  Scene: DiskScene,
  Panel: DiskPanel,
};
export default disk;
