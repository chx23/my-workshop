import { Fragment } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { RUN_LENGTH, STORAGE_BY_ID, checkTower, formatBytes, formatLatency, humanScale, runAccesses } from '../engine/storage.ts';
import { D06_CACHE, D06_ROUNDS, d06RoundState, fmtNs, type D06Action, type D06State } from '../levels/D06.runtime.ts';
import { BitsStrip, Readout, RoundPicker } from './BitsKit.tsx';

export function D06Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D06State, D06Action>) {
  const tower = checkTower(state.order);
  const measured = state.runs[state.runs.length - 1] === state.hitRate ? runAccesses(state.hitRate, D06_CACHE.hitNs, D06_CACHE.missNs) : null;
  return (
    <BitsStrip label="存储楼：精确控制" testId="bits-panel">
      <div className="bk-row">
        <RoundPicker
          testId="d06-rounds"
          value={state.round}
          disabled={autoPlaying}
          onChange={(index) => dispatch({ type: 'selectRound', index })}
          rounds={D06_ROUNDS.map((label, i) => ({ label, state: d06RoundState(state, i, grade) }))}
        />
        <p className="bk-q">
          {state.round === 0 ? (
            <>这张图先放在{STORAGE_BY_ID[state.home].name}。把最快的一层放到顶上，越往下越慢、越大、越便宜，再派人逐层计时</>
          ) : (
            <>
              要的数在缓存里就是命中，{D06_CACHE.hitNs} ns；没命中去主存取，{D06_CACHE.missNs} ns。要让平均<strong>不超过 {D06_CACHE.budgetNs} ns</strong>，命中率最低是多少？
            </>
          )}
        </p>
      </div>
      {state.round === 0 ? (
        <div className="bk-row">
          <div className="bk-floors" role="group" aria-label="从顶层到地下">
            {state.order.map((id, i) => {
              const l = STORAGE_BY_ID[id];
              const bad = state.timed && !tower.ok && (i === tower.firstBad || i === tower.firstBad + 1);
              return (
                <Fragment key={id}>
                  <div className="bk-floor" data-tone={bad ? 'coral' : undefined}>
                    <strong>{l.name}</strong>
                    <span className="mono">{state.timed ? `${formatLatency(l.latencyNs)}，${formatBytes(l.capacityBytes)}` : formatBytes(l.capacityBytes)}</span>
                  </div>
                  {i + 1 < state.order.length ? (
                    <button type="button" className="bk-swap" disabled={autoPlaying} data-testid={`d06-swap-${i}`} aria-label={`${l.name}和${STORAGE_BY_ID[state.order[i + 1]].name}交换`} onClick={() => dispatch({ type: 'swap', index: i })}>
                      换
                    </button>
                  ) : null}
                </Fragment>
              );
            })}
          </div>
          <Button size="sm" disabled={autoPlaying} data-testid="d06-time" onClick={() => dispatch({ type: 'time' })}>
            逐层计时
          </Button>
          {state.timed ? (
            <p className="bk-note" data-tone={tower.ok ? 'green' : 'coral'} data-testid="d06-tower">
              {tower.ok ? `寄存器算 1 秒，机械硬盘就要 ${humanScale(STORAGE_BY_ID.hdd.latencyNs)}` : tower.reason}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="bk-row">
          <Slider label="命中率" value={state.hitRate} min={0} max={100} disabled={autoPlaying} format={(v) => `${v}%`} testId="d06-hit" onChange={(value) => dispatch({ type: 'setHitRate', value })} />
          <Button size="sm" disabled={autoPlaying} data-testid="d06-send" onClick={() => dispatch({ type: 'send' })}>
            送出 {RUN_LENGTH} 次访问
          </Button>
          <Readout label="总时间" testId="d06-total">
            {measured ? fmtNs(measured.totalNs) : '—'}
          </Readout>
          <Readout label="量出的平均" tone={!measured ? 'dim' : measured.averageNs <= D06_CACHE.budgetNs + 1e-9 ? 'green' : 'coral'} testId="d06-avg">
            {measured ? fmtNs(measured.averageNs) : '—'}
          </Readout>
          <span className="faint">
            拓展公式：平均 = 命中率 × {D06_CACHE.hitNs} + (1 − 命中率) × {D06_CACHE.missNs}
          </span>
        </div>
      )}
    </BitsStrip>
  );
}
