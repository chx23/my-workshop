import type { ChapterRelic } from '../../../platform/contracts.ts';
import { COURSE_KEYS, encrypt } from '../engine/rsa.ts';
import { tapeToString, type TmRun } from '../engine/turing.ts';
import { DESIGN_PUBLIC, TRACE_TAPES, checkDesign, designRun, traceRun, type T01State } from './T01.runtime.ts';
import { MESSAGE, codes, publicKey, type T05State } from './T05.runtime.ts';

/** A stopped tape and where its head is, as it is carried on: blanks at both ends cut off, but never the head. */
export function tapeOf(run: TmRun): { cells: string; head: number } {
  const { tape, head } = run.final;
  const cells = [...tape.cells];
  let left = tape.left;
  while (head < left) {
    cells.unshift('_');
    left -= 1;
  }
  while (head >= left + cells.length) cells.push('_');
  while (cells.length > 1 && cells[0] === '_' && left < head) {
    cells.shift();
    left += 1;
  }
  while (cells.length > 1 && cells[cells.length - 1] === '_' && left + cells.length - 1 > head) cells.pop();
  return { cells: cells.join('').slice(0, 256), head: head - left };
}

/** What leaves the attic: the tape the player's own machine stopped on, or the textbook's if theirs does not work. */
export function tapeRelic(acts: readonly unknown[]): ChapterRelic | null {
  const first = acts[0] as T01State | undefined;
  if (!first) return null;
  const input = DESIGN_PUBLIC[first.design.caseIndex] ?? DESIGN_PUBLIC[0];
  if (checkDesign(first.table, input).passed) {
    const run = designRun(first.table, input);
    return { kind: 'tape', data: tapeOf(run), caption: `你写的机器把 ${input} 翻成了 ${tapeToString(run.final.tape)}` };
  }
  const i = TRACE_TAPES[first.trace.caseIndex] ? first.trace.caseIndex : 0;
  const run = traceRun(i);
  return { kind: 'tape', data: tapeOf(run), caption: `加一机停下时，${TRACE_TAPES[i]} 变成了 ${tapeToString(run.final.tape)}` };
}

/** What leaves the vault: the player's own public key and one letter locked with it. */
export function lockRelic(acts: readonly unknown[]): ChapterRelic | null {
  const last = acts[1] as T05State | undefined;
  if (!last) return null;
  const { n, e } = publicKey(last) ?? { n: Number(COURSE_KEYS.n), e: Number(COURSE_KEYS.e) };
  const [message] = codes(MESSAGE);
  const locked = Number(encrypt(BigInt(message), BigInt(e), BigInt(n)));
  return { kind: 'publicLock', data: { n, e, message, locked }, caption: `公钥 (${n}, ${e}) 把 ${MESSAGE[0]} 从 ${message} 锁成 ${locked}` };
}
