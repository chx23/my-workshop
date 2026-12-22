import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented } from '../../../platform/ui/kit.tsx';
import { COURSE_RLE_IMAGE, rleEncode, type HuffTree } from '../engine/compression.ts';
import { D05_PUZZLES, RLE_CHOICES, RLE_ROUND, d05RoundLabel, d05RoundState, summarizeForest, type D05Action, type D05State } from '../levels/D05.runtime.ts';
import { BitsStrip, Readout, RoundPicker } from './BitsKit.tsx';

function rootName(t: HuffTree): string {
  return t.kind === 'leaf' ? `${t.symbol} ${t.weight}` : `子树 ${t.weight}`;
}

export function D05Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D05State, D05Action>) {
  const isRle = state.round === RLE_ROUND;
  const puzzle = isRle ? null : D05_PUZZLES[state.round];
  const roots = isRle ? [] : state.forests[state.round];
  const sum = isRle ? null : summarizeForest(state, state.round);
  const enc = state.rleBits === null || !state.wound ? null : rleEncode(COURSE_RLE_IMAGE, state.rleBits);
  return (
    <BitsStrip label="分拣台：精确控制" testId="bits-panel">
      <div className="bk-row">
        <RoundPicker
          testId="d05-rounds"
          value={state.round}
          disabled={autoPlaying}
          onChange={(index) => dispatch({ type: 'selectRound', index })}
          rounds={Array.from({ length: RLE_ROUND + 1 }, (_, i) => ({ label: d05RoundLabel(i), state: d05RoundState(state, i, grade) }))}
        />
        <p className="bk-q">
          {isRle ? (
            <>
              每组 = 1 位颜色 + 长度字段，全 0 表示装满。字段取几位，整张图最短？
            </>
          ) : (
            <>
              每次把<strong>最轻的两组</strong>合成一组，直到只剩一棵树。重的一组挂左边，左边记 0，右边记 1
            </>
          )}
        </p>
      </div>
      {puzzle && sum ? (
        <div className="bk-row">
          <div className="bk-cards">
            {roots.map((r, i) => (
              <button type="button" key={r.id} className="bk-card" data-selected={state.selected === r.id ? 'true' : undefined} disabled={autoPlaying} data-testid={`d05-root-${i}`} onClick={() => dispatch({ type: 'pick', id: r.id })}>
                {rootName(r)}
              </button>
            ))}
          </div>
          <Readout label="剩下几组" testId="d05-count">
            {roots.length}
          </Readout>
          {sum.done ? (
            <>
              <Readout label="编码" tone="gold" testId="d05-codes">
                {Object.entries(sum.codes ?? {})
                  .map(([k, v]) => `${k}=${v}`)
                  .join('  ')}
              </Readout>
              <Readout label={puzzle.percent ? '平均码长' : '总位数'} tone={sum.cost === sum.optimal ? 'green' : 'coral'}>
                {puzzle.percent ? `${((sum.cost as number) / 100).toFixed(2)} 位` : `${sum.cost} 位（定长 ${sum.fixedBits}）`}
              </Readout>
            </>
          ) : null}
          <span className="bk-spacer" />
          <Button variant="quiet" size="sm" disabled={autoPlaying || state.merges[state.round].length === 0} onClick={() => dispatch({ type: 'undo' })} data-testid="d05-undo">
            拆开上一步
          </Button>
          <Button variant="quiet" size="sm" disabled={autoPlaying || state.merges[state.round].length === 0} onClick={() => dispatch({ type: 'resetForest' })} data-testid="d05-reset">
            全部拆开
          </Button>
        </div>
      ) : (
        <div className="bk-row">
          <Segmented
            aria-label="长度字段位数"
            value={state.rleBits ?? 0}
            onChange={(bits) => !autoPlaying && dispatch({ type: 'setRleBits', bits })}
            options={RLE_CHOICES.map((k) => ({ value: k, label: `${k} 位`, testId: `d05-rle-${k}` }))}
          />
          <Button size="sm" disabled={autoPlaying || state.rleBits === null} onClick={() => dispatch({ type: 'wind' })} data-testid="d05-wind">
            卷起来
          </Button>
          <Readout label="分组" testId="d05-rle-groups">
            {enc ? enc.groups.length : '—'}
          </Readout>
          <Readout label="总位数" tone="gold" testId="d05-rle-total">
            {enc ? enc.totalBits : '—'}
          </Readout>
          <span className="faint">{enc ? `原图 ${COURSE_RLE_IMAGE.length} 位` : '先选一个你觉得最省的，再卷起来看'}</span>
        </div>
      )}
    </BitsStrip>
  );
}
