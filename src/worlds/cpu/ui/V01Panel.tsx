import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { decodeV8, describeV8, hex4 } from '../engine/v8.ts';
import { parseWord, V01_ITEMS, type V01Action, type V01State } from '../levels/v01Runtime.ts';
import './cpu.css';

export function V01Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<V01State, V01Action>) {
  const failed = new Set(grade && !grade.passed ? grade.checks.flatMap((c, i) => (c.passed ? [] : [i])) : []);
  return (
    <div className="v01" data-testid="cpu-panel">
      <div className="v01__grid">
        {V01_ITEMS.map((it, i) => {
          const selected = state.selected === i;
          const w = it.kind === 'encode' ? parseWord(state.answers[i]) : it.word;
          return (
            <section
              key={i}
              className="v01__card chip"
              data-selected={selected || undefined}
              data-failed={failed.has(i) || undefined}
              onClick={() => !selected && !autoPlaying && dispatch({ type: 'select', index: i })}
            >
              <div className="chip__body v01__body">
                <header className="v01__head">
                  <span className="mono v01__no">{i + 1}</span>
                  <span className="faint v01__src">{it.source}</span>
                </header>
                {it.kind === 'encode' ? (
                  <>
                    <p className="v01__prompt">{it.prompt}</p>
                    <input
                      className="v8p__hex mono v01__input"
                      value={state.answers[i]}
                      placeholder="????"
                      maxLength={4}
                      disabled={autoPlaying}
                      aria-label={`第 ${i + 1} 题的十六进制指令`}
                      data-testid={`v01-input-${i}`}
                      onFocus={() => !selected && dispatch({ type: 'select', index: i })}
                      onChange={(e) => dispatch({ type: 'type', index: i, text: e.target.value })}
                    />
                    <p className="v01__decode" data-tone={w !== null && !decodeV8(w).valid ? 'bad' : undefined}>
                      {w === null ? '写满 4 位后这里显示它的意思' : `${hex4(w)} = ${describeV8(decodeV8(w))}`}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="v01__prompt">
                      <span className="mono v01__word">{hex4(it.word)}</span> 的意思是：
                    </p>
                    <div className="v01__options" role="radiogroup" aria-label={`第 ${i + 1} 题选项`}>
                      {it.options.map((o, k) => (
                        <button
                          key={o}
                          type="button"
                          role="radio"
                          aria-checked={state.choices[i] === k}
                          className="v01__opt"
                          disabled={autoPlaying}
                          data-testid={`v01-opt-${i}-${k}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            dispatch({ type: 'choose', index: i, option: k });
                          }}
                        >
                          {describeV8(decodeV8(o))}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <div className="v01__bar">
        <span className="faint">选中第 {state.selected + 1} 题：</span>
        <Button size="sm" onClick={() => dispatch({ type: 'try' })} disabled={autoPlaying || (V01_ITEMS[state.selected].kind === 'encode' && parseWord(state.answers[state.selected]) === null)} data-testid="v01-try">
          在机器上试运行这条指令
        </Button>
        <span className="faint v01__note">试运行用的是一台装了杂乱数据的机器，看它改了哪根柱子、哪个格子。</span>
      </div>
    </div>
  );
}
