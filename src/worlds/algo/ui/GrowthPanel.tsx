import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel } from '../../../platform/ui/kit.tsx';
import { GROWTH, compactCount, humanTime, steps } from '../engine/growth.ts';
import { GROWTH_QUESTIONS, N_MAX, N_MIN, STEPS_PER_SECOND, asked, type GrowthAction, type GrowthState } from '../levels/growthRuntime.ts';
import { QuizBar } from './QuizBar.tsx';
import './algo.css';

export function GrowthPanel({ state, dispatch, autoPlaying }: LevelViewProps<GrowthState, GrowthAction>) {
  return (
    <ChipPanel className="ad" aria-label="增长：精确控制" data-testid="algo-panel">
      <div className="ad__row">
        <label className="ad__field ad__field--wide">
          数据量 n
          <input type="range" min={N_MIN} max={N_MAX} value={state.n} disabled={autoPlaying} data-testid="growth-n" onChange={(e) => dispatch({ type: 'n', n: Number(e.target.value) })} />
          <b className="mono">{state.n}</b>
        </label>
        <table className="atable" data-testid="growth-table">
          <tbody>
            <tr>
              <th>步数</th>
              {GROWTH.map((g) => (
                <td key={g.id} title={g.example}>
                  {g.label} <b>{asked(state, g.id) ? '？' : compactCount(steps(g.id, state.n))}</b>
                </td>
              ))}
            </tr>
            <tr>
              <th>每秒 10⁶ 步要</th>
              {GROWTH.map((g) => {
                const v = steps(g.id, state.n);
                return (
                  <td key={g.id} data-tone={v > STEPS_PER_SECOND ? 'coral' : undefined}>
                    {asked(state, g.id) ? '？' : humanTime(v, STEPS_PER_SECOND)}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      <QuizBar questions={GROWTH_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
    </ChipPanel>
  );
}
