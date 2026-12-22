import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../platform/ui/kit.tsx';

/**
 * Step controls over an event stream. The cursor lives in level state (so the auto-solve can
 * drive it with the same actions); "play" here just dispatches steps on a timer.
 */
export function Replay({
  cursor,
  length,
  onSet,
  caption,
  disabled,
  locked,
  intervalMs = 650,
  testId = 'replay',
}: {
  cursor: number;
  length: number;
  onSet: (cursor: number) => void;
  caption: string;
  disabled?: boolean;
  /** Text shown instead of the controls while the replay is locked (predict first). */
  locked?: string;
  intervalMs?: number;
  testId?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const ref = useRef({ cursor, onSet, length });
  ref.current = { cursor, onSet, length };
  useEffect(() => {
    if (!playing || disabled) return;
    const t = window.setInterval(() => {
      const r = ref.current;
      if (r.cursor >= r.length) {
        setPlaying(false);
        return;
      }
      r.onSet(r.cursor + 1);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [playing, disabled, intervalMs]);
  useEffect(() => {
    if (cursor >= length || locked) setPlaying(false);
  }, [cursor, length, locked]);

  if (locked) {
    return (
      <div className="replay replay--locked" data-testid={testId}>
        <span className="replay__caption faint">{locked}</span>
      </div>
    );
  }
  return (
    <div className="replay" data-testid={testId}>
      <div className="replay__buttons">
        <Button size="sm" variant="quiet" disabled={disabled || cursor === 0} onClick={() => onSet(0)} data-testid={`${testId}-start`} title="回到开头">
          ⏮
        </Button>
        <Button size="sm" variant="quiet" disabled={disabled || cursor === 0} onClick={() => onSet(cursor - 1)} data-testid={`${testId}-back`} title="后退一步">
          ◀
        </Button>
        <Button size="sm" disabled={disabled || cursor >= length} onClick={() => setPlaying((p) => !p)} data-testid={`${testId}-play`}>
          {playing ? '暂停' : '播放'}
        </Button>
        <Button size="sm" variant="quiet" disabled={disabled || cursor >= length} onClick={() => onSet(cursor + 1)} data-testid={`${testId}-step`} title="前进一步">
          ▶
        </Button>
        <Button size="sm" variant="quiet" disabled={disabled || cursor >= length} onClick={() => onSet(length)} data-testid={`${testId}-end`} title="跳到结尾">
          ⏭
        </Button>
        <span className="replay__count mono faint">
          {cursor} / {length}
        </span>
      </div>
      <p className="replay__caption" aria-live="polite">
        {caption}
      </p>
    </div>
  );
}
