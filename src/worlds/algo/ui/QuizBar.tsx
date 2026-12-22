import { Button } from '../../../platform/ui/kit.tsx';
import { isCorrect, slotOf, type Quiz, type QuizAction, type QuizQuestion } from '../levels/quiz.ts';
import { solved, useAsk } from './ask.ts';

/**
 * The slip on the reading desk, for the keyboard: the open question in full, every number field
 * at hand, and the same stamp.
 */
export function QuizBar({ questions, quiz, dispatch, disabled, waits, onOpen }: { questions: readonly QuizQuestion[]; quiz: Quiz; dispatch: (a: QuizAction) => void; disabled?: boolean; /** Questions that are not open yet, with the reason. */ waits?: Readonly<Record<string, string>>; onOpen?: (id: string) => void }) {
  const { question: q, open } = useAsk(questions, quiz);
  const turn = (id: string) => {
    open(id);
    onOpen?.(id);
  };
  const slot = slotOf(quiz, q.id);
  const ok = solved(q, quiz);
  return (
    <div className="aq" data-testid="algo-quiz">
      <ol className="aq__row">
        {questions.map((x, k) => (
          <Item key={x.id} q={x} n={k + 1} quiz={quiz} here={x.id === q.id} disabled={disabled || waits?.[x.id] !== undefined} dispatch={dispatch} onOpen={() => turn(x.id)} />
        ))}
      </ol>
      <p className="aq__prompt" data-state={!slot.locked ? 'open' : ok ? 'right' : 'wrong'}>
        {waits?.[q.id] ?? (ok && q.explain ? q.explain() : q.prompt)}
      </p>
    </div>
  );
}

function Item({ q, n, quiz, here, disabled, dispatch, onOpen }: { q: QuizQuestion; n: number; quiz: Quiz; here: boolean; disabled?: boolean; dispatch: (a: QuizAction) => void; onOpen: () => void }) {
  const s = slotOf(quiz, q.id);
  const ok = s.locked && isCorrect(q, s.value);
  const choice = q.kind === 'choice';
  return (
    <li className="aq__item" data-state={!s.locked ? 'open' : ok ? 'right' : 'wrong'} data-here={here || undefined} data-testid={`quiz-${q.id}`}>
      <button type="button" className="aq__num mono" aria-pressed={here} title={q.prompt} onClick={onOpen}>
        {n}
      </button>
      {choice && here
        ? q.options?.map((o) => (
            <button key={o.value} type="button" className="aq__choice" aria-pressed={s.value === o.value} disabled={disabled || s.locked} data-testid={`quiz-${q.id}-opt-${o.value}`} onClick={() => dispatch({ type: 'answer', id: q.id, value: o.value })}>
              {o.label}
            </button>
          ))
        : null}
      {!choice ? (
        <input
          className="aq__input mono"
          value={s.value}
          size={q.chars ?? (q.kind === 'number' ? 6 : 14)}
          placeholder={q.placeholder ?? (q.kind === 'sequence' ? '用空格隔开' : q.unit ? `填几${q.unit}` : '填数字')}
          disabled={disabled || s.locked}
          aria-label={q.prompt}
          data-testid={`quiz-${q.id}-input`}
          onChange={(e) => dispatch({ type: 'answer', id: q.id, value: e.target.value })}
          onFocus={onOpen}
          onKeyDown={(e) => e.key === 'Enter' && dispatch({ type: 'commit', id: q.id })}
        />
      ) : null}
      {choice && !here ? null : !s.locked ? (
        <Button size="sm" disabled={disabled || s.value.trim() === ''} data-testid={`quiz-${q.id}-commit`} onClick={() => dispatch({ type: 'commit', id: q.id })}>
          确认
        </Button>
      ) : ok ? (
        <span className="aq__verdict aq__verdict--ok">对了</span>
      ) : (
        <Button size="sm" variant="quiet" disabled={disabled} data-testid={`quiz-${q.id}-retry`} onClick={() => dispatch({ type: 'retry', id: q.id })}>
          再试一次
        </Button>
      )}
    </li>
  );
}
