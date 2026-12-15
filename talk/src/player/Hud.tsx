import { useEffect, useState } from 'react';
import { SEGMENTS } from '../scenes/index.ts';
import type { Position } from '../App.tsx';

const pad = (n: number) => String(n).padStart(2, '0');
const mmss = (s: number) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;

/** Planned start time of each segment, for the speaker's clock. */
const PLAN = SEGMENTS.reduce<number[]>((acc, s, i) => [...acc, (acc[i - 1] ?? 0) + (i ? SEGMENTS[i - 1].seconds : 0)], []);

export function Hud(props: { pos: Position; status: string; takeover: boolean; clock: boolean; started: number | null; onRelease: () => void }) {
  const { pos, status, takeover, clock, started, onRelease } = props;
  const seg = SEGMENTS[pos.seg];
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!clock) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [clock]);
  const elapsed = started ? (now - started) / 1000 : 0;
  const drift = elapsed - PLAN[pos.seg];

  return (
    <>
      <div className="hud-left" data-cover={pos.seg === 0}>
        <span className="mono">
          {pad(pos.seg + 1)} / {pad(SEGMENTS.length)}
        </span>
        <span className="hud-title">{seg.title}</span>
        {seg.beats > 1 && (
          <span className="hud-beats" aria-hidden>
            {Array.from({ length: seg.beats }, (_, i) => (
              <i key={i} data-on={i <= pos.beat} />
            ))}
          </span>
        )}
      </div>
      <div className="hud-right">
        {clock && (
          <span className="hud-clock mono" data-late={drift > 20}>
            {mmss(elapsed)}　计划 {mmss(PLAN[pos.seg])}
          </span>
        )}
        {status === 'driving' && !takeover && (
          <span className="chip-live">
            <i />
            自动操作中
          </span>
        )}
        {takeover && (
          <button className="chip-take" onClick={onRelease}>
            手动操作中 · 点此或按 T 交还
          </button>
        )}
      </div>
    </>
  );
}

export function Dock({ pos, shown, goto }: { pos: Position; shown: boolean; goto: (seg: number) => void }) {
  return (
    <nav className="dock" data-shown={shown} aria-label="汇报段落">
      {SEGMENTS.map((s, i) => (
        <button key={s.id} data-current={i === pos.seg} data-done={i < pos.seg} onClick={() => goto(i)}>
          <span className="mono">{pad(i + 1)}</span>
          {s.title}
        </button>
      ))}
    </nav>
  );
}

const KEYS: [string, string][] = [
  ['空格 · → · PageDown · 单击', '下一拍'],
  ['← · PageUp · 右键', '上一拍'],
  ['1 – 9 · 0 · -', '跳到第 1 – 11 段'],
  ['T', '接管游戏 / 交还给脚本（演示段）'],
  ['F', '全屏'],
  ['C', '显示用时'],
  ['B 或 .', '黑屏'],
  ['? 或 H', '本说明'],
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
