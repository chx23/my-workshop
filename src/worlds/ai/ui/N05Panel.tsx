import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Toggle } from '../../../platform/ui/kit.tsx';
import { MINI_GPT_VOCAB } from '../engine/miniTransformer.ts';
import { focusRound } from '../levels/common.ts';
import { N05_QUESTIONS, N05_ROUNDS, type N05Action, type N05LevelState } from '../levels/N05.runtime.ts';
import { AiStrip, Choice, RoundPicker } from './AiKit.tsx';

export function N05Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<N05LevelState, N05Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const done = [Boolean(state.matchCpu && state.matchAttn), state.peVerified];
  return (
    <AiStrip label="词变成数：精确控制">
      <div className="ak-row">
        <RoundPicker testId="n05-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={N05_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : done[i] ? 'done' : 'todo' }))} />
        <select className="ak-select" aria-label="选一个词" data-testid="n05-word" disabled={autoPlaying} value={state.selected ?? ''} onChange={(e) => dispatch({ type: 'selectToken', id: Number(e.target.value) })}>
          <option value="" disabled>
            选一个词
          </option>
          {MINI_GPT_VOCAB.map((t, id) =>
            id > 2 ? (
              <option key={id} value={id}>
                {t}
              </option>
            ) : null
          )}
        </select>
        {state.round === 0 ? (
          N05_QUESTIONS.map((q) => (
            <span className="ak-line" key={q.key}>
              <span className="ak-note">离「{q.query}」最近</span>
              <Choice label={`离 ${q.query} 最近的词`} testId={`n05-${q.key}`} value={(q.key === 'cpu' ? state.matchCpu : state.matchAttn) || null} disabled={autoPlaying} onChange={(token) => dispatch({ type: 'answer', question: q.key, token })} options={q.candidates.map((c) => ({ value: c, label: c }))} />
            </span>
          ))
        ) : (
          <>
            <Toggle checked={state.pe} onChange={() => !autoPlaying && dispatch({ type: 'togglePe' })} label="加上位置" testId="n05-pe" />
            <Button size="sm" variant="primary" disabled={autoPlaying || !state.pe} onClick={() => dispatch({ type: 'comparePositions' })} data-testid="n05-compare">
              比一比两个座位
            </Button>
          </>
        )}
      </div>
    </AiStrip>
  );
}
