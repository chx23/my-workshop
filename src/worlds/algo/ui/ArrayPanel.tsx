import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { formulaText, type MajorOrder } from '../engine/arrays.ts';
import { ARRAY_QUESTIONS, COLS, ROWS, specOf, unfoldEvents, unfoldUnlocked, type ArrayAction, type ArrayState } from '../levels/arrayRuntime.ts';
import { QuizList } from './QuizList.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

/** DS01 dock: order switch, unfolding replay and the address formula for the picked entry. */
export function ArrayPanel({ state, dispatch, autoPlaying }: LevelViewProps<ArrayState, ArrayAction>) {
  const unlocked = unfoldUnlocked(state);
  const events = unfoldEvents(state.order);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  const p = state.picked;
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel
        className="ad__main"
        title={
          <Segmented
            aria-label="存放顺序"
            value={state.order}
            onChange={(order) => !autoPlaying && dispatch({ type: 'order', order: order as MajorOrder })}
            options={[
              { value: 'row', label: '行优先', testId: 'array-order-row' },
              { value: 'column', label: '列优先', testId: 'array-order-column' },
            ]}
          />
        }
        actions={<span className="faint">{ROWS} 行 × {COLS} 列，A[1,1] 在 100</span>}
      >
        <div className="ad__col">
          <p className="ad__status" data-testid="array-formula">
            {state.order === 'row' ? '行优先：地址 = x + c × (i − 1) + (j − 1)' : '列优先：地址 = x + r × (j − 1) + (i − 1)'}
          </p>
          <p className="ad__status" data-tone="gold">
            {p ? (unlocked ? `A[${p.i},${p.j}]：${formulaText(specOf(state.order), p.i, p.j)}` : `A[${p.i},${p.j}]：先确认预测，再看代入公式的结果`) : '点舞台上的任意一格，看它的地址怎么算。'}
          </p>
          <Replay
            cursor={unlocked ? state.cursor : 0}
            length={events.length}
            onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
            caption={ev ? ev.note : '点「播放」把数组一格格展开进内存。'}
            disabled={autoPlaying}
            locked={unlocked ? undefined : `先在右边预测${state.order === 'row' ? '行' : '列'}优先的地址并确认，才能展开。`}
            intervalMs={360}
            testId="array-replay"
          />
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再展开">
        <QuizList questions={ARRAY_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
