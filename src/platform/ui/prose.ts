/**
 * Splits task prose into plain text and inline-code runs, so short expressions such as
 * `(a + b) * c - a % 3` or `[FP + 2]` render in the code face and never break across lines.
 *
 * A run is code when, after trimming dangling operators and punctuation from both ends, it
 * - is ASCII (plus ² ³ −), at most MAX_CODE characters,
 * - has balanced brackets and starts/ends with an operand,
 * - holds a bracket or a spaced operator (so `UTF-8`, `Top-K`, `94.7%` stay plain).
 * Long instruction lists are first split at ` / ` and `; `, so every piece can wrap between pieces.
 * The text content of the result is always identical to the input.
 */
export type ProseSegment = { readonly code: boolean; readonly text: string };

/** Longer than this, a nowrap run would overflow the 312–340 px task panel. */
export const MAX_CODE = 28;

const RUN = /[A-Za-z0-9_()[\]{}+\-−*/%=<>!&|^~.,:;²³ ]+/g;
const SEPARATOR = /( \/ |; )/;
const SPACED_OP = /[()[\]{}]|(^|\s)[+\-−*/%=<>&|^~!]+(\s|$)/;
const WORD = /[A-Za-z0-9]/;
const LEAD = /^[\s.,:;+\-−*/%=<>!&|^~]+/;
const TRAIL = /[\s.,:;+\-−*/%=<>!&|^~]+$/;
const DANGLING = /[+\-−*/%=<>!&|^~]/;

export function splitProse(text: string): ProseSegment[] {
  const out: ProseSegment[] = [];
  const push = (code: boolean, t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && !last.code && !code) out[out.length - 1] = { code, text: last.text + t };
    else out.push({ code, text: t });
  };
  let at = 0;
  for (const m of text.matchAll(RUN)) {
    const start = m.index ?? 0;
    push(false, text.slice(at, start));
    at = start + m[0].length;
    for (const piece of m[0].split(SEPARATOR)) {
      if (piece === ' / ' || piece === '; ') {
        push(false, piece);
        continue;
      }
      const head = piece.match(LEAD)?.[0] ?? '';
      const tail = piece.slice(head.length).match(TRAIL)?.[0] ?? '';
      const lead = head.length;
      const core = piece.slice(lead, piece.length - tail.length);
      // An operator at either edge means the expression was cut off (by 「…」 or Chinese text): a fragment.
      if (DANGLING.test(head + tail) || !isCode(core)) {
        push(false, piece);
        continue;
      }
      push(false, piece.slice(0, lead));
      push(true, core);
      push(false, piece.slice(lead + core.length));
    }
  }
  push(false, text.slice(at));
  return out;
}

function isCode(core: string): boolean {
  return core.length >= 3 && core.length <= MAX_CODE && WORD.test(core) && SPACED_OP.test(core) && balanced(core);
}

/** A lone bracket (e.g. the tail of "（见 R04)") is punctuation, not code. */
function balanced(s: string): boolean {
  let depth = 0;
  for (const c of s) {
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}
