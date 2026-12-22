import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { toBits } from '../engine/integers.ts';
import { focusRound } from '../levels/common.ts';
import { D01_BITS, D01_TARGETS, patternValue, type D01Action, type D01State } from '../levels/D01.runtime.ts';
import { BitToggles, BitsStrip, Readout, RoundPicker } from './BitsKit.tsx';

export function D01Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D01State, D01Action>) {
  const value = patternValue(state.pattern);
  const target = D01_TARGETS[state.target];
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const diff = target - value;
  return (
    <BitsStrip label="八个开关：精确控制" testId="bits-panel">
      <div className="bk-row">
        <RoundPicker
          testId="d01-targets"
          value={state.target}
          disabled={autoPlaying}
          onChange={(index) => dispatch({ type: 'selectTarget', index })}
          rounds={D01_TARGETS.map((t, i) => ({ label: `拼出 ${t}`, state: failed === i ? 'fail' : state.answers[i] !== null ? 'done' : 'todo' }))}
        />
        <BitToggles testId="d01-bits" pattern={state.pattern} bits={D01_BITS} disabled={autoPlaying} onToggle={(bit) => dispatch({ type: 'toggle', bit })} />
        <Readout label="十进制" tone={diff === 0 ? 'green' : 'gold'} testId="d01-value">
          {value}
        </Readout>
        <Readout label="十六进制" tone="dim">
          0x{value.toString(16).toUpperCase().padStart(2, '0')}
        </Readout>
        <p className="bk-note" data-tone={diff === 0 ? 'green' : undefined} data-testid="d01-hint">
          {state.wrapped ? '255 + 1：第九位没地方放，回到 0' : diff === 0 ? `对上了：${toBits(state.pattern, D01_BITS)} 就是 ${target}` : diff > 0 ? `还差 ${diff}` : `多了 ${-diff}`}
        </p>
        <span className="bk-spacer" />
        <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'addOne' })} data-testid="d01-add">
          加 1
        </Button>
        <Button size="sm" variant="quiet" disabled={autoPlaying || state.pattern === 0} onClick={() => dispatch({ type: 'clear' })} data-testid="d01-clear">
          全部拨回 0
        </Button>
        <Button size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'lock' })} data-testid="d01-lock">
          记下这个数
        </Button>
      </div>
    </BitsStrip>
  );
}
