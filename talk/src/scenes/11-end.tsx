import { SPEAKER } from '../config.ts';
import type { Segment } from '../player/types.ts';
import { Appear, Heading, Kicker } from './ui.tsx';

const GAPS = [
  '只适配电脑浏览器，手机和平板没有适配',
  '帧率只在高配 Mac 上实测过，低配电脑还要测',
  '读屏软件没有实测，只做了自动无障碍扫描',
  '还没有同学真实使用的数据',
];
const NEXT = ['请同学试玩，按反馈调整难度和提示', '在低配电脑上测性能，必要时默认低画质', '补上手机和平板的布局'];

function End({ beat }: { beat: number }) {
  if (beat === 0)
    return (
      <div className="end">
        <Kicker>11 · 不足与下一步</Kicker>
        <Heading text="还差什么" size={72} />
        <div className="end__cols">
          <Appear show delay={0.5} from="left" className="end__col">
            <h3 className="gold">目前的不足</h3>
            <ul>
              {GAPS.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </Appear>
          <Appear show delay={0.8} from="right" className="end__col">
            <h3 className="cyan">下一步</h3>
            <ul>
              {NEXT.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </Appear>
        </div>
      </div>
    );
  return (
    <div className="thanks">
      <Heading text="谢谢老师" size={150} delay={0.2} />
      <Appear show delay={0.7} from="left">
        <p className="thanks__sub">欢迎提问，也欢迎课后试玩</p>
      </Appear>
      <Appear show delay={1} from="up" className="thanks__qr">
        <img src="/img/qr.png" alt={'二维码：' + SPEAKER.site} />
        <span className="mono">{SPEAKER.site}</span>
      </Appear>
    </div>
  );
}

export const end: Segment = {
  id: 'end',
  title: '不足与致谢',
  seconds: 30,
  beats: 2,
  game: (b) => (b === 0 ? 'hidden' : 'window'),
  driver: {
    async restore(b, p, s) {
      if (b === 1) await p.go('#/', s);
    },
  },
  View: End,
};
