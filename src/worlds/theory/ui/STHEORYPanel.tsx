import { useCallback } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { PRESETS, TAPE_MAX, sandboxRun, type Preset, type SandboxAction, type SandboxState } from '../levels/STHEORY.runtime.ts';
import { describeRule, machineOf, symbolText } from '../levels/tmTable.ts';
import { RunControls, TmTableEditor, usePlayback } from './TmKit.tsx';
import './theory.css';

const PRESET_LABEL: Record<Preset, string> = { addOne: '教材的加一机', invert: '取反机', empty: '空白表' };

function stopText(stop: string, steps: number): string {
  if (stop === 'halt') return `从头到尾一共 ${steps} 步，然后停机`;
  if (stop === 'stuck') return `从头走 ${steps} 步就卡住：那时的状态读到的符号没有规则`;
  return `跑了 ${steps} 步还没停。也许停不下来，也许再多跑一会儿就停了`;
}

export function STHEORYPanel({ state, dispatch, autoPlaying }: LevelViewProps<SandboxState, SandboxAction>) {
  const run = sandboxRun(state);
  const last = run.frames.length - 1;
  const step = Math.min(state.step, last);
  const frame = run.frames[step];
  const from = step > 0 ? run.frames[step - 1] : null;
  const fired = from && from.rule !== null ? machineOf(state.table).rules[from.rule] : null;
  const tick = useCallback(() => dispatch({ type: 'step' }), [dispatch]);
  usePlayback(state.playing, tick);

  return (
    <div className="th-ws" data-testid="theory-panel">
      <ChipPanel className="th-ws__main" title="图灵机沙盒" actions={<span className="faint">字母表 0 1 * X Y ␣</span>}>
        <div className="th-row">
          {PRESETS.map((p) => (
            <Button key={p} size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'preset', preset: p })} data-testid={`s-theory-preset-${p}`}>
              {PRESET_LABEL[p]}
            </Button>
          ))}
        </div>
        <label className="th-row">
          <span className="th-kv__k">纸带</span>
          <input
            className="th-input mono"
            value={state.tape}
            maxLength={TAPE_MAX}
            disabled={autoPlaying}
            aria-label="纸带内容"
            data-testid="s-theory-tape"
            onChange={(e) => dispatch({ type: 'tape', text: e.target.value })}
          />
        </label>
        <div className="th-row" role="group" aria-label="读写头起点">
          <span className="th-kv__k">读写头起点</span>
          <div className="th-cases">
            {[...state.tape].map((c, i) => (
              <button
                key={i}
                type="button"
                className="th-case mono"
                aria-pressed={state.head === i}
                disabled={autoPlaying}
                data-testid={`s-theory-head-${i}`}
                onClick={() => dispatch({ type: 'head', head: i })}
              >
                {symbolText(c)}
              </button>
            ))}
          </div>
        </div>
        <TmTableEditor
          table={state.table}
          dispatch={dispatch}
          disabled={autoPlaying}
          active={fired ? { state: fired.state, read: fired.read } : null}
          currentState={frame.state}
          suggestions={['SCAN', 'BACK', 'MARK']}
          testId="s-theory-table"
        />
      </ChipPanel>
      <ChipPanel className="th-ws__foot">
        <RunControls step={step} last={last} playing={state.playing} disabled={autoPlaying} onAction={(type) => dispatch({ type })} testId="s-theory-run" />
        <p className="th-note" data-testid="s-theory-status">
          {fired ? `上一步：${describeRule(fired)}。` : '还没开始。'}
          {stopText(run.stop, run.steps)}。
        </p>
      </ChipPanel>
    </div>
  );
}
