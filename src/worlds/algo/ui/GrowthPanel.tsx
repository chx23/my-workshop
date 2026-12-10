import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipPanel, Slider } from '../../../platform/ui/kit.tsx';
import { compactCount, GROWTH, humanTime, steps } from '../engine/growth.ts';
import { GROWTH_QUESTIONS, N_MAX, N_MIN, STEPS_PER_SECOND, type GrowthAction, type GrowthState } from '../levels/growthRuntime.ts';
import { QuizList } from './QuizList.tsx';
import './algo.css';

/** A05 dock: the n slider and the growth table for the current n. */
export function GrowthPanel({ state, dispatch, autoPlaying }: LevelViewProps<GrowthState, GrowthAction>) {
  return (
    <div className="ad" data-testid="algo-panel">
      <ChipPanel className="ad__main" title="增长表">
        <div className="ad__col">
          <Slider label="数据量 n" value={state.n} min={N_MIN} max={N_MAX} onChange={(n) => dispatch({ type: 'n', n })} disabled={autoPlaying} testId="growth-n" />
          <table className="atable" data-testid="growth-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>增长</th>
                <th>步数</th>
                <th>每秒 10⁶ 步要多久</th>
                <th style={{ textAlign: 'left' }}>课件里的例子</th>
              </tr>
            </thead>
            <tbody>
              {GROWTH.map((g) => {
                const v = steps(g.id, state.n);
                return (
                  <tr key={g.id}>
                    <td style={{ textAlign: 'left' }}>{g.label}</td>
                    <td>{compactCount(v)}</td>
                    <td data-tone={v > STEPS_PER_SECOND ? 'coral' : undefined}>{humanTime(v, STEPS_PER_SECOND)}</td>
                    <td style={{ textAlign: 'left', fontFamily: 'var(--font-ui)' }}>{g.example}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ChipPanel>
      <ChipPanel className="ad__quiz" title="先算，再拖滑块验证">
        <QuizList questions={GROWTH_QUESTIONS} quiz={state.quiz} dispatch={dispatch} disabled={autoPlaying} />
      </ChipPanel>
    </div>
  );
}
