import { useEffect, useState } from 'react';
import { SEGMENTS } from '../scenes/index.ts';
import type { Position } from '../App.tsx';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Planned start time of each segment, for the speaker's clock. */
const PLAN = SEGMENTS.reduce<number[]>((acc, _, i) => [...acc, (acc[i - 1] ?? 0) + (i ? SEGMENTS[i - 1].seconds : 0)], []);

export function Hud(props: { pos: Position; takeover: boolean; film: boolean; clock: boolean; started: number | null; onRelease: () => void }) {
  const { pos, takeover, film, clock, started, onRelease } = props;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!clock) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [clock]);
  const elapsed = started ? (now - started) / 1000 : 0;
  return (
    <div className="hud">
      {clock && (
        <span className="hud__clock mono" data-late={elapsed - PLAN[pos.seg] > 20}>
          {mmss(elapsed)}　计划 {mmss(PLAN[pos.seg])}
        </span>
      )}
      {film && <span className="hud__film">录像</span>}
      {takeover && (
        <button className="hud__take" onClick={onRelease}>
          手动操作中，按 T 交还
        </button>
      )}
    </div>
  );
}

export function Dock({ pos, shown, goto }: { pos: Position; shown: boolean; goto: (seg: number) => void }) {
  return (
    <nav className="dock" data-shown={shown} aria-label="汇报段落">
      {SEGMENTS.map((s, i) => (
        <button key={s.id} data-current={i === pos.seg} data-done={i < pos.seg} onClick={() => goto(i)}>
          <i />
          {s.title}
        </button>
      ))}
    </nav>
  );
}

const KEYS: [string, string][] = [
  ['空格、→、PageDown、单击', '下一拍'],
  ['←、PageUp、右键', '上一拍'],
  ['1 到 8', '跳到第几段（猜步数时用来输入数字）'],
  ['V', '现场演示和录像互相切换'],
  ['T', '自己动手玩，再按一次交还'],
  ['F', '全屏'],
  ['C', '显示用时'],
  ['B', '黑屏'],
  ['H', '本说明'],
];

export function Help({ close }: { close: () => void }) {
  return (
    <div className="help" role="dialog" aria-label="按键说明" onClick={close}>
      <h2>按键</h2>
      <dl>
        {KEYS.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>鼠标移到底部会出现段落条，点哪段去哪段。</p>
    </div>
  );
}
