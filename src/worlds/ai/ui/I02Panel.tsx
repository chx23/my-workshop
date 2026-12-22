import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button } from '../../../platform/ui/kit.tsx';
import { BIASES } from '../engine/search/estimate.ts';
import { formatBoard, manhattan, tileDistances } from '../engine/search/puzzle.ts';
import { focusRound } from '../levels/common.ts';
import { BIAS_ZH, HEURISTICS, HEURISTIC_KEY, HEURISTIC_ZH, I02_BUDGET, I02_GUESSES, I02_ROUNDS, MODES, MODE_KEY, MODE_ZH, SCORE_BOARDS, configName, runConfig, type I02Action, type I02State } from '../levels/I02.runtime.ts';
import { AiStrip, Choice, Readout, RoundPicker } from './AiKit.tsx';

type Props = LevelViewProps<I02State, I02Action>;

function ScoreRound({ state, dispatch, autoPlaying }: Props) {
  return (
    <>
      {SCORE_BOARDS.map((b, i) => {
        const v = state.scores[i];
        const set = (value: number) => dispatch({ type: 'setScore', index: i, value: Math.max(0, Math.min(40, value)) });
        return (
          <span key={i} className="ak-line">
            <span className="mono">{formatBoard(b)}</span>
            <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => set((v ?? 0) - 1)} data-testid={`i02-dec-${i}`} aria-label={`棋盘 ${i + 1} 减一格`}>
              −
            </Button>
            <Readout label="" tone={v === null ? 'dim' : v === manhattan(b) ? 'green' : 'gold'} testId={`i02-score-${i}`}>
              {v ?? '?'}
            </Readout>
            <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => set((v ?? 0) + 1)} data-testid={`i02-inc-${i}`} aria-label={`棋盘 ${i + 1} 加一格`}>
              +
            </Button>
          </span>
        );
      })}
      <select
        className="ak-select"
        aria-label="看一块棋子离家几格"
        data-testid="i02-tile"
        disabled={autoPlaying}
        value={state.tile ? `${state.tile.board}-${state.tile.index}` : ''}
        onChange={(e) => {
          const [board, index] = e.target.value.split('-').map(Number);
          dispatch({ type: 'inspectTile', board, index });
        }}
      >
        <option value="" disabled>
          量一块棋子
        </option>
        {SCORE_BOARDS.map((b, i) => (
          <optgroup key={i} label={`棋盘 ${i + 1}`}>
            {b.map((v, j) =>
              v ? (
                <option key={j} value={`${i}-${j}`}>
                  棋盘 {i + 1} 的 {v} 号
                </option>
              ) : null
            )}
          </optgroup>
        ))}
      </select>
      {state.tile && (
        <span role="status" className="ak-note" data-testid="i02-distance">
          棋盘 {state.tile.board + 1} 的 {SCORE_BOARDS[state.tile.board][state.tile.index]} 号棋子离目标 {tileDistances(SCORE_BOARDS[state.tile.board])[state.tile.index]} 格
        </span>
      )}
    </>
  );
}

function RunRound({ state, dispatch, autoPlaying }: Props) {
  const off = autoPlaying || state.heuristic === 'none';
  return (
    <>
      <Choice label="估计方法" testId="i02-heuristic" value={state.heuristic} disabled={autoPlaying} onChange={(heuristic) => dispatch({ type: 'setHeuristic', heuristic })} options={HEURISTICS.map((h) => ({ value: h, label: h === 'misplaced' ? HEURISTIC_KEY[h] : `${HEURISTIC_KEY[h]}（${HEURISTIC_ZH[h]}）` }))} />
      <Choice label="排队依据" testId="i02-mode" value={state.heuristic === 'none' ? null : state.mode} disabled={off} onChange={(mode) => dispatch({ type: 'setMode', mode })} options={MODES.map((m) => ({ value: m, label: `${MODE_KEY[m]}（${MODE_ZH[m]}）` }))} />
      <Choice label="估计值怎么用" testId="i02-bias" value={state.heuristic === 'none' ? null : state.bias} disabled={off} onChange={(bias) => dispatch({ type: 'setBias', bias })} options={BIASES.map((v) => ({ value: v, label: BIAS_ZH[v] }))} />
      <Button variant="primary" size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'run' })} data-testid="i02-run">
        开始搜
      </Button>
      <span className="ak-line">
        <span className="ak-note">先猜最省要看</span>
        <Choice label="先猜：看着估计搜，最省要翻看多少个局面" testId="i02-guess" value={state.guess} disabled={autoPlaying} onChange={(guess) => dispatch({ type: 'setGuess', guess })} options={I02_GUESSES} />
      </span>
    </>
  );
}

export function I02Panel(props: Props) {
  const { state, dispatch, autoPlaying, grade } = props;
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [state.scores.every((v, i) => v === manhattan(SCORE_BOARDS[i])), state.runs.length > 0];
  return (
    <AiStrip label="带估计的搜索：精确控制">
      <div className="ak-row">
        <RoundPicker testId="i02-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={I02_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
        {state.round === 0 ? <ScoreRound {...props} /> : <RunRound {...props} />}
      </div>
      {state.round === 1 && state.runs.length > 0 ? (
        <div className="ak-chips" data-testid="i02-runs">
          {state.runs.slice(-4).map((c, i) => {
            const r = runConfig(c);
            const len = r.goalId === null ? null : r.path.length - 1;
            return (
              <span key={i} className="ak-note" data-tone={len === 11 && r.order.length <= I02_BUDGET ? 'green' : undefined}>
                {configName(c)}：展开 {r.order.length} 个，{len === null ? '没找到' : `走 ${len} 步`}
              </span>
            );
          })}
        </div>
      ) : null}
    </AiStrip>
  );
}
