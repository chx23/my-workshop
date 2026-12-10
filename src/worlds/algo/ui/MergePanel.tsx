import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { FILE_A, FILE_B, MERGE_QUESTIONS, mergeDone, mergeOpen, mergeTakes, pointers, type MergeAction, type MergeState } from '../levels/mergeRuntime.ts';
import { QuizList } from './QuizList.tsx';
import './algo.css';

/** FS01 dock: pick which file's current record goes to the output next. */
export function MergePanel({ state, dispatch, autoPlaying }: LevelViewProps<MergeState, MergeAction>) {
  const [pa, pb] = pointers(state.takes);
  const open = mergeOpen(state);
  const done = mergeDone(state);
  const takes = mergeTakes().slice(0, state.takes.length);
  const tape = (keys: readonly number[], p: number) => (
    <>
      {keys.map((k, i) => (
        <span key={k} className="atape__cell" data-tone={i < p ? 'dim' : i === p ? 'gold' : undefined}>
          {k}
        </span>
      ))}
    </>
  );
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel className="ad__main" title="一趟合并" actions={<span className="faint mono">已输出 {state.takes.length} / {FILE_A.length + FILE_B.length}</span>}>
        <div className="ad__col">
          <div className="atape">
            <Button size="sm" disabled={!open || done || autoPlaying} data-testid="merge-take-0" onClick={() => dispatch({ type: 'take', from: 0 })}>
              取文件 1
            </Button>
            {tape(FILE_A, pa)}
          </div>
          <div className="atape">
            <Button size="sm" disabled={!open || done || autoPlaying} data-testid="merge-take-1" onClick={() => dispatch({ type: 'take', from: 1 })}>
              取文件 2
            </Button>
            {tape(FILE_B, pb)}
          </div>
          <div className="atape" data-testid="merge-output">
            <span className="faint">输出</span>
            {takes.map((t) => (
              <span key={`${t.from}:${t.key}`} className="atape__cell" data-tone={done ? 'green' : 'cyan'}>
                {t.key}
              </span>
            ))}
          </div>
          <p className="ad__status" data-tone={state.wrong !== null ? 'bad' : done ? 'ok' : undefined}>
            {!open
              ? '先在右边预测比较次数并确认，再开始合并。'
              : done
                ? '两个文件各读了一遍，输出已经有序。'
                : state.wrong !== null
                  ? `取文件 ${state.wrong + 1} 不对：${(state.wrong === 0 ? pa >= FILE_A.length : pb >= FILE_B.length) ? '这个文件已经读完了' : '它当前的记录不是两者中较小的'}。`
                  : '金色是两个读头下的当前记录：把小的那条写进输出。'}
          </p>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再合并">
        <QuizList questions={MERGE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
