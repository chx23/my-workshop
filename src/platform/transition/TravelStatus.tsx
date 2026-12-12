import { useTransitionState } from './runtime.ts';
import './transition.css';

/** Small optical cue; never covers or intercepts the live stage. */
export function TravelStatus() {
  const phase = useTransitionState((s) => s.phase);
  const title = useTransitionState((s) => s.title);
  const accent = useTransitionState((s) => s.accent);
  const origin = useTransitionState((s) => s.origin);
  if (phase !== 'out') return null;
  return (
    <>
      {origin && <i className="travel-contact" aria-hidden style={{ color: accent, left: origin.x, top: origin.y }} />}
      <span className="travel-loading" role="status">正在载入 {title}</span>
    </>
  );
}
