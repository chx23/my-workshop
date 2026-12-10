import { Button } from '../../../platform/ui/kit.tsx';
import { isCorrect, slotOf, type Quiz, type QuizAction, type QuizQuestion } from '../levels/quiz.ts';

/**
 * Predict-then-verify questions. Each row: prompt, input (or choice buttons), 确认预测.
 * After committing the row shows whether the engine agrees and, if not, offers a retry.
 */
export function QuizList({
  questions,
  quiz,
  dispatch,
  disabled,
  active,
  onFocus,
}: {
  questions: readonly QuizQuestion[];
  quiz: Quiz;
  dispatch: (a: QuizAction) => void;
  disabled?: boolean;
  /** Highlighted question id (the one the stage is showing). */
  active?: string;
  onFocus?: (id: string) => void;
}) {
  return (
    <ol className="aq" data-testid="algo-quiz">
      {questions.map((q, k) => {
        const s = slotOf(quiz, q.id);
        const ok = s.locked && isCorrect(q, s.value);
        const state = !s.locked ? 'open' : ok ? 'right' : 'wrong';
        return (
          <li key={q.id} className="aq__item" data-state={state} data-active={active === q.id ? 'true' : undefined} data-testid={`quiz-${q.id}`}>
            <p className="aq__prompt" onClick={onFocus ? () => onFocus(q.id) : undefined}>
              <span className="aq__num mono">{k + 1}</span>
              {q.prompt}
            </p>
            <div className="aq__row">
              {q.kind === 'choice' ? (
                <div className="aq__choices" role="group" aria-label={q.prompt}>
                  {q.options?.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      className="aq__choice"
                      aria-pressed={s.value === o.value}
                      disabled={disabled || s.locked}
                      data-testid={`quiz-${q.id}-opt-${o.value}`}
                      onClick={() => dispatch({ type: 'answer', id: q.id, value: o.value })}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              ) : (
                <input
                  className="aq__input mono"
                  value={s.value}
                  placeholder={q.placeholder ?? (q.kind === 'sequence' ? '用空格隔开' : '填数字')}
                  disabled={disabled || s.locked}
                  aria-label={q.prompt}
                  data-testid={`quiz-${q.id}-input`}
                  onChange={(e) => dispatch({ type: 'answer', id: q.id, value: e.target.value })}
                  onFocus={onFocus ? () => onFocus(q.id) : undefined}
                  onKeyDown={(e) => e.key === 'Enter' && dispatch({ type: 'commit', id: q.id })}
                />
              )}
              {q.unit ? <span className="faint">{q.unit}</span> : null}
              {!s.locked ? (
                <Button size="sm" disabled={disabled || s.value.trim() === ''} data-testid={`quiz-${q.id}-commit`} onClick={() => dispatch({ type: 'commit', id: q.id })}>
                  确认预测
                </Button>
              ) : ok ? (
                <span className="aq__verdict aq__verdict--ok">对了</span>
              ) : (
                <>
                  <span className="aq__verdict aq__verdict--bad">不对</span>
                  <Button size="sm" variant="quiet" disabled={disabled} data-testid={`quiz-${q.id}-retry`} onClick={() => dispatch({ type: 'retry', id: q.id })}>
                    再试一次
                  </Button>
                </>
              )}
            </div>
            {ok && q.explain ? <p className="aq__explain">{q.explain()}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}
