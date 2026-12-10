import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { decodeV8, describeV8, hex2 } from '../engine/v8.ts';
import { BIT_PUZZLES, bin8, checkPuzzle, choiceProgram, type BitOp, type V03Action, type V03State } from '../levels/v03Runtime.ts';
import './cpu.css';

export function V03Panel({ state, dispatch, autoPlaying }: LevelViewProps<V03State, V03Action>) {
  const i = state.selected;
  const p = BIT_PUZZLES[i];
  const c = state.choices[i];
  const status = useMemo(() => BIT_PUZZLES.map((_, k) => checkPuzzle(k, state.choices[k]).correct === 256), [state.choices]);
  const check = useMemo(() => checkPuzzle(i, c), [i, c]);
  const prog = choiceProgram(c);
  const words = [0, 2, 4].map((a) => (prog.bytes[a] << 8) | prog.bytes[a + 1]);
  const dis = autoPlaying;
  return (
    <div className="v03" data-testid="cpu-panel">
      <ChipPanel className="v03__panel" bodyClassName="v03__body">
        <Segmented
          aria-label="选择目标"
          value={i}
          onChange={(index) => dispatch({ type: 'select', index })}
          options={BIT_PUZZLES.map((q, k) => ({ value: k, label: `${status[k] ? '✓ ' : ''}${k + 1} ${q.short}`, testId: `v03-puzzle-${k}` }))}
        />
        <p className="v03__title">
          <b>{p.title}</b>
          <span className="faint">　{p.source}</span>
        </p>
        <div className="v03__cols">
          <div className="v03__col">
            <div className="v8p__row">
              <span className="faint">运算</span>
              <Segmented
                aria-label="选择运算"
                value={c.op}
                onChange={(op: BitOp) => !dis && dispatch({ type: 'op', op })}
                options={[
                  { value: 'AND', label: 'AND 与', testId: 'v03-op-and' },
                  { value: 'OR', label: 'OR 或', testId: 'v03-op-or' },
                  { value: 'XOR', label: 'XOR 异或', testId: 'v03-op-xor' },
                  { value: 'ROT', label: '循环右移', testId: 'v03-op-rot' },
                ]}
              />
            </div>
            {c.op === 'ROT' ? (
              <Slider label="右移位数" value={c.rot} min={0} max={7} onChange={(n) => dispatch({ type: 'rot', n })} disabled={dis} testId="v03-rot" />
            ) : (
              <div className="v8p__row">
                <span className="faint">掩码</span>
                <div className="v03__bits" role="group" aria-label="掩码的 8 位">
                  {Array.from({ length: 8 }, (_, col) => {
                    const bit = 7 - col;
                    const on = ((c.mask >> bit) & 1) === 1;
                    return (
                      <button key={bit} type="button" className="v03__bit mono" aria-pressed={on} disabled={dis} data-testid={`v03-bit-${bit}`} onClick={() => dispatch({ type: 'toggleBit', bit })}>
                        {on ? 1 : 0}
                      </button>
                    );
                  })}
                </div>
                <span className="mono v03__hex">= {hex2(c.mask)}</span>
              </div>
            )}
          </div>
          <div className="v03__col">
            <p className="v03__prog mono" data-testid="v03-program">
              {words.map((w) => (
                <span key={w}>
                  <b>{hex2(w >> 8)} {hex2(w)}</b> {describeV8(decodeV8(w))}
                </span>
              ))}
            </p>
            <div className="v8p__row">
              <span className="faint">演示输入</span>
              <Segmented aria-label="演示输入" value={state.sample} onChange={(index) => dispatch({ type: 'sample', index })} options={p.samples.map((x, k) => ({ value: k, label: bin8(x) }))} />
            </div>
            <p className={check.correct === 256 ? 'v8p__ok' : 'v8p__bad'} data-testid="v03-check">
              引擎把 256 种输入都试了一遍：对 {check.correct} 种{check.firstWrong !== null ? `，例如 x = ${bin8(check.firstWrong)} 就不对` : '，这一题完成'}
            </p>
          </div>
        </div>
      </ChipPanel>
    </div>
  );
}
