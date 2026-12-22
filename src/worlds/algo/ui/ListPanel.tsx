import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { hex, readNode, traverseTrace } from '../engine/linkedList.ts';
import { LIST_QUESTIONS, NODE_ADDRESSES, TARGET_NAMES, listEvents, traversalUnlocked, type ListAction, type ListState } from '../levels/listRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import { Replay } from './Replay.tsx';
import './algo.css';

function PointerSelect({ value, onChange, disabled, testId, label }: { value: number | null; onChange: (v: number | null) => void; disabled?: boolean; testId: string; label: string }) {
  return (
    <select value={value === null ? 'NIL' : String(value)} disabled={disabled} aria-label={label} data-testid={testId} onChange={(e) => onChange(e.target.value === 'NIL' ? null : Number(e.target.value))}>
      <option value="NIL">NIL</option>
      {NODE_ADDRESSES.map((a) => (
        <option key={a} value={String(a)}>
          {hex(a)}
        </option>
      ))}
    </select>
  );
}

/** The memory table: every pointer cell can be rewritten here. */
export function ListPanel({ state, dispatch, autoPlaying }: LevelViewProps<ListState, ListAction>) {
  const unlocked = traversalUnlocked(state);
  const events = listEvents(state.mem);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  const { names, ok } = traverseTrace(state.mem).result;
  return (
    <ChipPanel className="ad ad--tight" aria-label="链表：精确控制" data-testid="algo-panel">
      <div className="ad__row" role="group" aria-label="指针单元" data-testid="list-table">
        <label className="ad__field">
          头指针
          <PointerSelect value={state.mem.head} disabled={autoPlaying || !unlocked} testId="list-head" label="头指针" onChange={(v) => dispatch({ type: 'head', value: v })} />
        </label>
        {NODE_ADDRESSES.map((a) => {
          const n = readNode(state.mem, a)!;
          return (
            <label key={a} className="ad__field">
              {n.name}
              <PointerSelect value={n.next as number | null} disabled={autoPlaying || !unlocked} testId={`list-ptr-${hex(a + 1)}`} label={`${n.name} 的下一个指针（地址 ${hex(a + 1)}）`} onChange={(v) => dispatch({ type: 'write', address: a + 1, value: v })} />
            </label>
          );
        })}
        <Button size="sm" variant="quiet" data-testid="list-undo" disabled={autoPlaying || !state.undo.length} onClick={() => dispatch({ type: 'undo' })}>
          撤销接线
        </Button>
        {unlocked ? (
          <p className="ad__status" data-tone={!ok ? 'bad' : names.join() === TARGET_NAMES.join() ? 'ok' : undefined}>
            读到 {names.join(' → ') || '（空）'}
            {!ok && '（绕成圈了）'}
          </p>
        ) : null}
        <Replay
          cursor={unlocked ? state.cursor : 0}
          length={events.length}
          onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
          caption={ev?.kind === 'visit' ? `看到 ${ev.name}` : ev ? '到头了' : ''}
          disabled={autoPlaying}
          locked={unlocked ? undefined : '读到什么？先猜经过的地址。盖章后揭晓，也才能改接线。'}
          intervalMs={800}
          testId="list-replay"
        />
      </div>
      <QuizBar questions={LIST_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
    </ChipPanel>
  );
}
