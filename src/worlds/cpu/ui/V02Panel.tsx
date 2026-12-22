import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented, Toggle } from '../../../platform/ui/kit.tsx';
import { decodeV8, describeV8, formatV8, hex2, hex4 } from '../engine/v8.ts';
import { answerTable, destLabel, roundProgram, TRACE_ROUNDS, type Dest, type V02Action, type V02State } from '../levels/v02Runtime.ts';
import { Picks, Strip } from './Strip.tsx';

type DestKind = Dest['kind'];
const regName = (i: number) => `R${i.toString(16).toUpperCase()}`;

export function V02Panel({ state, dispatch, autoPlaying }: LevelViewProps<V02State, V02Action>) {
  const m = state.machine;
  const prog = roundProgram(state.round);
  const addrs = Object.values(prog.lineToAddr).sort((a, b) => a - b);
  const wordAt = (a: number) => (m.mem[a] << 8) | m.mem[(a + 1) & 0xff];
  const d = state.dest;
  const setKind = (kind: DestKind) => {
    if (kind === d.kind) return;
    dispatch({ type: 'setDest', dest: kind === 'reg' ? { kind, index: 0 } : kind === 'mem' ? { kind, addr: 0xa0 } : { kind } });
  };
  return (
    <Strip label="逐拍追踪：精确输入">
      <div className="cs-row">
        <Picks
          label="题目"
          value={state.round}
          onChange={(round) => dispatch({ type: 'goRound', round })}
          items={TRACE_ROUNDS.map((r, i) => ({ label: r.title, state: i < state.round || (i === state.round && m.halted) ? 'done' : 'todo', testId: `v02-round-${i}` }))}
        />
        {m.halted ? (
          <>
            <span className="v02-answers mono" data-testid="v02-answers">
              {answerTable(state.round, m).map((x) => (
                <span key={x.label}>
                  {x.label} = <b>{x.value}</b>
                </span>
              ))}
            </span>
            <span className="cs-gap" />
            {state.round < TRACE_ROUNDS.length - 1 ? (
              <Button size="sm" onClick={() => dispatch({ type: 'nextRound' })} disabled={autoPlaying} data-testid="v02-next-round">
                做下一题
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <span className="mono" data-testid="v02-now">
              {hex2(m.pc)}：{hex4(wordAt(m.pc))}
            </span>
            <Segmented
              aria-label="执行后改变的位置"
              value={d.kind}
              onChange={setKind}
              options={[
                { value: 'reg', label: '寄存器', testId: 'v02-dest-reg' },
                { value: 'mem', label: '内存', testId: 'v02-dest-mem' },
                { value: 'jump', label: 'PC', testId: 'v02-dest-jump' },
                { value: 'halt', label: '停机', testId: 'v02-dest-halt' },
              ]}
            />
            {d.kind === 'reg' ? (
              <div className="v02-regs" role="group" aria-label="选择寄存器">
                {m.regs.map((_, i) => (
                  <button key={i} type="button" className="mono" aria-pressed={d.index === i} disabled={autoPlaying} data-testid={`v02-reg-${i}`} onClick={() => dispatch({ type: 'setDest', dest: { kind: 'reg', index: i } })}>
                    {regName(i)}
                  </button>
                ))}
              </div>
            ) : null}
            {d.kind === 'mem' ? (
              <label className="cs-field">
                地址
                <input
                  className="mono"
                  value={hex2(d.addr)}
                  maxLength={3}
                  disabled={autoPlaying}
                  data-testid="v02-mem-addr"
                  onChange={(e) => {
                    const v = parseInt(e.target.value || '0', 16);
                    if (!Number.isNaN(v)) dispatch({ type: 'setDest', dest: { kind: 'mem', addr: v & 0xff } });
                  }}
                />
              </label>
            ) : null}
            {d.kind !== 'halt' ? (
              <label className="cs-field">
                {destLabel(d)} 变成
                <input
                  className="mono"
                  value={state.valueText}
                  maxLength={2}
                  placeholder="??"
                  disabled={autoPlaying}
                  data-testid="v02-value"
                  onChange={(e) => dispatch({ type: 'setValue', text: e.target.value.toUpperCase() })}
                  onKeyDown={(e) => e.key === 'Enter' && dispatch({ type: 'commit' })}
                />
              </label>
            ) : null}
            <Button size="sm" onClick={() => dispatch({ type: 'commit' })} disabled={autoPlaying} data-testid="v02-commit">
              执行一步
            </Button>
          </>
        )}
      </div>
      <div className="cs-row">
        <p className={state.feedback ? (state.feedback.ok ? 'v8p__ok' : 'v8p__bad') : 'faint'} data-testid="v02-feedback" aria-live="polite">
          {state.feedback?.text ?? '猜对了机器才往下走'}
        </p>
        <span className="cs-gap" />
        <span className="faint">
          对 {state.attempts.filter((a) => a.ok).length} 步，猜错 {state.attempts.filter((a) => !a.ok).length} 次
        </span>
        <Toggle checked={state.showText} onChange={() => dispatch({ type: 'toggleText' })} label="译文" testId="v02-show-text" />
      </div>
      {/* the same program and registers the machine shows, for screen readers */}
      <div className="sr-only">
        <table data-testid="v02-listing">
          <tbody>
            {addrs.map((a) => (
              <tr key={a} aria-current={!m.halted && m.pc === a ? 'step' : undefined}>
                <td>{hex2(a)}</td>
                <td>
                  {hex2(prog.bytes[a])} {hex2(prog.bytes[(a + 1) & 0xff])}
                </td>
                {state.showText ? <td title={describeV8(decodeV8(wordAt(a)))}>{formatV8(decodeV8(wordAt(a)))}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        <p data-testid="v02-regs">{m.regs.map((v, i) => `${regName(i)} ${hex2(v)}`).join('，')}</p>
      </div>
    </Strip>
  );
}
