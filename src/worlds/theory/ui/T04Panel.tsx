import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Slider, Tabs } from '../../../platform/ui/kit.tsx';
import { countTours, sciText, tourLength, validTour } from '../engine/tsp.ts';
import { durationText, raised, takes } from '../levels/scale.ts';
import { N_MAX, N_MIN, Q1_CHOICES, Q1_N, Q2_CHOICES, Q2_N, TSP_ROUNDS, bruteSeconds, openLength, solutionOf, type T04Action, type T04State } from '../levels/T04.runtime.ts';
import { Strip } from './TmKit.tsx';

type Props = Pick<LevelViewProps<T04State, T04Action>, 'state' | 'dispatch' | 'autoPlaying'>;

export function T04Panel({ state, dispatch, autoPlaying }: LevelViewProps<T04State, T04Action>) {
  const tabs = [...TSP_ROUNDS.map((r, i) => ({ value: String(i), label: r.title, testId: `t04-tab-${i}` })), { value: String(TSP_ROUNDS.length), label: '路线爆炸', testId: 't04-tab-growth' }];
  const picker = <Tabs aria-label="三部分" value={String(state.round)} onChange={(v) => dispatch({ type: 'round', index: Number(v) })} tabs={tabs} />;
  return (
    <Strip label="旅行商：精确控制">
      {state.round < TSP_ROUNDS.length ? (
        <>
          <div className="th-row">
            {picker}
            <MapControls state={state} dispatch={dispatch} autoPlaying={autoPlaying} />
          </div>
          <MapStatus state={state} />
        </>
      ) : (
        <>
          <div className="th-row">
            {picker}
            <Growth state={state} dispatch={dispatch} autoPlaying={autoPlaying} />
          </div>
          <Questions state={state} dispatch={dispatch} autoPlaying={autoPlaying} />
        </>
      )}
    </Strip>
  );
}

function MapControls({ state, dispatch, autoPlaying }: Props) {
  const r = state.round;
  const { map } = TSP_ROUNDS[r];
  const path = state.paths[r];
  return (
    <>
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
      <Button size="sm" disabled={autoPlaying || state.surveyed[r]} onClick={() => dispatch({ type: 'survey' })} data-testid="t04-survey">
        让机器全量一遍
      </Button>
    </>
  );
}

function MapStatus({ state }: { state: T04State }) {
  const r = state.round;
  const { map } = TSP_ROUNDS[r];
  const path = state.paths[r];
  const complete = validTour(map, path);
  const best = solutionOf(r);
  const len = complete ? tourLength(map, path) : openLength(map, path);
  const n = map.names.length;
  return (
    <div className="th-row">
      <span className="mono" data-testid="t04-path">
        {path.map((c) => map.names[c]).join(' → ')}
        {complete ? ` → ${map.names[0]}` : ''}
      </span>
      <span className="th-note" data-tone={complete ? (len === best.bestLength ? 'green' : 'coral') : undefined} data-testid="t04-length">
        {complete ? (len === best.bestLength ? `全程 ${len}：最短` : `全程 ${len}：还能更短`) : `已走 ${len}，还差 ${n - path.length} 座`}
      </span>
      <span className="th-spacer" />
      <span className="th-note">
        不同路线共 ({n}−1)!/2 = {String(countTours(n))} 条，倒着走算同一条
      </span>
    </div>
  );
}

function Growth({ state, dispatch, autoPlaying }: Props) {
  return (
    <>
      <Slider label="城市数 n" value={state.n} min={N_MIN} max={N_MAX} onChange={(n) => dispatch({ type: 'setN', n })} disabled={autoPlaying} testId="t04-n" />
      <span className="th-note" data-testid="t04-count">
        ({state.n}−1)!/2 = <span className="mono">{raised(sciText(countTours(state.n)))}</span> 条；每秒查 10 亿条，{takes(durationText(bruteSeconds(state.n)))}
      </span>
    </>
  );
}

function Questions({ state, dispatch, autoPlaying }: Props) {
  return (
    <div className="th-row">
      <span className="th-label">{Q1_N} 座城市的路线数</span>
      <div className="th-choices" role="group" aria-label={`${Q1_N} 座城市的路线数`}>
        {Q1_CHOICES.map((e, i) => (
          <button key={e} type="button" className="th-choice" aria-pressed={state.q1 === i} disabled={autoPlaying} data-testid={`t04-q1-${i}`} onClick={() => dispatch({ type: 'q1', index: i })}>
            10 的 {e} 次方
          </button>
        ))}
      </div>
      <span className="th-label">{Q2_N} 座城市要查多久</span>
      <div className="th-choices" role="group" aria-label={`${Q2_N} 座城市要查多久`}>
        {Q2_CHOICES.map((t, i) => (
          <button key={t} type="button" className="th-choice" aria-pressed={state.q2 === i} disabled={autoPlaying} data-testid={`t04-q2-${i}`} onClick={() => dispatch({ type: 'q2', index: i })}>
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}
