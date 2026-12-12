import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { hex, readNode, traverseTrace } from '../engine/linkedList.ts';
import { LIST_QUESTIONS, listEvents, NODE_ADDRESSES, TARGET_NAMES, traversalUnlocked, type ListAction, type ListState } from '../levels/listRuntime.ts';
import { QuizList } from './QuizList.tsx';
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

/** DS02 dock: the memory table (pointer cells are editable) and the traversal replay. */
export function ListPanel({ state, dispatch, autoPlaying }: LevelViewProps<ListState, ListAction>) {
  const unlocked = traversalUnlocked(state);
  const events = listEvents(state.mem);
  const ev = state.cursor > 0 ? events[state.cursor - 1] : null;
  const { names, ok } = traverseTrace(state.mem).result;
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel className="ad__main" title="内存" actions={<span className="faint">目标：{TARGET_NAMES.join(' → ')}</span>}>
        <div className="ad__col">
          <div className="ad__row" style={{ alignItems: 'flex-start', gap: 16 }}>
            <table className="atable" data-testid="list-table">
              <thead>
                <tr>
                  <th>地址</th>
                  <th style={{ textAlign: 'left' }}>名字</th>
                  <th>指针单元</th>
                  <th>指向</th>
                </tr>
              </thead>
              <tbody>
                {NODE_ADDRESSES.map((a) => {
                  const n = readNode(state.mem, a)!;
                  return (
                    <tr key={a}>
                      <td>{hex(a)}</td>
                      <td style={{ textAlign: 'left', fontFamily: 'var(--font-ui)' }}>{n.name}</td>
                      <td>{hex(a + 1)}</td>
                      <td>
                        <PointerSelect value={n.next as number | null} disabled={autoPlaying} testId={`list-ptr-${hex(a + 1)}`} label={`${n.name} 的下一个指针（地址 ${hex(a + 1)}）`} onChange={(v) => dispatch({ type: 'write', address: a + 1, value: v })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="ad__col" style={{ flex: 1, minWidth: 0 }}>
              <div className="ad__row">
                头指针 <PointerSelect value={state.mem.head} disabled={autoPlaying} testId="list-head" label="头指针" onChange={(v) => dispatch({ type: 'head', value: v })} />
                <Button size="sm" variant="quiet" data-testid="list-undo" disabled={autoPlaying || !state.undo.length} onClick={() => dispatch({type: 'undo'})}>撤销接线</Button>
              </div>
              <p className="faint">把青色指针或金色头指针拖到名字或 NIL。撤销保留写入次数。</p>
              <p className="ad__status" data-tone={ok && names.join() === TARGET_NAMES.join() ? 'ok' : undefined}>
                现在读到：{names.join(' → ') || '（空）'}{!ok && '（遇到环）'}
              </p>
              <Replay
                cursor={unlocked ? state.cursor : 0}
                length={events.length}
                onSet={(cursor) => dispatch({ type: 'cursor', cursor })}
                caption={ev ? ev.note : '点「播放」顺着指针走一遍。'}
                disabled={autoPlaying}
                locked={unlocked ? undefined : '先预测经过的地址并确认，才能顺着指针走。'}
                intervalMs={800}
                testId="list-replay"
              />
            </div>
          </div>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先预测，再动手">
        <QuizList questions={LIST_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
