import { Fragment } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { isRevealed } from '../levels/quiz.ts';
import { PREDICT_PASS, SORT_QUESTIONS, passBlocked, sortFinished, sortPasses, trialPasses, type SortAction, type SortState } from '../levels/sortRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import './algo.css';

export function SortPanel({ state, dispatch, autoPlaying }: LevelViewProps<SortState, SortAction>) {
  const done = sortFinished(state);
  const blocked = passBlocked(state);
  const p = state.pass;
  const canPlay = !done && !blocked && !autoPlaying;
  return (
    <ChipPanel className="ad" aria-label="插入排序：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <span className="faint mono">
          第 {Math.min(p, sortPasses().length)} / {sortPasses().length} 趟
        </span>
        <div className="atape" data-testid="sort-row">
          {state.array.map((v, k) => (
            <Fragment key={v}>
              {canPlay && k <= p ? (
                <button type="button" className="atape__cell atape__gap" data-tone={state.wrong === k ? 'coral' : undefined} aria-label={`插到第 ${k + 1} 个位置`} data-testid={`sort-gap-${k}`} onClick={() => dispatch({ type: 'insert', at: k })}>
                  ↓
                </button>
              ) : null}
              <span className="atape__cell" data-tone={done ? 'green' : k === p ? 'gold' : k < p ? 'cyan' : 'dim'}>
                {v}
              </span>
            </Fragment>
          ))}
        </div>
        <p className="ad__status" data-tone={done ? 'ok' : state.wrong !== null ? 'bad' : blocked ? 'gold' : undefined} data-testid="sort-status">
          {done
            ? '全部排好了。'
            : blocked
              ? `先猜第 ${PREDICT_PASS} 趟结束后的样子，再动手。`
              : state.wrong !== null
                ? `第 ${state.wrong + 1} 个位置不对：从右往左看，比 ${state.array[p]} 大的都要往后挪。`
                : `把 ${state.array[p]} 插进左边排好的部分，点它该去的箭头。`}
        </p>
        {done && isRevealed(state.quiz, 'worst') ? (
          <span className="ad__field">
            换个开局
            <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="trial-sorted" onClick={() => dispatch({ type: 'trial', kind: 'sorted' })}>
              已排好
            </Button>
            <Button size="sm" variant="quiet" disabled={autoPlaying} data-testid="trial-reversed" onClick={() => dispatch({ type: 'trial', kind: 'reversed' })}>
              倒过来
            </Button>
            {state.trial ? <span data-testid="trial-count">比较 {trialPasses(state.trial.kind)[state.trial.done - 1]?.comparisons ?? 0} 次</span> : null}
          </span>
        ) : null}
      </div>
      <QuizBar questions={SORT_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
    </ChipPanel>
  );
}
