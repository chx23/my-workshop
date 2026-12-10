import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider } from '../../../platform/ui/kit.tsx';
import { STORAGE_BY_ID, checkTower, formatBytes, formatLatency } from '../engine/storage.ts';
import { D06_CACHE, D06_ROUNDS, avgAt, d06RoundState, fmtNs, type D06Action, type D06State } from '../levels/D06.runtime.ts';
import { BitsDock, Readout, RoundPicker } from './BitsKit.tsx';

export function D06Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<D06State, D06Action>) {
  const tower = checkTower(state.order);
  const avg = avgAt(state.hitRate);
  return (
    <BitsDock title="存储层次塔" testId="bits-panel" actions={<span className="faint">越快的越小越贵，所以要分层</span>}>
      <RoundPicker
        testId="d06-rounds"
        value={state.round}
        disabled={autoPlaying}
        onChange={(index) => dispatch({ type: 'selectRound', index })}
        rounds={D06_ROUNDS.map((label, i) => ({ label, state: d06RoundState(state, i, grade) }))}
      />
      {state.round === 0 ? (
        <>
          <p className="bk-q">把五种存储按“最快的在最上面”排好。只能交换相邻的两层。</p>
          <table className="bk-table">
            <tbody>
              {state.order.map((id, i) => {
                const l = STORAGE_BY_ID[id];
                const bad = !tower.ok && (i === tower.firstBad || i === tower.firstBad + 1);
                return (
                  <tr key={id} data-tone={bad ? 'coral' : undefined}>
                    <td>{i + 1}</td>
                    <td>{l.name}</td>
                    <td className="mono">{formatLatency(l.latencyNs)}</td>
                    <td className="mono">{formatBytes(l.capacityBytes)}</td>
                    <td className="mono">${l.dollarsPerGB}/GB</td>
                    <td>
                      {i + 1 < state.order.length ? (
                        <Button variant="quiet" size="sm" disabled={autoPlaying} data-testid={`d06-swap-${i}`} onClick={() => dispatch({ type: 'swap', index: i })}>
                          和下一层交换
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="bk-note" data-tone={tower.ok ? 'green' : 'dim'}>
            {tower.reason}
          </p>
        </>
      ) : (
        <>
          <p className="bk-q">
            命中缓存 {D06_CACHE.hitNs} ns，没命中去内存 {D06_CACHE.missNs} ns。平均 = 命中率 × {D06_CACHE.hitNs} + (1 − 命中率) × {D06_CACHE.missNs}。要让平均不超过 {D06_CACHE.budgetNs} ns，命中率最低是多少？
          </p>
          <div className="bk-row">
            <Slider label="命中率" value={state.hitRate} min={0} max={100} disabled={autoPlaying} format={(v) => `${v}%`} testId="d06-hit" onChange={(value) => dispatch({ type: 'setHitRate', value })} />
            <Readout label="平均访问时间" tone={avg <= D06_CACHE.budgetNs + 1e-9 ? 'green' : 'coral'} testId="d06-avg">
              {fmtNs(avg)}
            </Readout>
            <Button variant="quiet" size="sm" disabled={autoPlaying} data-testid="d06-send" onClick={() => dispatch({ type: 'send' })}>
              发一批请求
            </Button>
          </div>
        </>
      )}
    </BitsDock>
  );
}
