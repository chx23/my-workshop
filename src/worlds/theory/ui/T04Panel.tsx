import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel, Slider, Tabs } from '../../../platform/ui/kit.tsx';
import { countTours, factorial, sciText, tourLength, validTour } from '../engine/tsp.ts';
import { N_MAX, N_MIN, Q1_CHOICES, Q1_N, Q2_CHOICES, Q2_N, TSP_ROUNDS, bruteSeconds, openLength, solutionOf, type T04Action, type T04State } from '../levels/T04.runtime.ts';
import './theory.css';

function durationText(s: number): string {
  if (s < 1) return '不到 1 秒';
  if (s < 3600) return `${Math.round(s)} 秒`;
  if (s < 86_400 * 2) return `${(s / 3600).toFixed(1)} 小时`;
  if (s < 3.156e7) return `${Math.round(s / 86_400)} 天`;
  return `${(s / 3.156e7).toPrecision(3)} 年`;
}

export function T04Panel({ state, dispatch, autoPlaying }: LevelViewProps<T04State, T04Action>) {
  const tabs = [...TSP_ROUNDS.map((r, i) => ({ value: String(i), label: r.title, testId: `t04-tab-${i}` })), { value: String(TSP_ROUNDS.length), label: '路线爆炸', testId: 't04-tab-growth' }];
  const inMap = state.round < TSP_ROUNDS.length;

  return (
    <ChipPanel
      className="th-dock"
      title={<Tabs aria-label="三部分" value={String(state.round)} onChange={(v) => dispatch({ type: 'round', index: Number(v) })} tabs={tabs} />}
      data-testid="theory-panel"
      bodyClassName="th-dock__body"
    >
      {inMap ? <MapRound state={state} dispatch={dispatch} autoPlaying={autoPlaying} /> : <Growth state={state} dispatch={dispatch} autoPlaying={autoPlaying} />}
    </ChipPanel>
  );
}

function MapRound({ state, dispatch, autoPlaying }: Pick<LevelViewProps<T04State, T04Action>, 'state' | 'dispatch' | 'autoPlaying'>) {
  const r = state.round;
  const { map } = TSP_ROUNDS[r];
  const path = state.paths[r];
  const complete = validTour(map, path);
  const best = solutionOf(r);
  const len = complete ? tourLength(map, path) : openLength(map, path);
  const n = map.names.length;
  return (
    <>
      <p className="th-task">
        从 <strong>{map.names[0]}</strong> 出发，每座城市只去一次，最后回到 {map.names[0]}，找<strong>最短</strong>的路线。点舞台上的城市或下面的按钮。
      </p>
      <div className="th-row">
        <div className="th-cases" role="group" aria-label="城市">
          {map.names.map((name, i) => (
            <button
              key={name}
              type="button"
              className="th-case mono"
              aria-pressed={path.includes(i)}
              disabled={autoPlaying || path.includes(i)}
              data-testid={`t04-city-${i}`}
              onClick={() => dispatch({ type: 'visit', city: i })}
            >
              {name}
            </button>
          ))}
        </div>
        <span className="th-spacer" />
        <Button size="sm" variant="quiet" disabled={autoPlaying || path.length <= 1} onClick={() => dispatch({ type: 'undo' })} data-testid="t04-undo">
          退一步
        </Button>
        <Button size="sm" variant="quiet" disabled={autoPlaying || path.length <= 1} onClick={() => dispatch({ type: 'clearPath' })} data-testid="t04-clear">
          重走
        </Button>
      </div>
      <div className="th-row">
        <span className="mono" data-testid="t04-path">
          {path.map((c) => map.names[c]).join(' → ')}
          {complete ? ` → ${map.names[0]}` : ''}
        </span>
        <span className="th-spacer" />
        <span className="th-note" data-tone={complete ? (len === best.bestLength ? 'green' : 'coral') : undefined} data-testid="t04-length">
          {complete ? (len === best.bestLength ? `全程 ${len}：最短` : `全程 ${len}：还能更短`) : `已走 ${len}，还差 ${n - path.length} 座`}
        </span>
      </div>
      <p className="th-note">
        不同路线共 ({n}−1)!/2 = {String(countTours(n))} 条（一条路线倒着走算同一条）。
      </p>
    </>
  );
}

function Growth({ state, dispatch, autoPlaying }: Pick<LevelViewProps<T04State, T04Action>, 'state' | 'dispatch' | 'autoPlaying'>) {
  const rows = [5, 10, 15, 20].map((k) => ({ k, count: countTours(k), secs: bruteSeconds(k) }));
  return (
    <div className="th-t04g">
      <div className="th-q">
        <Slider label="城市数 n" value={state.n} min={N_MIN} max={N_MAX} onChange={(n) => dispatch({ type: 'setN', n })} disabled={autoPlaying} testId="t04-n" />
        <p className="th-note" data-testid="t04-count">
          ({state.n}−1)!/2 = <span className="mono">{sciText(countTours(state.n))}</span> 条路线；每秒查 10 亿条要 {durationText(bruteSeconds(state.n))}
        </p>
        <table className="th-table-plain">
          <thead>
            <tr>
              <th>n</th>
              <th>(n−1)!</th>
              <th>不同路线</th>
              <th>穷举耗时</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.k}>
                <td className="mono">{row.k}</td>
                <td className="mono">{sciText(factorial(row.k - 1))}</td>
                <td className="mono">{sciText(row.count)}</td>
                <td>{durationText(row.secs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="th-q">
        <p className="th-q__text">{Q1_N} 座城市时，不同路线大约有多少条？</p>
        <div className="th-choices">
          {Q1_CHOICES.map((e, i) => (
            <button key={e} type="button" className="th-choice" aria-pressed={state.q1 === i} disabled={autoPlaying} data-testid={`t04-q1-${i}`} onClick={() => dispatch({ type: 'q1', index: i })}>
              10 的 {e} 次方
            </button>
          ))}
        </div>
        <p className="th-q__text">{Q2_N} 座城市，电脑每秒查 10 亿条路线，穷举要多久？</p>
        <div className="th-choices">
          {Q2_CHOICES.map((t, i) => (
            <button key={t} type="button" className="th-choice" aria-pressed={state.q2 === i} disabled={autoPlaying} data-testid={`t04-q2-${i}`} onClick={() => dispatch({ type: 'q2', index: i })}>
              {t}
            </button>
          ))}
        </div>
        <p className="th-note">可要是有人递给你一条路线，量一下它够不够短却很快：这就是“NP：容易验证”。</p>
      </div>
    </div>
  );
}
