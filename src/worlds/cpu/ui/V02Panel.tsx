import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel, Segmented, Toggle } from '../../../platform/ui/kit.tsx';
import { decodeV8, describeV8, formatV8, hex2, hex4 } from '../engine/v8.ts';
import { answerTable, destLabel, roundProgram, TRACE_ROUNDS, type Dest, type V02Action, type V02State } from '../levels/v02Runtime.ts';
import './cpu.css';

type DestKind = Dest['kind'];

export function V02Panel({ state, dispatch, autoPlaying }: LevelViewProps<V02State, V02Action>) {
  const m = state.machine;
  const prog = roundProgram(state.round);
  const round = TRACE_ROUNDS[state.round];
  const codeAddrs = Object.keys(prog.bytes)
    .map(Number)
    .filter((a) => prog.addrToLine[a] !== undefined && prog.lineToAddr[prog.addrToLine[a]] === a)
    .sort((a, b) => a - b);
  const data = Object.entries(round.memory ?? {}).map(([a, v]) => [Number(a), v] as const);
  const doneRounds = TRACE_ROUNDS.map((_, i) => (i < state.round ? true : i === state.round ? m.halted : false));
  const dis = autoPlaying;

  const setKind = (kind: DestKind) => {
    if (kind === state.dest.kind) return;
    const dest: Dest = kind === 'reg' ? { kind, index: 0 } : kind === 'mem' ? { kind, addr: 0xa0 } : { kind };
    dispatch({ type: 'setDest', dest });
  };

  return (
    <div className="v8p" data-testid="cpu-panel">
      <ChipPanel
        title="程序"
        actions={<Toggle checked={state.showText} onChange={() => dispatch({ type: 'toggleText' })} label="显示译文" testId="v02-show-text" />}
        className="v8p__listing"
        bodyClassName="v8p__listing-body"
      >
        <Segmented
          aria-label="选择题目"
          value={state.round}
          onChange={(r) => dispatch({ type: 'goRound', round: r })}
          options={TRACE_ROUNDS.map((r, i) => ({ value: i, label: `${doneRounds[i] ? '✓ ' : ''}${r.title}`, testId: `v02-round-${i}` }))}
        />
        <table className="v8p__table mono" data-testid="v02-listing">
          <thead>
            <tr>
              <th>地址</th>
              <th>内容</th>
              {state.showText ? <th>意思</th> : null}
            </tr>
          </thead>
          <tbody>
            {codeAddrs.map((a) => {
              const word = (prog.bytes[a] << 8) | (prog.bytes[(a + 1) & 0xff] ?? 0);
              const d = decodeV8(word);
              const current = !m.halted && m.pc === a;
              return (
                <tr key={a} data-current={current || undefined}>
                  <td>{hex2(a)}</td>
                  <td>
                    {hex2(word >> 8)} {hex2(word)}
                  </td>
                  {state.showText ? (
                    <td className="v8p__desc" title={describeV8(d)}>
                      {formatV8(d)}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
        {data.length > 0 ? (
          <p className="v8p__data mono">数据：{data.map(([a, v]) => `[${hex2(a)}] = ${hex2(v)}`).join('　')}</p>
        ) : null}
      </ChipPanel>

      <ChipPanel title="机器现在的样子" className="v8p__state">
        <div className="v8p__regs mono" data-testid="v02-regs">
          <div data-hot>
            <span>PC</span>
            <b>{hex2(m.pc)}</b>
          </div>
          {m.regs.map((v, i) => (
            <div key={i} data-hot={m.trace.writeReg === i && m.trace.phase === 'EXECUTE' ? true : undefined}>
              <span>R{i.toString(16).toUpperCase()}</span>
              <b>{hex2(v)}</b>
            </div>
          ))}
        </div>
      </ChipPanel>

      <ChipPanel title={m.halted ? '本题完成' : `预测地址 ${hex2(m.pc)} 这条指令（${hex4((m.mem[m.pc] << 8) | m.mem[(m.pc + 1) & 0xff])}）`} className="v8p__predict" strong>
        {m.halted ? (
          <div className="v8p__answers">
            <p className="faint">题目要的答案：</p>
            <dl className="mono" data-testid="v02-answers">
              {answerTable(state.round, m).map((x) => (
                <div key={x.label}>
                  <dt>{x.label}</dt>
                  <dd>{x.value}</dd>
                </div>
              ))}
            </dl>
            {state.round < TRACE_ROUNDS.length - 1 ? (
              <Button size="sm" onClick={() => dispatch({ type: 'nextRound' })} disabled={dis} data-testid="v02-next-round">
                做下一题
              </Button>
            ) : (
              <p className="v8p__ok">两道题都追踪完了，可以提交判题。</p>
            )}
          </div>
        ) : (
          <div className="v8p__form">
            <div className="v8p__row">
              <span className="faint">执行后改变的是</span>
              <Segmented
                aria-label="改变的位置"
                value={state.dest.kind}
                onChange={setKind}
                options={[
                  { value: 'reg', label: '寄存器', testId: 'v02-dest-reg' },
                  { value: 'mem', label: '内存', testId: 'v02-dest-mem' },
                  { value: 'jump', label: 'PC（跳转）', testId: 'v02-dest-jump' },
                  { value: 'halt', label: '停机', testId: 'v02-dest-halt' },
                ]}
              />
            </div>
            {state.dest.kind === 'reg' ? (
              <div className="v8p__nibbles" role="group" aria-label="选择寄存器">
                {Array.from({ length: 16 }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    className="v8p__nib mono"
                    aria-pressed={state.dest.kind === 'reg' && state.dest.index === i}
                    disabled={dis}
                    data-testid={`v02-reg-${i}`}
                    onClick={() => dispatch({ type: 'setDest', dest: { kind: 'reg', index: i } })}
                  >
                    R{i.toString(16).toUpperCase()}
                  </button>
                ))}
              </div>
            ) : null}
            {state.dest.kind === 'mem' ? (
              <label className="v8p__row">
                <span className="faint">地址</span>
                <input
                  className="v8p__hex mono"
                  value={hex2(state.dest.addr)}
                  maxLength={2}
                  disabled={dis}
                  data-testid="v02-mem-addr"
                  onChange={(e) => {
                    const v = parseInt(e.target.value || '0', 16);
                    if (!Number.isNaN(v)) dispatch({ type: 'setDest', dest: { kind: 'mem', addr: v & 0xff } });
                  }}
                />
              </label>
            ) : null}
            {state.dest.kind !== 'halt' ? (
              <label className="v8p__row">
                <span className="faint">{state.dest.kind === 'jump' ? '执行后 PC =' : `${destLabel(state.dest)} 的新值 =`}</span>
                <input
                  className="v8p__hex mono"
                  value={state.valueText}
                  maxLength={2}
                  placeholder="??"
                  disabled={dis}
                  data-testid="v02-value"
                  onChange={(e) => dispatch({ type: 'setValue', text: e.target.value.toUpperCase() })}
                  onKeyDown={(e) => e.key === 'Enter' && dispatch({ type: 'commit' })}
                />
              </label>
            ) : null}
            <div className="v8p__row">
              <Button size="sm" onClick={() => dispatch({ type: 'commit' })} disabled={dis} data-testid="v02-commit">
                执行这一步并核对
              </Button>
            </div>
          </div>
        )}
        {state.feedback ? (
          <p className={state.feedback.ok ? 'v8p__ok' : 'v8p__bad'} data-testid="v02-feedback">
            {state.feedback.text}
          </p>
        ) : null}
        <p className="faint v8p__count">
          已对 {state.attempts.filter((a) => a.ok).length} 步，猜错 {state.attempts.filter((a) => !a.ok).length} 次
        </p>
      </ChipPanel>
    </div>
  );
}
