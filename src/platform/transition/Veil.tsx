import type { CSSProperties } from 'react';
import { useTransitionState } from './runtime.ts';
import './transition.css';

/**
 * The light curtain between pages. Closes as an iris around the pressed control while the old
 * stage camera dives, holds while the next page mounts underneath, then opens from the centre.
 * Pure CSS (no second WebGL context, so it never competes with the stage being compiled).
 */
export function Veil() {
  const phase = useTransitionState((s) => s.phase);
  const kind = useTransitionState((s) => s.kind);
  const accent = useTransitionState((s) => s.accent);
  const title = useTransitionState((s) => s.title);
  const origin = useTransitionState((s) => s.origin);
  const style = {
    '--veil-accent': accent,
    '--ox': origin ? `${origin.x}px` : '50%',
    '--oy': origin ? `${origin.y}px` : '50%',
  } as CSSProperties;
  return (
    <div className="veil" data-phase={phase} data-kind={kind} style={style} aria-hidden="true">
      <div className="veil__iris">
        <div className="veil__grid" />
        <div className="veil__streaks" />
        <div className="veil__core" />
        {title ? <div className="veil__title">{title}</div> : null}
      </div>
    </div>
  );
}
