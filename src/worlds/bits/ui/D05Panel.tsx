import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented } from '../../../platform/ui/kit.tsx';
import { COURSE_RLE_IMAGE, rleEncode, type HuffTree } from '../engine/compression.ts';
import { D05_PUZZLES, RLE_CHOICES, RLE_ROUND, d05RoundLabel, d05RoundState, summarizeForest, type D05Action, type D05State } from '../levels/D05.runtime.ts';
import { BitsDock, Readout, RoundPicker } from './BitsKit.tsx';

function rootName(t: HuffTree): string {
  return t.kind === 'leaf' ? `${t.symbol} ${t.weight}` : `子树 ${t.weight}`;
}

export function D05Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D05State, D05Action>) {
  const isRle = state.round === RLE_ROUND;
  const puzzle = isRle ? null : D05_PUZZLES[state.round];
  const roots = isRle ? [] : state.forests[state.round];
  const sum = isRle ? null : summarizeForest(state, state.round);
  const enc = state.rleBits === null ? null : rleEncode(COURSE_RLE_IMAGE, state.rleBits);
  return (
    <BitsDock
      title="哈夫曼森林"
      testId="bits-panel"
      actions={
        isRle ? null : (
          <>
            <Button variant="quiet" size="sm" disabled={autoPlaying || state.merges[state.round].length === 0} onClick={() => dispatch({ type: 'undo' })} data-testid="d05-undo">
              撤销一步
            </Button>
            <Button variant="quiet" size="sm" disabled={autoPlaying || state.merges[state.round].length === 0} onClick={() => dispatch({ type: 'resetForest' })} data-testid="d05-reset">
              重新种
            </Button>
          </>
        )
      }
    >
      <RoundPicker
        testId="d05-rounds"
        value={state.round}
        disabled={autoPlaying}
        onChange={(index) => dispatch({ type: 'selectRound', index })}
        rounds={Array.from({ length: RLE_ROUND + 1 }, (_, i) => ({ label: d05RoundLabel(i), state: d05RoundState(state, i, grade) }))}
      />
      {puzzle && sum ? (
        <>
          <p className="bk-q">
            每次挑<strong>权重最小的两棵</strong>合并成一棵，直到只剩一棵树。重的一边记 0，轻的一边记 1。可以点场景里的方块，也可以点下面的子树。
          </p>
          <div className="bk-cards">
            {roots.map((r, i) => (
              <button
                type="button"
                key={r.id}
                className="bk-card"
                data-selected={state.selected === r.id ? 'true' : undefined}
                disabled={autoPlaying}
                data-testid={`d05-root-${i}`}
                onClick={() => dispatch({ type: 'pick', id: r.id })}
              >
                {rootName(r)}
              </button>
            ))}
          </div>
          <div className="bk-row">
            <Readout label="剩下几棵" testId="d05-count">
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
          </div>
        </>
      ) : (
        <>
          <p className="bk-q">
            游程编码每组 = 1 位颜色 + k 位长度（全 0 表示 2<sup>k</sup>），太长的游程要拆成几组。k 取几位，整张图最短？
          </p>
          <div className="bk-row">
            <Segmented
              aria-label="长度字段位数"
              value={state.rleBits ?? 0}
              onChange={(bits) => !autoPlaying && dispatch({ type: 'setRleBits', bits })}
              options={RLE_CHOICES.map((k) => ({ value: k, label: `${k} 位`, testId: `d05-rle-${k}` }))}
            />
            <Readout label="分组" testId="d05-rle-groups">
              {enc ? enc.groups.length : '—'}
            </Readout>
            <Readout label="总位数" tone="gold" testId="d05-rle-total">
              {enc ? enc.totalBits : '—'}
            </Readout>
          </div>
        </>
      )}
    </BitsDock>
  );
}
