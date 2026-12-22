import { Button } from '../../../platform/ui/kit.tsx';
import type { QuestionCard } from '../scenes/lab/words.ts';

type GuessAction = { readonly type: 'guess'; readonly choice: number } | { readonly type: 'reveal' } | { readonly type: 'forgetGuess' };

/** The question on the back of the parts tray, for keyboard and screen readers. */
export function GuessStrip({ card, dispatch, disabled }: { card: QuestionCard | null; dispatch: (a: GuessAction) => void; disabled: boolean }) {
  if (!card) return null;
  const v = card.verdict;
  const open = v && v.tone !== 'wait';
  return (
    <div className="lg-guess" data-tone={v?.tone ?? 'ask'} data-testid="logic-guess">
      <p className="lg-guess__text" aria-live="polite">
        <strong>{open ? `${v.head}。` : '先猜：'}</strong>
        {open ? v.body : v ? `${v.head}。${v.body}` : card.question}
        {open && v.tone !== 'bad' ? <span className="lg-guess__next">弄坏试试：{card.next}</span> : null}
      </p>
      {open ? (
        <Button size="sm" variant="quiet" disabled={disabled} data-testid="guess-again" onClick={() => dispatch({ type: 'forgetGuess' })}>
          再猜一次
        </Button>
      ) : v ? (
        <Button size="sm" disabled={disabled || !card.ready} data-testid="guess-reveal" onClick={() => dispatch({ type: 'reveal' })}>
          揭晓
        </Button>
      ) : (
        <span className="lg-guess__options">
          {card.options.map((o, i) => (
            <Button key={o} size="sm" variant="quiet" disabled={disabled} data-testid={`guess-${i}`} onClick={() => dispatch({ type: 'guess', choice: i })}>
              {o}
            </Button>
          ))}
        </span>
      )}
    </div>
  );
}
