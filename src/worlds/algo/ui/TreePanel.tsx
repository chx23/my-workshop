import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { slotProblems, type TraversalOrder } from '../engine/tree.ts';
import { LABELS, ORDER_NAME, SLOT_COUNT, TREE_QUESTIONS, traversalOpen, treeEvents, type TreeAction, type TreeState } from '../levels/treeRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

const ORDERS: readonly TraversalOrder[] = ['pre', 'in', 'post'];

export function TreePanel({ state, dispatch, autoPlaying }: LevelViewProps<TreeState, TreeAction>) {
  const problems = slotProblems(state.slots);
  const open = traversalOpen(state);
  const events = treeEvents(state.order);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  const placed = new Set(state.slots.filter(Boolean));
  const turn = (o: string) => !autoPlaying && ORDERS.includes(o as TraversalOrder) && dispatch({ type: 'order', order: o as TraversalOrder });
  return (
    <ChipPanel className="ad ad--tight" aria-label="数组存树：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <div className="atape" role="group" aria-label="节点">
          {LABELS.map((l) => (
            <button key={l} type="button" className="atape__cell" data-tone={state.selected === l ? 'cyan' : placed.has(l) ? 'dim' : undefined} aria-pressed={state.selected === l} disabled={autoPlaying} data-testid={`tree-node-${l}`} onClick={() => dispatch({ type: 'select', label: l })}>
              {l}
            </button>
          ))}
        </div>
        <span className="faint">放进</span>
        <div className="atape" role="group" aria-label="数组">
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
                <span className="faint">{i}</span>
                {l ? ` ${l}` : ''}
              </button>
            );
          })}
        </div>
        <Segmented aria-label="遍历顺序" value={state.order} onChange={turn} options={ORDERS.map((o) => ({ value: o, label: ORDER_NAME[o], testId: `tree-order-${o}` }))} />
        <Replay
          cursor={open ? state.cursor : 0}
          length={events.length}
          onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
          caption={ev && ev.kind === 'tvisit' ? ev.order.join(' ') : ''}
          disabled={autoPlaying}
          locked={open ? undefined : problems[0] ?? `先猜${ORDER_NAME[state.order]}，盖章后才能走`}
          intervalMs={550}
          testId="tree-replay"
        />
      </div>
      <QuizBar questions={TREE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} onOpen={turn} />
    </ChipPanel>
  );
}
