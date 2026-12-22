import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { decodeFloat8, formatDyadic, isNormalized, listFloat8Values, splitFloat8 } from '../engine/float8.ts';
import { focusRound } from '../levels/common.ts';
import { D03_ROUNDS, d03RoundLabel, orderSum, type D03Action, type D03State } from '../levels/D03.runtime.ts';
import { BitToggles, BitsStrip, Readout, RoundPicker } from './BitsKit.tsx';

const VALUES = listFloat8Values();
const CAPTIONS = ['S', 'E', 'E', 'E', 'M', 'M', 'M', 'M'];
const GROUPS = [1, 3, 4];
const TONES = ['sign', 'exp', 'man'];

export function D03Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D03State, D03Action>) {
  const round = D03_ROUNDS[state.round];
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const roundState = (i: number) => {
    if (failed === i) return 'fail' as const;
    const r = D03_ROUNDS[i];
    const touched = r.kind === 'encode' ? state.patterns[i] !== 0 : r.kind === 'decode' ? state.picks[i] !== null : state.order.some((v, k) => v !== k);
    return touched ? ('done' as const) : ('todo' as const);
  };
  return (
    <BitsStrip label="八位浮点：精确控制" testId="bits-panel">
      <div className="bk-row">
        <RoundPicker
          testId="d03-rounds"
          value={state.round}
          disabled={autoPlaying}
          onChange={(index) => dispatch({ type: 'selectRound', index })}
          rounds={D03_ROUNDS.map((r, i) => ({ label: d03RoundLabel(r), state: roundState(i) }))}
        />
        <p className="bk-q">
          {round.kind === 'encode' ? (
            <>
              把 <strong>{formatDyadic(round.target)}</strong> 存进一个字节：先写成二进制，再挪小数点，让尾数第一位是 1，然后填阶码、填尾数。
            </>
          ) : round.kind === 'decode' ? (
            '这个字节代表多少？在标尺上指出它，也可以用下面的按钮一格一格挪。'
          ) : (
            '每做一次加法，结果都要存回一个字节。排一排顺序，让最后的和不丢精度。'
          )}
        </p>
      </div>
      {round.kind === 'encode' ? <EncodeRow state={state} dispatch={dispatch} autoPlaying={autoPlaying} target={round.target} /> : null}
      {round.kind === 'decode' ? <DecodeRow state={state} dispatch={dispatch} autoPlaying={autoPlaying} pattern={round.pattern} /> : null}
      {round.kind === 'order' ? <OrderRow state={state} dispatch={dispatch} autoPlaying={autoPlaying} values={round.values} /> : null}
    </BitsStrip>
  );
}

type RowProps = { state: D03State; dispatch: (a: D03Action) => void; autoPlaying: boolean };

function EncodeRow({ state, dispatch, autoPlaying, target }: RowProps & { target: number }) {
  const p = state.patterns[state.round];
  const f = splitFloat8(p);
  const v = decodeFloat8(p);
  const err = target - v;
  return (
    <>
      <div className="bk-row">
        <BitToggles testId="d03-bits" pattern={p} bits={8} groups={GROUPS} tones={TONES} captions={CAPTIONS} disabled={autoPlaying} onToggle={(bit) => dispatch({ type: 'toggle', bit })} />
        <Readout label="阶码值" tone="cyan">
          {f.exponentField.toString(2).padStart(3, '0')} → {f.exponent}
        </Readout>
        <Readout label="字节存的值" tone={err === 0 ? 'green' : 'gold'} testId="d03-stored">
          {formatDyadic(v)}
        </Readout>
        <Readout label="和目标差" tone={err === 0 ? 'green' : 'coral'}>
          {formatDyadic(err)}
        </Readout>
        <p className="bk-note" data-tone={!isNormalized(p) ? 'coral' : undefined}>
          {!isNormalized(p) ? '尾数的第一位还是 0：要从最左边的 1 开始抄，这叫规格化。' : `${formatDyadic(target)} 写成二进制是 ${binaryOf(target)}`}
        </p>
      </div>
    </>
  );
}

function binaryOf(x: number): string {
  const whole = Math.floor(Math.abs(x));
  let frac = Math.abs(x) - whole;
  let s = '';
  for (let i = 0; i < 8 && frac > 0; i += 1) {
    frac *= 2;
    s += frac >= 1 ? '1' : '0';
    if (frac >= 1) frac -= 1;
  }
  return `${x < 0 ? '−' : ''}${whole.toString(2)}${s ? `.${s}` : ''}`;
}

function DecodeRow({ state, dispatch, autoPlaying, pattern }: RowProps & { pattern: number }) {
  const pick = state.picks[state.round];
  const idx = pick === null ? VALUES.findIndex((v) => v.pattern === 0) : VALUES.findIndex((v) => v.pattern === pick);
  const go = (i: number) => dispatch({ type: 'pickValue', pattern: VALUES[Math.max(0, Math.min(VALUES.length - 1, i))].pattern });
  return (
    <>
      <div className="bk-row">
        <BitToggles testId="d03-given" pattern={pattern} bits={8} groups={GROUPS} tones={TONES} captions={CAPTIONS} disabled onToggle={() => undefined} />
        <Button size="sm" disabled={autoPlaying} onClick={() => go(idx - 1)} data-testid="d03-prev">
          左一格
        </Button>
        <select
          className="bk-input"
          aria-label="选择一个可表示的值"
          disabled={autoPlaying}
          value={pick ?? ''}
          data-testid="d03-select"
          onChange={(e) => e.target.value !== '' && dispatch({ type: 'pickValue', pattern: Number(e.target.value) })}
        >
          <option value="">选一个值</option>
          {VALUES.map((v) => (
            <option key={v.pattern} value={v.pattern}>
              {formatDyadic(v.value)}
            </option>
          ))}
        </select>
        <Button size="sm" disabled={autoPlaying} onClick={() => go(idx + 1)} data-testid="d03-next">
          右一格
        </Button>
        <Readout label="你选的值" tone={pick === null ? 'dim' : 'gold'} testId="d03-pick">
          {pick === null ? '—' : formatDyadic(decodeFloat8(pick))}
        </Readout>
      </div>
    </>
  );
}

function OrderRow({ state, dispatch, autoPlaying, values }: RowProps & { values: readonly number[] }) {
  const sum = orderSum(state);
  return (
    <>
      <div className="bk-row">
        <div className="bk-cards" data-testid="d03-order">
          {state.order.map((i, k) => (
            <span className="bk-card" key={k}>
              <span className="mono">{formatDyadic(values[i])}</span>
              {k < state.order.length - 1 ? (
                <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'swapOrder', index: k })} data-testid={`d03-swap-${k}`} aria-label={`交换第 ${k + 1} 和第 ${k + 2} 个`}>
                  换位
                </Button>
              ) : null}
            </span>
          ))}
        </div>
        <span className="bk-spacer" />
        {sum.steps.map((st, k) => (
          <Readout key={k} label={`第 ${k + 1} 次加法`} tone={st.result.stored === st.exact ? 'cyan' : 'coral'}>
            {formatDyadic(st.exact)} → {formatDyadic(st.result.stored)}
          </Readout>
        ))}
        <Readout label="最后" tone={sum.stored === sum.exact ? 'green' : 'coral'} testId="d03-sum">
          {formatDyadic(sum.stored)}
        </Readout>
      </div>
    </>
  );
}
