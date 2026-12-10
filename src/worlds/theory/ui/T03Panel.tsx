import type { ReactNode } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel } from '../../../platform/ui/kit.tsx';
import { DECIDERS } from '../engine/halting.ts';
import './theory.css';
import { CONCLUSIONS, REQUIRED_DEFEATS, diagonalFor, rightOnSamples, roundCorrect, verdictOf, type Bit, type T03Action, type T03State } from '../levels/T03.runtime.ts';

function Choice<T extends string | number>({ value, current, onPick, disabled, children, testId }: { value: T; current: T | null; onPick: (v: T) => void; disabled?: boolean; children: ReactNode; testId: string }) {
  return (
    <button type="button" className="th-choice" aria-pressed={current === value} disabled={disabled} data-testid={testId} onClick={() => onPick(value)}>
      {children}
    </button>
  );
}

export function T03Panel({ state, dispatch, autoPlaying }: LevelViewProps<T03State, T03Action>) {
  const d = DECIDERS[state.decider];
  const v = verdictOf(state);
  const diag = diagonalFor(d);
  const defeated = DECIDERS.filter((x) => roundCorrect(x, verdictOf(state, x.id))).length;
  const locked = autoPlaying || !v.built || v.ran;
  const ok = roundCorrect(d, v);

  return (
    <ChipPanel className="th-dock" title="镜子房间" actions={<span className="faint" data-testid="t03-progress">已拆穿 {defeated} 个，至少要 {REQUIRED_DEFEATS} 个</span>} data-testid="theory-panel" bodyClassName="th-dock__body">
      <div className="th-t03">
        <section className="th-q">
          <p className="th-q__text">1. 选一个自称能判断停机的程序 halting</p>
          <div className="th-cases" role="group" aria-label="判定器">
            {DECIDERS.map((x, i) => {
              const xv = verdictOf(state, x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  className="th-case"
                  aria-pressed={state.decider === i}
                  data-state={roundCorrect(x, xv) ? 'pass' : xv.ran ? 'fail' : undefined}
                  disabled={autoPlaying}
                  data-testid={`t03-decider-${x.id}`}
                  onClick={() => dispatch({ type: 'pick', index: i })}
                >
                  <span className="th-case__dot" aria-hidden />
                  {x.name}
                </button>
              );
            })}
          </div>
          <p className="th-note">{d.rule}</p>
          <p className="th-note" data-tone={rightOnSamples(d) ? 'gold' : undefined}>
            {rightOnSamples(d) ? '它对四个样例程序全都判断正确。' : '它在样例程序上就有判断错的（看右边表格对角线上的红点）。'}
          </p>
        </section>

        <section className="th-q">
          <p className="th-q__text">2. 用它造出 new_halting，再把 new_halting 喂给它自己</p>
          {!v.built ? (
            <div className="th-row">
              <Button size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'build' })} data-testid="t03-build">
                造 new_halting
              </Button>
              <span className="faint">X = halting(Y); 然后 while X not 0 do; end;</span>
            </div>
          ) : (
            <>
              <div className="th-row">
                <span className="th-label">{d.name}会回答</span>
                <div className="th-choices">
                  {([1, 0] as Bit[]).map((b) => (
                    <Choice key={b} value={b} current={v.says} disabled={locked} onPick={(value) => dispatch({ type: 'says', value })} testId={`t03-says-${b}`}>
                      {b}：{b ? '会停' : '不停'}
                    </Choice>
                  ))}
                </div>
              </div>
              <div className="th-row">
                <span className="th-label">new_halting 实际</span>
                <div className="th-choices">
                  {([1, 0] as Bit[]).map((b) => (
                    <Choice key={b} value={b} current={v.actual} disabled={locked} onPick={(value) => dispatch({ type: 'actual', value })} testId={`t03-actual-${b}`}>
                      {b ? '会停' : '永远不停'}
                    </Choice>
                  ))}
                </div>
              </div>
              <div className="th-row">
                {v.ran ? (
                  <>
                    <span className="th-note" data-tone={ok ? 'green' : 'coral'} data-testid="t03-result">
                      {ok ? `推理正确：${d.name}答 ${diag.says}，可它${diag.actual.verdict === 'halts' ? '停了' : '停不下来'}` : `不对：${d.name}答的是 ${diag.says}（${diag.why}）`}
                    </span>
                    <span className="th-spacer" />
                    {!ok ? (
                      <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'retry' })} data-testid="t03-retry">
                        重新判断
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <Button size="sm" disabled={autoPlaying || v.says === null || v.actual === null} onClick={() => dispatch({ type: 'run' })} data-testid="t03-run">
                    运行 new_halting(new_halting)
                  </Button>
                )}
              </div>
            </>
          )}
        </section>

        <section className="th-q">
          <p className="th-q__text">3. 所以……</p>
          <div className="th-choices th-choices--col">
            {CONCLUSIONS.map((c) => (
              <Choice key={c.id} value={c.id} current={state.conclusion} disabled={autoPlaying} onPick={(id) => dispatch({ type: 'conclude', id })} testId={`t03-conclude-${c.id}`}>
                {c.text}
              </Choice>
            ))}
          </div>
        </section>
      </div>
    </ChipPanel>
  );
}
