import data from './exam.json' with { type: 'json' };
import { runRound, totalOps, type Controller, type Ending, type Round } from './controller.ts';
import { PIXELS } from './readers.ts';
import { shuffle } from './solver.ts';

/**
 * Twelve boards of digits written by people the readers have never met (MNIST test pictures),
 * chosen by `scripts/train/exam.py`: seven plain ones, four with a digit the small network misreads
 * on its own, and one that stays doubtful even with the rule.
 */
export interface ExamBoard {
  readonly board: readonly number[];
  /** Picture of digit d at index d − 1. */
  readonly pictures: readonly Float32Array[];
}

function unpack(text: string): Float32Array[] {
  const raw = atob(text);
  return Array.from({ length: 8 }, (_, d) =>
    Float32Array.from({ length: PIXELS }, (_, i) => {
      const at = d * PIXELS + i;
      const byte = raw.charCodeAt(at >> 1);
      return (at & 1 ? byte & 15 : byte >> 4) / 15;
    })
  );
}

export const EXAM: readonly ExamBoard[] = data.boards.map((b, i) => ({ board: shuffle(data.seed + i * 7919, 60 + i), pictures: unpack(b.pixels) }));
/** Work allowed per board, averaged over the twelve. */
export const BUDGET = 500_000;
export const MAY_ASK = 1;

export interface ExamReport {
  readonly endings: readonly Ending[];
  readonly average: number;
  readonly passed: boolean;
}

export const examRound = (i: number, c: Controller): Round => runRound(EXAM[i].board, EXAM[i].pictures, c);

export function report(rounds: readonly Round[]): ExamReport {
  const endings = rounds.map((r) => r.ending);
  const average = rounds.reduce((s, r) => s + totalOps(r), 0) / Math.max(1, rounds.length);
  const failed = endings.filter((e) => e !== 'done' && e !== 'asked').length;
  const asked = endings.filter((e) => e === 'asked').length;
  return { endings, average, passed: rounds.length === EXAM.length && failed === 0 && asked <= MAY_ASK && average <= BUDGET };
}
