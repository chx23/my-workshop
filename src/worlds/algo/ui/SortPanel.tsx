import { Fragment } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel } from '../../../platform/ui/kit.tsx';
import { passBlocked, PREDICT_PASS, sortFinished, sortPasses, SORT_QUESTIONS, type SortAction, type SortState } from '../levels/sortRuntime.ts';
import { QuizList } from './QuizList.tsx';
import './algo.css';

/** A03 dock: the row of numbers with clickable gaps in the sorted prefix. */
export function SortPanel({ state, dispatch, autoPlaying }: LevelViewProps<SortState, SortAction>) {
  const done = sortFinished(state);
  const blocked = passBlocked(state);
  const p = state.pass;
  const canPlay = !done && !blocked && !autoPlaying;
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel className="ad__main" title="插入排序" actions={<span className="faint mono">第 {Math.min(p, sortPasses().length)} / {sortPasses().length} 趟</span>}>
        <div className="ad__col">
          <div className="atape" data-testid="sort-row">
            {state.array.map((v, k) => (
              <Fragment key={v}>
                {canPlay && k <= p ? (
                  <button type="button" className="atape__cell" data-tone={state.wrong === k ? 'coral' : undefined} style={{ minWidth: 18, padding: '2px 4px' }} title={`插到第 ${k + 1} 个位置`} data-testid={`sort-gap-${k}`} onClick={() => dispatch({ type: 'insert', at: k })}>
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
                ? `第 ${PREDICT_PASS} 趟之前：先在右边预测这一趟结束后的样子，确认后才能继续。`
                : state.wrong !== null
                  ? `插到第 ${state.wrong + 1} 个位置不对：从右往左看，比 ${state.array[p]} 大的都要往后挪。`
                  : `第 ${p} 趟：把金色的 ${state.array[p]} 插进左边蓝色的有序部分，点它该去的那个 ↓。`}
          </p>
          <p className="ad__hint">课件的写法是一路“比较、交换”往左走；这里一次插到位，结果完全一样。</p>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再验证">
        <QuizList questions={SORT_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
