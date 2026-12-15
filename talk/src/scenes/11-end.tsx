import { SPEAKER } from '../config.ts';
import type { Segment } from '../player/types.ts';
import { Appear, Heading, Kicker } from './ui.tsx';

const GAPS = [
  ['只适配了电脑浏览器', '手机和平板上布局会挤在一起'],
  ['帧率只在高配 Mac 上测过', '普通笔记本上还不知道够不够流畅'],
  ['读屏软件没有实际试过', '目前只做了自动无障碍扫描'],
  ['还没有同学用过', '难度和提示是否合适，还没有数据'],
];
const NEXT = [
  ['请同学试玩', '按反馈调整难度和提示'],
  ['在普通电脑上测性能', '不够流畅就默认用低画质'],
  ['补上手机和平板的布局', ''],
];

function End({ beat }: { beat: number }) {
  if (beat === 0)
    return (
      <div className="end">
        <Kicker>11　不足</Kicker>
        <Heading text="还没做好的，和接下来要做的" size={72} />
        <div className="end__cols">
          <div className="end__col">
            <Appear show delay={0.4} from="none">
              <h3 className="gold">还没做好</h3>
            </Appear>
            {GAPS.map(([k, v], i) => (
              <Appear key={k} show delay={0.55 + i * 0.16} from="left" className="end__item">
                <b>{k}</b>
                <span>{v}</span>
              </Appear>
            ))}
          </div>
          <div className="end__col end__col--next">
            <Appear show delay={1.3} from="none">
              <h3 className="cyan">接下来</h3>
            </Appear>
            {NEXT.map(([k, v], i) => (
              <Appear key={k} show delay={1.45 + i * 0.16} from="right" className="end__item">
                <b>{k}</b>
                {v && <span>{v}</span>}
              </Appear>
            ))}
          </div>
        </div>
      </div>
    );
  return (
    <div className="thanks">
      <Heading text="谢谢老师" size={150} delay={0.2} />
      <Appear show delay={0.7} from="left">
        <p className="thanks__sub">欢迎提问，也欢迎扫码试玩</p>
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
