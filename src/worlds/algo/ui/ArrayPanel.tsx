import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { formulaText, type MajorOrder } from '../engine/arrays.ts';
import { ARRAY_QUESTIONS, COLS, ROWS, specOf, unfoldEvents, unfoldUnlocked, type ArrayAction, type ArrayState } from '../levels/arrayRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

const upTo = (n: number) => Array.from({ length: n }, (_, k) => k + 1);

export function ArrayPanel({ state, dispatch, autoPlaying }: LevelViewProps<ArrayState, ArrayAction>) {
  const unlocked = unfoldUnlocked(state);
  const events = unfoldEvents(state.order);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  const p = state.picked ?? { i: 3, j: 4 };
  const pick = (i: number, j: number) => dispatch({ type: 'pick', i, j });
  return (
    <ChipPanel className="ad" aria-label="二维数组：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <Segmented
          aria-label="存放顺序"
          value={state.order}
          onChange={(order) => !autoPlaying && dispatch({ type: 'order', order: order as MajorOrder })}
          options={[
            { value: 'row', label: '行优先', testId: 'array-order-row' },
            { value: 'column', label: '列优先', testId: 'array-order-column' },
          ]}
        />
        <label className="ad__field">
          行
          <select value={p.i} disabled={autoPlaying} data-testid="array-row" onChange={(e) => pick(Number(e.target.value), p.j)}>
            {upTo(ROWS).map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
        <label className="ad__field">
          列
          <select value={p.j} disabled={autoPlaying} data-testid="array-column" onChange={(e) => pick(p.i, Number(e.target.value))}>
            {upTo(COLS).map((j) => (
              <option key={j}>{j}</option>
            ))}
          </select>
        </label>
        <span className="mono" data-testid="array-formula">
          A[{p.i},{p.j}]：{unlocked ? formulaText(specOf(state.order), p.i, p.j) : '先猜，盖章后才算给你看'}
        </span>
        <Replay
          cursor={unlocked ? state.cursor : 0}
          length={events.length}
          onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
          caption={ev ? ev.note : '一格一格排进内存。'}
          disabled={autoPlaying}
          locked={unlocked ? undefined : `先猜${state.order === 'row' ? '行' : '列'}优先时的地址，盖章后才能排。`}
          intervalMs={360}
          testId="array-replay"
        />
      </div>
      <QuizBar questions={ARRAY_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} onOpen={(id) => !autoPlaying && dispatch({ type: 'order', order: id === 'column' ? 'column' : 'row' })} />
    </ChipPanel>
  );
}
