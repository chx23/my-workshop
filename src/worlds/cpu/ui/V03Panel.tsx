import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { decodeV8, describeV8, hex2 } from '../engine/v8.ts';
import { BIT_PUZZLES, bin8, checkPuzzle, choiceProgram, isSwept, type BitOp, type V03Action, type V03State } from '../levels/v03Runtime.ts';
import { Picks, Strip } from './Strip.tsx';

export function V03Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<V03State, V03Action>) {
  const i = state.selected;
  const p = BIT_PUZZLES[i];
  const c = state.choices[i];
  const checks = useMemo(() => BIT_PUZZLES.map((_, k) => (isSwept(state, k) ? checkPuzzle(k, state.choices[k]) : null)), [state]);
  const check = checks[i];
  const prog = choiceProgram(c);
  const words = [0, 2, 4].map((a) => (prog.bytes[a] << 8) | prog.bytes[a + 1]);
  const failed = (k: number) => Boolean(grade && !grade.passed && !grade.checks[k]?.passed);
  return (
    <Strip label="掩码与移位：精确控制">
      <div className="cs-row">
        <Picks
          label="目标"
          value={i}
          onChange={(index) => dispatch({ type: 'select', index })}
          items={BIT_PUZZLES.map((q, k) => ({ label: `${k + 1} ${q.short}`, state: failed(k) ? 'fail' : checks[k]?.correct === 256 ? 'done' : 'todo', testId: `v03-puzzle-${k}` }))}
        />
        <Segmented
          aria-label="选择运算"
          value={c.op}
          onChange={(op: BitOp) => !autoPlaying && dispatch({ type: 'op', op })}
          options={[
            { value: 'AND', label: '与 AND', testId: 'v03-op-and' },
            { value: 'OR', label: '或 OR', testId: 'v03-op-or' },
            { value: 'XOR', label: '异或 XOR', testId: 'v03-op-xor' },
            { value: 'ROT', label: '循环右移', testId: 'v03-op-rot' },
          ]}
        />
        {c.op === 'ROT' ? (
          <Slider label="循环右移几位" value={c.rot} min={0} max={7} onChange={(n) => dispatch({ type: 'rot', n })} disabled={autoPlaying} testId="v03-rot" />
        ) : (
          <div className="v03__bits" role="group" aria-label="掩码的 8 位">
            {Array.from({ length: 8 }, (_, col) => {
              const bit = 7 - col;
              const on = ((c.mask >> bit) & 1) === 1;
              return (
                <button key={bit} type="button" className="v03__bit mono" aria-label={`掩码第 ${bit} 位：${on ? 1 : 0}`} aria-pressed={on} disabled={autoPlaying} data-testid={`v03-bit-${bit}`} onClick={() => dispatch({ type: 'toggleBit', bit })}>
                  {on ? 1 : 0}
                </button>
              );
            })}
            <span className="mono faint">{hex2(c.mask)}</span>
          </div>
        )}
        <Button size="sm" onClick={() => dispatch({ type: 'sweep' })} disabled={autoPlaying || check !== null} data-testid="v03-sweep">
          全部试一遍
        </Button>
      </div>
      <div className="cs-row">
        <p>
          <b>{p.title}</b>
          <span className="faint">　{p.source}</span>
        </p>
        <p className={!check ? 'faint' : check.correct === 256 ? 'v8p__ok' : 'v8p__bad'} data-testid="v03-check" aria-live="polite">
          {!check ? '还没有拿 256 种输入去试' : check.firstWrong === null ? '256 种输入全部正确' : `256 种输入对了 ${check.correct} 种，例如 ${bin8(check.firstWrong)} 就不对`}
        </p>
        <span className="cs-gap" />
        <Segmented aria-label="演示输入" value={state.probe === null ? state.sample : -1} onChange={(index) => dispatch({ type: 'sample', index })} options={p.samples.map((x, k) => ({ value: k, label: bin8(x), testId: `v03-sample-${k}` }))} />
      </div>
      <p className="sr-only" data-testid="v03-program">
        {words.map((w) => `${hex2(w >> 8)} ${hex2(w)} ${describeV8(decodeV8(w))}`).join('；')}
      </p>
    </Strip>
  );
}
