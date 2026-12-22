import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { DECIDERS } from '../engine/halting.ts';
import { CONCLUSIONS, REQUIRED_DEFEATS, diagonalFor, rightOnSamples, roundCorrect, verdictOf, type Bit, type T03Action, type T03State } from '../levels/T03.runtime.ts';
import { Strip } from './TmKit.tsx';

const BITS: readonly Bit[] = [1, 0];

export function T03Panel({ state, dispatch, autoPlaying }: LevelViewProps<T03State, T03Action>) {
  const d = DECIDERS[state.decider];
  const v = verdictOf(state);
  const diag = diagonalFor(d);
  const defeated = DECIDERS.filter((x) => roundCorrect(x, verdictOf(state, x.id))).length;
  const locked = autoPlaying || !v.built || v.ran;
  const ok = roundCorrect(d, v);

  return (
    <Strip label="停机问题：精确控制">
      <div className="th-row">
        <div className="th-cases" role="group" aria-label="判官">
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
        <span className="th-note" title={d.rule} data-tone={rightOnSamples(d) ? 'gold' : undefined}>
          {rightOnSamples(d) ? '四本样例说明书全判对' : '样例说明书里就有判错的'}
        </span>
        <span className="th-spacer" />
        <span className="th-note" data-testid="t03-progress">
          已拆穿 {defeated} 个，至少要 {REQUIRED_DEFEATS} 个
        </span>
      </div>
      <div className="th-row">
        {!v.built ? (
          <>
            <Button size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'build' })} data-testid="t03-build">
              接成捣蛋机 new_halting
            </Button>
            <span className="th-note mono">X = halting(Y); while X not 0 do; end;</span>
          </>
        ) : (
          <>
            <span className="th-label">{d.name}会说</span>
            <div className="th-choices" role="group" aria-label={`${d.name}会说`}>
              {BITS.map((b) => (
                <button key={b} type="button" className="th-choice" aria-pressed={v.says === b} disabled={locked} data-testid={`t03-says-${b}`} onClick={() => dispatch({ type: 'says', value: b })}>
                  {b ? '1 会停' : '0 不停'}
                </button>
              ))}
            </div>
            <span className="th-label">它自己其实</span>
            <div className="th-choices" role="group" aria-label="实际">
              {BITS.map((b) => (
                <button key={b} type="button" className="th-choice" aria-pressed={v.actual === b} disabled={locked} data-testid={`t03-actual-${b}`} onClick={() => dispatch({ type: 'actual', value: b })}>
                  {b ? '停了' : '一直转'}
                </button>
              ))}
            </div>
            {v.ran ? (
              <>
                <span className="th-note" data-tone={ok ? 'green' : 'coral'} data-testid="t03-result">
                  {ok ? `推理正确：${d.name}答 ${diag.says}，可它${diag.actual.verdict === 'halts' ? '停了' : '停不下来'}` : `不对：${d.name}答的是 ${diag.says}（${diag.why}）`}
                </span>
                {ok ? (
                  <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'flip' })} data-testid="t03-flip">
                    让判官改口
                  </Button>
                ) : (
                  <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'retry' })} data-testid="t03-retry">
                    重新判断
                  </Button>
                )}
              </>
            ) : (
              <Button size="sm" disabled={autoPlaying || v.says === null || v.actual === null} onClick={() => dispatch({ type: 'run' })} data-testid="t03-run">
                把说明书送进它自己
              </Button>
            )}
          </>
        )}
      </div>
      <div className="th-row">
        <span className="th-label">所以</span>
        <div className="th-choices" role="group" aria-label="结论">
          {CONCLUSIONS.map((c) => (
            <button key={c.id} type="button" className="th-choice" aria-pressed={state.conclusion === c.id} disabled={autoPlaying} data-testid={`t03-conclude-${c.id}`} onClick={() => dispatch({ type: 'conclude', id: c.id })}>
              {c.text}
            </button>
          ))}
        </div>
      </div>
    </Strip>
  );
}
