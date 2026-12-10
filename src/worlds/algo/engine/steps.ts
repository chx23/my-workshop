/**
 * The uniform step stream of the algo world. Every algorithm in this engine is a generator
 * that yields `StepEvent`s and returns a typed result. The 3D replay walks the events with a
 * cursor, "predict the next step" grading compares the player's choice with the next event,
 * and the unit tests assert on the very same stream. See docs/specs/algo-engine.md.
 */

export type Outcome = 'lt' | 'gt' | 'eq';

interface Base {
  /** Plain-language caption of this step (Chinese, shown in the replay). */
  readonly note: string;
}

export type StepEvent =
  /* searching: the target was compared with list[index]; outcome is target vs entry */
  | (Base & { readonly kind: 'probe'; readonly index: number; readonly lo: number; readonly hi: number; readonly outcome: Outcome; readonly comparisons: number })
  | (Base & { readonly kind: 'found'; readonly index: number; readonly comparisons: number })
  | (Base & { readonly kind: 'missing'; readonly comparisons: number })
  /* sorting: A[j-1] > A[j] was tested; `swap` says whether it held */
  | (Base & { readonly kind: 'compare'; readonly j: number; readonly swap: boolean; readonly comparisons: number })
  | (Base & { readonly kind: 'swap'; readonly i: number; readonly j: number; readonly array: readonly number[] })
  | (Base & { readonly kind: 'pass'; readonly pass: number; readonly picked: number; readonly insertAt: number; readonly array: readonly number[]; readonly comparisons: number; readonly swaps: number })
  /* recursion: frames are numbered in call order; depth 0 is the first activation */
  | (Base & { readonly kind: 'call'; readonly frame: number; readonly depth: number; readonly proc: string; readonly arg: number; readonly line: number })
  | (Base & { readonly kind: 'test'; readonly frame: number; readonly depth: number; readonly line: number; readonly result: boolean })
  | (Base & { readonly kind: 'print'; readonly frame: number; readonly depth: number; readonly line: number; readonly value: number; readonly output: readonly number[] })
  | (Base & { readonly kind: 'return'; readonly frame: number; readonly depth: number; readonly value: number | null })
  | (Base & { readonly kind: 'overflow'; readonly depth: number })
  /* loops (flowchart walk) */
  | (Base & { readonly kind: 'node'; readonly node: 'init' | 'test' | 'body' | 'end'; readonly count: number; readonly result?: boolean; readonly printed?: number })
  /* array layout */
  | (Base & { readonly kind: 'place'; readonly i: number; readonly j: number; readonly address: number; readonly offset: number })
  /* linked list traversal */
  | (Base & { readonly kind: 'visit'; readonly address: number; readonly name: string; readonly next: number | null })
  | (Base & { readonly kind: 'broken'; readonly address: number | null; readonly reason: 'cycle' | 'bad-pointer' })
  /* stack and queue */
  | (Base & { readonly kind: 'push' | 'pop' | 'enqueue' | 'dequeue'; readonly value: string | null; readonly slot: number; readonly ok: boolean })
  /* tree traversal */
  | (Base & { readonly kind: 'tvisit'; readonly index: number; readonly label: string; readonly order: readonly string[] })
  /* sequential-file merge */
  | (Base & { readonly kind: 'take'; readonly from: 0 | 1; readonly key: number; readonly out: number; readonly compared: boolean; readonly comparisons: number })
  /* hashing */
  | (Base & { readonly kind: 'hash'; readonly key: number; readonly bucket: number; readonly collision: boolean; readonly depth: number; readonly collisions: number });

export type StepKind = StepEvent['kind'];
/** The event shape(s) carrying kind K (members may share one shape across several kinds). */
export type EventOf<K extends StepKind> = StepEvent extends infer E ? (E extends { readonly kind: infer EK } ? (K extends EK ? E & { readonly kind: K } : never) : never) : never;

export interface Trace<R> {
  readonly events: readonly StepEvent[];
  readonly result: R;
}

/** Drains a step generator into a trace. `limit` guards against runaway generators. */
export function collect<R>(gen: Generator<StepEvent, R, void>, limit = 100_000): Trace<R> {
  const events: StepEvent[] = [];
  for (;;) {
    const r = gen.next();
    if (r.done) return { events, result: r.value };
    events.push(r.value);
    if (events.length > limit) throw new Error(`step limit ${limit} exceeded`);
  }
}

/** Events of one kind, in stream order. */
export function eventsOf<K extends StepKind>(events: readonly StepEvent[], kind: K): EventOf<K>[] {
  return events.filter((e): e is EventOf<K> => e.kind === kind);
}

/** Clamps a replay cursor into [0, length]. Cursor n means "the first n events have happened". */
export function clampCursor(cursor: number, length: number): number {
  if (!Number.isFinite(cursor)) return 0;
  return Math.max(0, Math.min(length, Math.trunc(cursor)));
}
