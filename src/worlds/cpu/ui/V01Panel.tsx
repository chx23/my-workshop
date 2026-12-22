import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { decodeV8, describeV8, hex4 } from '../engine/v8.ts';
import { parseWord, V01_ITEMS, type V01Action, type V01State } from '../levels/v01Runtime.ts';
import { Strip } from './Strip.tsx';

export function V01Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<V01State, V01Action>) {
  const i = state.selected;
  const it = V01_ITEMS[i];
  const w = it.kind === 'encode' ? parseWord(state.answers[i]) : it.word;
  const failed = (k: number) => Boolean(grade && !grade.passed && !grade.checks[k]?.passed);
  return (
    <Strip label="指令码：精确输入">
      <div className="cs-row">
        {V01_ITEMS.map((item, k) => (
          <span key={k} className="v01-cell" data-selected={k === i || undefined} data-state={failed(k) ? 'fail' : undefined}>
            <span className="mono">{k + 1}</span>
            {item.kind === 'encode' ? (
              <input
                className="mono"
                value={state.answers[k]}
                placeholder="????"
                maxLength={4}
                disabled={autoPlaying}
                aria-label={`第 ${k + 1} 题的十六进制指令：${item.prompt}`}
                data-testid={`v01-input-${k}`}
                onFocus={() => k !== i && dispatch({ type: 'select', index: k })}
                onChange={(e) => dispatch({ type: 'type', index: k, text: e.target.value })}
              />
            ) : (
              <button type="button" className="mono" disabled={autoPlaying} aria-label={`第 ${k + 1} 题：读懂 ${hex4(item.word)}`} data-testid={`v01-read-${k}`} onClick={() => dispatch({ type: 'select', index: k })}>
                {hex4(item.word)}
              </button>
            )}
          </span>
        ))}
        <span className="cs-gap" />
        <Button size="sm" onClick={() => dispatch({ type: 'try' })} disabled={autoPlaying || it.kind === 'decode' || w === null} data-testid="v01-try">
          试运行
        </Button>
      </div>
      <div className="cs-row">
        {it.kind === 'encode' ? (
          <p data-testid="v01-heard">
            <b>{it.prompt}</b>
            <span className="faint">　{it.source}　</span>
            {w === null ? '写满四位，机器就会翻译' : `${hex4(w)}：${describeV8(decodeV8(w))}`}
          </p>
        ) : (
          <div className="v01-opts" role="radiogroup" aria-label={`${hex4(it.word)} 的意思`}>
            {it.options.map((o, k) => (
              <button key={o} type="button" role="radio" aria-checked={state.choices[i] === k} className="cs-pick" aria-selected={state.choices[i] === k} disabled={autoPlaying} data-testid={`v01-opt-${i}-${k}`} onClick={() => dispatch({ type: 'choose', index: i, option: k })}>
                {describeV8(decodeV8(o))}
              </button>
            ))}
          </div>
        )}
      </div>
    </Strip>
  );
}
