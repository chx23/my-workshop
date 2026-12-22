import { useEffect, useState } from 'react';
import type { AutoSolveSpeed } from '../autoSolve.ts';
import type { GradeResult, IntroShot } from '../contracts.ts';
import { Burst, COLORS, PulseRing } from '../three/primitives.tsx';
import { splitProse } from '../ui/prose.ts';
import { Button, Segmented } from '../ui/kit.tsx';

/** Pieces shared by the lesson page and the application page. */

export function useIntroCaption(shots: readonly IntroShot[] | undefined): string | null {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (!shots?.length) return;
    setIdx(0);
    let i = 0;
    let t: number;
    const tick = () => {
      i += 1;
      if (i < shots.length) {
        setIdx(i);
        t = window.setTimeout(tick, shots[i].durationMs * 1.35);
      }
    };
    t = window.setTimeout(tick, shots[0].durationMs * 1.35);
    return () => window.clearTimeout(t);
  }, [shots]);
  return shots?.[idx]?.caption ?? null;
}


export function AutoBar({
  status,
  sandbox,
  label,
  percent,
  speed,
  paused,
  onSpeed,
  onPause,
  onStop,
}: {
  sandbox: boolean;
  status: string;
  label: string;
  percent: number;
  speed: AutoSolveSpeed;
  paused: boolean;
  onSpeed: (s: AutoSolveSpeed) => void;
  onPause: () => void;
  onStop: () => void;
}) {
  const ready = status === 'ready_to_submit';
  return (
    <div className="autobar" data-testid="auto-solve-bar" data-status={status}>
      <div className="autobar__row">
        <span className="autobar__label">
          {ready ? (sandbox ? '演示完成，接着自己改改看' : '演示完成，点「提交判题」让引擎验证') : paused ? `已暂停：${label}` : label}
        </span>
      </div>
      <div className="autobar__track" aria-hidden>
        <span style={{ width: `${ready ? 100 : percent}%` }} />
      </div>
      {!ready ? (
        <div className="autobar__row">
          <Segmented
            aria-label="演示速度"
            value={speed}
            onChange={onSpeed}
            options={[
              { value: 0.5, label: '0.5×', testId: 'auto-solve-speed-0.5' },
              { value: 1, label: '1×', testId: 'auto-solve-speed-1' },
              { value: 2, label: '2×', testId: 'auto-solve-speed-2' },
              { value: 4, label: '4×', testId: 'auto-solve-speed-4' },
            ]}
          />
          <Button size="sm" onClick={onPause} data-testid="auto-solve-pause-btn">
            {paused ? '继续' : '暂停'}
          </Button>
          <Button size="sm" variant="quiet" onClick={onStop} data-testid="auto-solve-stop-btn">
            停止
          </Button>
        </div>
      ) : null}
    </div>
  );
}


export function GradeCard({ grade }: { grade: GradeResult }) {
  return (
    <div className={`grade grade--${grade.passed ? 'pass' : 'fail'}`} data-testid="submission-banner" role="status">
      <p className="grade__summary">{grade.summary}</p>
      {grade.metrics?.length ? (
        <div className="row">
          {grade.metrics.map((m) => (
            <span key={m.label} className="pill">
              {m.label} <span className="mono">{m.value}</span>
            </span>
          ))}
        </div>
      ) : null}
      <ul className="grade__checks">
        {grade.checks.map((c, i) => (
          <li key={`${i}-${c.label}`} data-passed={c.passed} style={{ ['--i' as string]: Math.min(i, 12) }}>
            <span aria-hidden>{c.passed ? '✓' : '✕'}</span>
            <span>
              {c.label}
              {c.detail ? <span className="faint"> — {c.detail}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}


/** Stay near the floor so the result remains visible from every lesson camera. */
export function Celebration({ trigger, color }: { trigger: unknown; color: string }) {
  return (
    <group>
      <PulseRing position={[0, 0.05, 0]} color={COLORS.gold} radius={4} trigger={trigger} />
      <DelayedRing delay={0.16} radius={6} color={color} trigger={trigger} />
      <Burst position={[0, 0.18, 0]} color={COLORS.gold} trigger={trigger} count={32} speed={4.5} size={0.052} life={0.85} gravity={7} />
    </group>
  );
}

function DelayedRing({ delay, ...ring }: { delay: number; radius: number; color: string; trigger: unknown }) {
  const [fire, setFire] = useState<unknown>(undefined);
  useEffect(() => {
    const id = window.setTimeout(() => setFire(ring.trigger), delay * 1000);
    return () => window.clearTimeout(id);
  }, [ring.trigger, delay]);
  return fire === undefined ? null : <PulseRing position={[0, 0.05, 0]} color={ring.color} radius={ring.radius} trigger={fire} />;
}


/** Task prose with expressions set in the code face and kept on one line (see ui/prose.ts). */
export function Prose({ text }: { text: string }) {
  return (
    <>
      {splitProse(text).map((seg, i) => (seg.code ? <code key={i} className="prose-code">{seg.text}</code> : seg.text))}
    </>
  );
}
