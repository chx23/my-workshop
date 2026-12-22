import { work, type AnswerTo, type Job } from './engine/exam.ts';

/**
 * The machine thinks in a worker of its own, so the picture never waits for it. The same question
 * always has the same answer, which is why the last few answers are kept: the state only says which
 * question was asked.
 */
interface Known { readonly answer: unknown; readonly ms: number }
interface Waiting { readonly key: string; readonly done: (k: Known) => void; readonly fail: (e: Error) => void }

const KEEP = 16;
const known = new Map<string, Known>();
const waiting = new Map<number, Waiting>();
let worker: Worker | null = null, asked = 0;

const remember = (key: string, k: Known) => {
  known.delete(key);
  known.set(key, k);
  for (const old of known.keys()) {
    if (known.size <= KEEP) break;
    known.delete(old);
  }
  return k;
};
function here(job: Job, key: string): Known {
  const from = performance.now(), answer = work(job);
  return remember(key, { answer, ms: performance.now() - from });
}
/** The answer to a question, thought up on the spot if nobody has asked it before. */
export function answerTo<J extends Job>(job: J): { readonly answer: AnswerTo<J>; readonly ms: number } {
  const key = JSON.stringify(job);
  return (known.get(key) ?? here(job, key)) as { answer: AnswerTo<J>; ms: number };
}

function open(): Worker {
  const w = new Worker(new URL('./mind.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<{ id: number; answer?: unknown; ms?: number; failed?: string }>) => {
    const one = waiting.get(data.id);
    waiting.delete(data.id);
    if (!one) return;
    if (data.failed !== undefined) one.fail(new Error(data.failed));
    else one.done(remember(one.key, { answer: data.answer, ms: data.ms ?? 0 }));
  };
  w.onerror = () => {
    const all = [...waiting.values()];
    stop();
    for (const one of all) one.fail(new Error('搜索线程没能启动'));
  };
  return w;
}
export interface Question<J extends Job> { readonly answer: Promise<AnswerTo<J>>; cancel(): void }
export function ask<J extends Job>(job: J, afresh = false): Question<J> {
  const key = JSON.stringify(job), old = known.get(key);
  if (old && !afresh) return { answer: Promise.resolve(old.answer as AnswerTo<J>), cancel: () => undefined };
  if (typeof Worker === 'undefined') return { answer: Promise.resolve(here(job, key).answer as AnswerTo<J>), cancel: () => undefined };
  const id = (asked += 1);
  const answer = new Promise<AnswerTo<J>>((done, fail) => {
    waiting.set(id, { key, done: (k) => done(k.answer as AnswerTo<J>), fail });
    (worker ??= open()).postMessage({ id, job });
  });
  return {
    answer,
    cancel() {
      if (!waiting.delete(id)) return;
      // a search cannot be interrupted from outside; with nobody else waiting the whole worker goes
      if (waiting.size === 0) stop();
    },
  };
}
/** Ends the worker and forgets everyone who was waiting for it. */
export function stop(): void {
  worker?.terminate();
  worker = null;
  waiting.clear();
}
