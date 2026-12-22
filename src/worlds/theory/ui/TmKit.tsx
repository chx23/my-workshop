import { useEffect, useState, type ReactNode } from 'react';
import { Button, ChipPanel, Segmented } from '../../../platform/ui/kit.tsx';
import { ANY, BLANK, type Move, type TmRule } from '../engine/turing.ts';
import { HALT, MAX_STATES, MOVES, START, normalizeStateName, ruleAt, symbolText, type TmTable, type TmTableAction } from '../levels/tmTable.ts';
import './theory.css';

const MOVE_TEXT: Record<Move, string> = { L: '左移', R: '右移', N: '不动' };

/** The slim strip under a scene: the same controls, for the keyboard and for exact entry. */
export function Strip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ChipPanel className="th-dock th-strip" bodyClassName="th-dock__body" aria-label={label} data-testid="theory-panel">
      {children}
    </ChipPanel>
  );
}

/** Pills to choose a tape, a map or a job, each with a dot for how it stands. */
export function CasePicker({ label, cases, value, onPick, disabled, testId }: {
  label: string;
  cases: readonly { readonly text: ReactNode; readonly state?: 'pass' | 'fail'; readonly title?: string }[];
  value: number;
  onPick: (i: number) => void;
  disabled?: boolean;
  testId: string;
}) {
  return (
    <div className="th-cases" role="group" aria-label={label}>
      {cases.map((c, i) => (
        <button key={i} type="button" className="th-case mono" aria-pressed={value === i} data-state={c.state} title={c.title} disabled={disabled} data-testid={`${testId}-${i}`} onClick={() => onPick(i)}>
          <span className="th-case__dot" aria-hidden />
          {c.text}
        </button>
      ))}
    </div>
  );
}

/** Dispatches `step` on a timer while `playing` is set. */
export function usePlayback(playing: boolean, step: () => void, intervalMs = 620): void {
  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(step, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, step, intervalMs]);
}

export interface RunControlsProps {
  readonly step: number;
  readonly last: number;
  readonly playing: boolean;
  readonly disabled?: boolean;
  readonly onAction: (a: 'reset' | 'back' | 'step' | 'play' | 'pause' | 'toEnd') => void;
  readonly testId: string;
  readonly unit?: string;
}

export function RunControls({ step, last, playing, disabled, onAction, testId, unit = '步' }: RunControlsProps) {
  return (
    <div className="th-run" data-testid={testId}>
      <Button size="sm" variant="quiet" disabled={disabled || step === 0} onClick={() => onAction('reset')} data-testid={`${testId}-reset`}>
        回到开头
      </Button>
      <Button size="sm" variant="quiet" disabled={disabled || step === 0} onClick={() => onAction('back')} data-testid={`${testId}-back`}>
        上一步
      </Button>
      <Button size="sm" disabled={disabled || step >= last} onClick={() => onAction('step')} data-testid={`${testId}-step`}>
        执行一步
      </Button>
      <Button size="sm" disabled={disabled || (last === 0 && !playing)} onClick={() => onAction(playing ? 'pause' : 'play')} data-testid={`${testId}-play`}>
        {playing ? '暂停' : '连续运行'}
      </Button>
      <Button size="sm" variant="quiet" disabled={disabled || step >= last} onClick={() => onAction('toEnd')} data-testid={`${testId}-end`}>
        跑到底
      </Button>
      <span className="th-run__count mono" data-testid={`${testId}-count`}>
        {step} / {last} {unit}
      </span>
    </div>
  );
}

/** Read-only rule list in the layout of Brookshear Figure 12.3. */
export function TmRuleList({ rules, active, testId }: { rules: readonly TmRule[]; active: number | null; testId: string }) {
  const sym = (s: string) => (s === ANY ? '任意' : symbolText(s));
  return (
    <table className="th-rules" data-testid={testId}>
      <thead>
        <tr>
          <th>当前状态</th>
          <th>读到</th>
          <th>写入</th>
          <th>移动</th>
          <th>进入状态</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((r, i) => (
          <tr key={i} data-active={i === active ? 'true' : undefined}>
            <td className="mono">{r.state}</td>
            <td className="mono">{sym(r.read)}</td>
            <td className="mono">{sym(r.write)}</td>
            <td>{MOVE_TEXT[r.move]}</td>
            <td className="mono">{r.next}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface TmTableEditorProps {
  readonly table: TmTable;
  readonly dispatch: (a: TmTableAction) => void;
  readonly disabled?: boolean;
  /** (state, read) of the rule that fired last, highlighted in the grid. */
  readonly active?: { readonly state: string; readonly read: string } | null;
  readonly currentState?: string;
  readonly testId: string;
  readonly suggestions?: readonly string[];
  /** Lay the rows side by side, for the strip under a scene. */
  readonly flow?: boolean;
  /** Shown in place of the editor while no cell is chosen (strip only). */
  readonly idle?: ReactNode;
}

/** Rows = states, columns = symbols. Click a cell, then pick what to write, where to move and the next state. */
export function TmTableEditor({ table, dispatch, disabled, active, currentState, testId, suggestions = [], flow = false, idle }: TmTableEditorProps) {
  const [draftName, setDraftName] = useState('');
  const sel = table.selected;
  const selRule = sel ? ruleAt(table, sel.state, sel.read) : undefined;
  const nextOptions = [...table.states, HALT];
  const set = (patch: Partial<Pick<TmRule, 'write' | 'move' | 'next'>>) => {
    if (!sel) return;
    const base = selRule ?? { write: sel.read, move: 'R' as Move, next: sel.state };
    dispatch({ type: 'setRule', state: sel.state, read: sel.read, write: patch.write ?? base.write, move: patch.move ?? base.move, next: patch.next ?? base.next });
  };
  const addName = normalizeStateName(draftName, table.states);
  const full = table.states.length >= MAX_STATES;
  const add = (name: string) => {
    dispatch({ type: 'addState', name });
    setDraftName('');
  };

  return (
    <div className={flow ? 'th-table th-table--flow' : 'th-table'} data-testid={testId}>
      <div className="th-grid" style={flow ? undefined : { gridTemplateColumns: `minmax(84px, auto) repeat(${table.alphabet.length}, minmax(0, 1fr))` }} role="group" aria-label="状态表">
        {flow ? null : (
          <>
            <div className="th-grid__corner">状态 \ 读到</div>
            {table.alphabet.map((s) => (
              <div key={s} className="th-grid__colhead mono">
                {symbolText(s)}
              </div>
            ))}
          </>
        )}
        {table.states.map((state) => (
          <div key={state} className="th-grid__row" style={flow ? undefined : { display: 'contents' }}>
            <div className="th-grid__rowhead" data-current={state === currentState ? 'true' : undefined}>
              <span className="mono">{state}</span>
              {state !== START ? (
                <button
                  type="button"
                  className="th-x"
                  aria-label={`删除状态 ${state}`}
                  disabled={disabled}
                  data-testid={`${testId}-remove-${state}`}
                  onClick={() => dispatch({ type: 'removeState', name: state })}
                >
                  ×
                </button>
              ) : null}
            </div>
            {table.alphabet.map((read) => {
              const r = ruleAt(table, state, read);
              const isSel = sel?.state === state && sel.read === read;
              const isActive = active?.state === state && active.read === read;
              return (
                <button
                  key={read}
                  type="button"
                  className="th-cell mono"
                  aria-pressed={isSel}
                  data-active={isActive ? 'true' : undefined}
                  data-empty={r ? undefined : 'true'}
                  disabled={disabled}
                  data-testid={`${testId}-cell-${state}-${read === BLANK ? 'blank' : read === '*' ? 'star' : read}`}
                  onClick={() => (isSel ? dispatch({ type: 'deselect' }) : dispatch({ type: 'select', state, read }))}
                  title={r ? `${state} 读到 ${symbolText(read)}：写 ${symbolText(r.write)}，${MOVE_TEXT[r.move]}，进入 ${r.next}` : `${state} 读到 ${symbolText(read)}：还没有规则（会卡住）`}
                >
                  <span className="sr-only">{`${state} 读到 ${symbolText(read)}：`}</span>
                  {flow ? <span className="th-cell__r">{symbolText(read)}</span> : null}
                  {r ? (
                    <>
                      <span className="th-cell__w">{symbolText(r.write)}</span>
                      <span className="th-cell__m">{r.move}</span>
                      <span className="th-cell__n">{r.next}</span>
                    </>
                  ) : (
                    <span className="th-cell__none">—</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {sel ? (
        <div className="th-edit" data-testid={`${testId}-editor`}>
          <p className="th-edit__title">
            <span className="mono">{sel.state}</span> 读到 <span className="mono">{symbolText(sel.read)}</span> 时
            {selRule ? null : <span className="faint">（还没有规则，选一项就会新建）</span>}
          </p>
          <div className="th-edit__row">
            <span className="th-edit__label">写入</span>
            <Segmented
              aria-label="写入的符号"
              value={selRule?.write ?? ''}
              onChange={(write) => set({ write })}
              options={table.alphabet.map((s) => ({ value: s, label: <span className="mono">{symbolText(s)}</span>, testId: `${testId}-write-${s === BLANK ? 'blank' : s === '*' ? 'star' : s}` }))}
            />
          </div>
          <div className="th-edit__row">
            <span className="th-edit__label">移动</span>
            <Segmented aria-label="读写头移动" value={selRule?.move ?? ''} onChange={(move) => set({ move: move as Move })} options={MOVES.map((m) => ({ value: m, label: MOVE_TEXT[m], testId: `${testId}-move-${m}` }))} />
          </div>
          <div className="th-edit__row">
            <span className="th-edit__label">进入</span>
            <Segmented aria-label="下一个状态" value={selRule?.next ?? ''} onChange={(next) => set({ next })} options={nextOptions.map((s) => ({ value: s, label: <span className="mono">{s}</span>, testId: `${testId}-next-${s}` }))} />
          </div>
          <div className="th-edit__row">
            {flow ? null : <span className="faint">没有规则的格子：机器走到这里就卡住。</span>}
            <span className="th-spacer" />
            <Button size="sm" variant="quiet" disabled={disabled || !selRule} onClick={() => dispatch({ type: 'clearRule', state: sel.state, read: sel.read })} data-testid={`${testId}-clear`}>
              清除这条规则
            </Button>
          </div>
        </div>
      ) : flow ? (idle ?? null) : (
        <p className="th-note">点表格里的一格，设定“在这个状态读到这个符号时”机器做什么。</p>
      )}

      <div className="th-addstate">
        <input
          className="th-input mono"
          value={draftName}
          maxLength={10}
          placeholder={flow ? '新状态名' : '新状态名，例如 FLIP'}
          disabled={disabled || full}
          data-testid={`${testId}-new-state`}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addName && add(addName)}
        />
        <Button size="sm" disabled={disabled || !addName || full} onClick={() => addName && add(addName)} data-testid={`${testId}-add-state`}>
          添加状态
        </Button>
        {suggestions
          .filter((s) => !table.states.includes(s))
          .map((s) => (
            <Button key={s} size="sm" variant="quiet" disabled={disabled || full} onClick={() => add(s)} data-testid={`${testId}-suggest-${s}`}>
              + {s}
            </Button>
          ))}
        {full ? <span className="faint">最多 {MAX_STATES} 个状态</span> : null}
      </div>
    </div>
  );
}
