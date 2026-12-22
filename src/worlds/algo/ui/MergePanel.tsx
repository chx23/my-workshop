import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { MERGE_QUESTIONS, mergeDone, mergeOpen, mergeRun, pointers, type MergeAction, type MergeState } from '../levels/mergeRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import './algo.css';

/** Which file's front record goes to the output next. */
export function MergePanel({ state, dispatch, autoPlaying }: LevelViewProps<MergeState, MergeAction>) {
  const { files, takes } = mergeRun(state);
  const read = pointers(takes.map((t) => t.from));
  const open = mergeOpen(state);
  const done = mergeDone(state);
  return (
    <ChipPanel className="ad" aria-label="合并：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        {([0, 1] as const).map((f) => (
          <span key={f} className="ad__field">
            <Button size="sm" disabled={!open || done || autoPlaying} data-testid={`merge-take-${f}`} onClick={() => dispatch({ type: 'take', from: f })}>
              取文件 {f + 1}
            </Button>
            <span className="mono">{files[f].slice(read[f]).join(' ') || '读完了'}</span>
          </span>
        ))}
        <span className="mono" data-testid="merge-output">
          输出 {takes.map((t) => t.key).join(' ') || '无'}
        </span>
        <Button size="sm" variant="quiet" aria-pressed={state.trial !== null} disabled={!done || autoPlaying} data-testid="merge-mix" onClick={() => dispatch({ type: 'mix', on: state.trial === null })}>
          打乱文件 1
        </Button>
        {!open || state.wrong !== null ? (
          <p className="ad__status" data-tone={open ? 'bad' : undefined}>
            {!open ? '先猜要比几次，盖章后才能合并。' : read[state.wrong!] >= files[state.wrong!].length ? `文件 ${state.wrong! + 1} 已经读完了。` : `文件 ${state.wrong! + 1} 最前面那条比较大，要先放小的。`}
          </p>
        ) : null}
      </div>
      <QuizBar questions={MERGE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
    </ChipPanel>
  );
}
