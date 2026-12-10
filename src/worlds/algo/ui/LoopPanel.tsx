import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { loopSource } from '../engine/loops.ts';
import { caseTrace, LOOP_CASES, LOOP_QUESTIONS, loopUnlocked, type LoopAction, type LoopState } from '../levels/loopRuntime.ts';
import { QuizList } from './QuizList.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

/** A01 dock: choose a loop, read it, predict how often its body runs, then walk the flowchart. */
export function LoopPanel({ state, dispatch, autoPlaying }: LevelViewProps<LoopState, LoopAction>) {
  const c = LOOP_CASES[state.caseIndex];
  const trace = caseTrace(state.caseIndex);
  const unlocked = loopUnlocked(state);
  const ev = state.cursor > 0 ? trace.events[state.cursor - 1] : null;
  const src = loopSource(c.program);
  const node = ev && ev.kind === 'node' ? ev.node : null;
  const lineOf = (k: number) =>
    node === 'init' ? k === 0 : node === 'test' ? (c.program.kind === 'while' ? k === 1 : k === 3) : node === 'body' ? k === 2 : false;
  const runaway = !trace.result.halted && state.cursor >= trace.events.length;
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel
        className="ad__main"
        title={
          <Segmented
            aria-label="选择循环"
            value={state.caseIndex}
            onChange={(index) => !autoPlaying && dispatch({ type: 'case', index })}
            options={LOOP_CASES.map((x, k) => ({ value: k, label: `第 ${k + 1} 段`, testId: `loop-case-${k}` }))}
          />
        }
        actions={<span className="faint">{c.note}</span>}
      >
        <div className="ad__col">
          <pre className="acode" data-testid="loop-source">
            {src.map((s, k) => (
              <span key={k} className="acode__line" data-on={lineOf(k) ? 'true' : undefined}>
                {s}
              </span>
            ))}
          </pre>
          <Replay
            cursor={unlocked ? state.cursor : 0}
            length={trace.events.length}
            onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
            caption={runaway ? `已经转了 ${trace.result.bodyRuns} 圈，Count 永远跳过 ${c.program.limit}：这是死循环。` : ev ? ev.note : '点「播放」让小球沿着流程图走一步。'}
            disabled={autoPlaying}
            locked={unlocked ? undefined : '先在右边预测这一段循环体执行几次，确认后才能运行。'}
            intervalMs={520}
            testId="loop-replay"
          />
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再验证">
        <QuizList
          questions={LOOP_QUESTIONS}
          quiz={state.quiz}
          dispatch={dispatch}
          disabled={autoPlaying}
          active={c.id}
          onFocus={(id) => !autoPlaying && dispatch({ type: 'case', index: LOOP_CASES.findIndex((x) => x.id === id) })}
        />
      </ChipPanel>
    </div>
  );
}
