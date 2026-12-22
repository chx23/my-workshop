import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented } from '../../../platform/ui/kit.tsx';
import { ENCODING_NAMES, INT_ENCODINGS, toBits, type IntEncoding } from '../engine/integers.ts';
import { breaksOf, D02_BITS, D02_ROUNDS, fmtSigned, pickedValue, roundLabel, roundState, solvedFind, type D02Action, type D02State } from '../levels/D02.runtime.ts';
import { BitsStrip, Readout, RoundPicker } from './BitsKit.tsx';

export function D02Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D02State, D02Action>) {
  const round = D02_ROUNDS[state.round];
  const pick = state.picks[state.round];
  const isAdd = round.kind === 'add';
  const answerEnc: IntEncoding = round.kind === 'find' ? round.encoding : 'twosComplement';
  const value = pickedValue(state, answerEnc);
  return (
    <BitsStrip label="四位补码环：精确控制" testId="bits-panel">
      <div className="bk-row">
        <RoundPicker
          testId="d02-rounds"
          value={state.round}
          disabled={autoPlaying}
          onChange={(index) => dispatch({ type: 'selectRound', index })}
          rounds={D02_ROUNDS.map((r, i) => ({ label: roundLabel(r), state: roundState(state, i, grade) }))}
        />
        <p className="bk-q" data-testid="d02-question">
          {round.kind === 'find' ? (
            <>
              <strong>{fmtSigned(round.value)}</strong> 在<strong>{ENCODING_NAMES[round.encoding]}</strong>里是哪个位模式？
            </>
          ) : (
            <>
              补码 <strong>{fmtSigned(round.a)} + {fmtSigned(round.b)}</strong>：从 {fmtSigned(round.a)} 出发走 {Math.abs(round.b)} 格，会停在哪？跨没跨接缝？
            </>
          )}
        </p>
        <span className="bk-spacer" />
        <Segmented
          aria-label="环上用哪种编码读数"
          value={state.view}
          onChange={(encoding) => !autoPlaying && !isAdd && dispatch({ type: 'setView', encoding })}
          options={INT_ENCODINGS.map((e) => ({ value: e, label: ENCODING_NAMES[e], testId: `d02-view-${e}` }))}
        />
      </div>
      <div className="bk-row">
        <div className="bk-grid bk-grid--line" role="group" aria-label="16 个位模式">
          {Array.from({ length: 16 }, (_, p) => (
            <button
              type="button"
              key={p}
              className="bk-cell"
              aria-pressed={pick === p}
              disabled={autoPlaying}
              data-testid={`d02-tile-${p}`}
              onClick={() => dispatch({ type: 'pick', pattern: p })}
            >
              {toBits(p, D02_BITS)}
            </button>
          ))}
        </div>
        <Readout label={`选中（按${ENCODING_NAMES[answerEnc]}读）`} tone={pick === null ? 'dim' : 'gold'} testId="d02-pick">
          {pick === null ? '—' : `${toBits(pick, D02_BITS)} = ${value === null ? '?' : fmtSigned(value)}`}
        </Readout>
        {isAdd ? (
          <>
            <Segmented
              aria-label="是否溢出"
              value={state.overflow[state.round] === null ? 'none' : state.overflow[state.round] ? 'yes' : 'no'}
              onChange={(v) => !autoPlaying && v !== 'none' && dispatch({ type: 'setOverflow', value: v === 'yes' })}
              options={[
                { value: 'no', label: '没溢出', testId: 'd02-overflow-no' },
                { value: 'yes', label: '溢出了', testId: 'd02-overflow-yes' },
              ]}
            />
            <Button size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'walk' })} data-testid="d02-walk">
              走一遍看看
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" disabled={autoPlaying || pick === null || state.checked[state.round]} onClick={() => dispatch({ type: 'check' })} data-testid="d02-check">
              揭晓
            </Button>
            <span className="faint" data-testid="d02-told" aria-live="polite">
              {solvedFind(state, state.round)
                ? `对。${ENCODING_NAMES[answerEnc]}的一圈断开 ${breaksOf(answerEnc).length} 处`
                : value !== null
                  ? `不是 ${fmtSigned(round.kind === 'find' ? round.value : 0)}，换一根再揭晓`
                  : pick === null
                    ? '先推出是哪四位，再点'
                    : ''}
            </span>
          </>
        )}
      </div>
    </BitsStrip>
  );
}
