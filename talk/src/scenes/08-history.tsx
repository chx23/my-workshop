import { motion } from 'motion/react';
import data from '../data/commits.json';
import type { Segment } from '../player/types.ts';
import { Appear, Count, EASE, Heading, Kicker } from './ui.tsx';

const DAYS = [
  { day: 9, img: 'hist-v2', version: 'v2 工作台', note: '门电路、CPU、神经网络、编译器四个二维工作台' },
  { day: 10, img: 'hist-v3', version: 'v3 芯片宇宙', note: '八个世界全部改成三维；第一次公网部署' },
  { day: 11, img: 'hist-v4', version: 'v4 活的芯片', note: '转场、材质、声音；18 个主打关精修' },
  { day: 12, img: 'hist-v6', version: 'v5 → v6.2', note: '游戏机与六层溯源；字体、新手引导；正式发布' },
];

const DAY_W = 400;
const LEFT = 160;
const BASE = 330; // chart baseline inside the chart box
const ROOM = 290; // tallest column may rise this far above the baseline

const commits = data.commits as [number, number, number][];
const counts = DAYS.map((d) => commits.filter(([day]) => day === d.day).length);
// Stack the commits of each half hour into a little column, like a histogram made of dots.
// The busiest column decides the spacing so it still fits under the heading.
const { placed, DOT } = (() => {
  const heights = new Map<string, number>();
  const stacked = commits.map(([day, h, m]) => {
    const key = day + ':' + h + ':' + (m < 30 ? 0 : 1);
    const level = heights.get(key) ?? 0;
    heights.set(key, level + 1);
    return { day, x: LEFT + (day - 9) * DAY_W + ((h + (m < 30 ? 0.25 : 0.75)) / 24) * DAY_W, level };
  });
  const step = Math.min(14, ROOM / Math.max(...heights.values()));
  const dot = Math.max(5, Math.min(11, step - 2));
  return { placed: stacked.map((c) => ({ ...c, y: BASE - dot - c.level * step })), DOT: dot };
})();

function History({ beat }: { beat: number }) {
  const focus = beat >= 1 ? DAYS[beat - 1].day : null;
  return (
    <div className="history">
      <Kicker>08 · 开发过程</Kicker>
      <Heading text="四天，217 次提交" size={72} />
      <div className="history__chart">
        {DAYS.map((d, i) => (
          <div key={d.day} className="history__day" data-on={focus === d.day} style={{ left: LEFT + i * DAY_W, width: DAY_W }}>
            <span>12 月 {d.day} 日</span>
          </div>
        ))}
        {placed.map((c, i) => (
          <motion.i
            key={i}
            className="history__dot"
            initial={{ opacity: 0, y: -260 }}
            animate={{ opacity: focus === null || focus === c.day ? 1 : 0.18, y: 0, backgroundColor: focus === c.day ? '#f5c451' : '#57e3f0' }}
            transition={{
              y: { duration: 0.7, ease: EASE, delay: 0.5 + i * 0.012 },
              opacity: { duration: 0.4, delay: beat === 0 ? 0.5 + i * 0.012 : 0 },
              backgroundColor: { duration: 0.4 },
            }}
            style={{ left: c.x, top: c.y, width: DOT, height: DOT }}
          />
        ))}
        <span className="history__axis" style={{ left: LEFT, width: DAY_W * 4, top: BASE }} />
      </div>
      <div className="history__cards">
        {DAYS.map((d, i) => (
          <Appear key={d.day} show={beat >= i + 1} from="up" className="history__card">
            <img src={`/img/${d.img}.jpg`} alt="" />
            <p className="history__count">
              <b>
                <Count to={counts[i]} show={beat >= i + 1} duration={1} />
              </b>
              次提交
            </p>
            <h3>{d.version}</h3>
            <p>{d.note}</p>
          </Appear>
        ))}
      </div>
      <Appear show={beat >= 4} delay={0.8} className="history__foot">
        每天收工时，都有一个能玩、能测的版本
      </Appear>
    </div>
  );
}

export const history: Segment = { id: 'history', title: '开发过程', seconds: 60, beats: 5, game: 'hidden', View: History };
