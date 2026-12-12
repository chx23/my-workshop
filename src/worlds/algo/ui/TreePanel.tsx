import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { slotProblems, type TraversalOrder } from '../engine/tree.ts';
import { LABELS, ORDER_NAME, SLOT_COUNT, TREE_QUESTIONS, traversalOpen, treeEvents, type TreeAction, type TreeState } from '../levels/treeRuntime.ts';
import { QuizList } from './QuizList.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

/** DS04 dock: node palette, the 15 array cells, and the traversal replay. */
export function TreePanel({ state, dispatch, autoPlaying }: LevelViewProps<TreeState, TreeAction>) {
  const problems = slotProblems(state.slots);
  const open = traversalOpen(state);
  const events = treeEvents(state.order);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  const placed = new Set(state.slots.filter(Boolean));
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel className="ad__main" title="数组存树" actions={<span className="faint">父 ⌊i/2⌋，孩子 2i、2i+1</span>}>
        <div className="ad__col">
          <div className="atape" role="group" aria-label="节点">
            <span className="faint">节点</span>
            {LABELS.map((l) => (
              <button key={l} type="button" className="atape__cell" data-tone={state.selected === l ? 'cyan' : placed.has(l) ? 'dim' : undefined} disabled={autoPlaying} data-testid={`tree-node-${l}`} onClick={() => dispatch({ type: 'select', label: l })}>
                {l}
              </button>
            ))}
          </div>
          <div className="atape" role="group" aria-label="数组">
            <span className="faint">格子</span>
            {Array.from({ length: SLOT_COUNT }, (_, k) => {
              const i = k + 1;
              const l = state.slots[i];
              return (
                <button
                  key={i}
                  type="button"
                  className="atape__cell"
                  data-tone={l ? 'green' : undefined}
                  disabled={autoPlaying}
                  title={state.selected ? `把 ${state.selected} 放进第 ${i} 格` : l ? `清空第 ${i} 格` : `第 ${i} 格`}
                  data-testid={`tree-slot-${i}`}
                  onClick={() => dispatch(state.selected ? { type: 'place', index: i } : { type: 'clear', index: i })}
                >
                  <span className="faint" style={{ fontSize: "var(--t-xs)" }}>{i}</span> {l ?? '·'}
                </button>
              );
            })}
          </div>
          {problems.length ? <p className="ad__status" data-tone="bad">{problems[0]}</p> : null}
          <div className="ad__row">
            <Segmented
              aria-label="遍历顺序"
              value={state.order}
              onChange={(o) => !autoPlaying && dispatch({ type: 'order', order: o as TraversalOrder })}
              options={(['pre', 'in', 'post'] as const).map((o) => ({ value: o, label: ORDER_NAME[o], testId: `tree-order-${o}` }))}
            />
          </div>
          <Replay
            cursor={open ? state.cursor : 0}
            length={events.length}
            onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
            caption={ev && ev.kind === 'tvisit' ? `${ev.note}：${ev.order.join(' ')}` : '点「播放」按这个顺序走一遍树。'}
            disabled={autoPlaying}
            locked={open ? undefined : `先预测${ORDER_NAME[state.order]}遍历的结果并确认。`}
            intervalMs={550}
            testId="tree-replay"
          />
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再遍历">
        <QuizList questions={TREE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
