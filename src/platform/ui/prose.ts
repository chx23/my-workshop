/**
 * Splits task prose into plain text and inline-code runs, so expressions such as
 * `(a + b) * c - a % 3` or `[FP + 2]` render in the code face and never break across lines.
 * A run counts as code when it is ASCII (plus ² ³), holds an operator or bracket, and holds a
 * letter or digit. Surrounding spaces and punctuation stay in the plain text, so the text
 * content of the result is identical to the input.
 */
export type ProseSegment = { readonly code: boolean; readonly text: string };

const RUN = /[A-Za-z0-9_()[\]{}+\-*/%=<>!&|^~.,:;²³ ]+/g;
const OPERATOR = /[+\-*/%=<>&|^~[\](){}]/;
const WORD = /[A-Za-z0-9]/;
const EDGE = /^[\s.,:;]+|[\s.,:;]+$/g;

export function splitProse(text: string): ProseSegment[] {
  const out: ProseSegment[] = [];
  const push = (code: boolean, t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && last.code === code && !code) out[out.length - 1] = { code, text: last.text + t };
    else out.push({ code, text: t });
  };
  let at = 0;
  for (const m of text.matchAll(RUN)) {
    const start = m.index ?? 0;
    const raw = m[0];
    const core = raw.replace(EDGE, '');
    push(false, text.slice(at, start));
    at = start + raw.length;
    if (core.length < 3 || !OPERATOR.test(core) || !WORD.test(core) || unbalanced(core)) {
      push(false, raw);
      continue;
    }
    const lead = raw.indexOf(core);
    push(false, raw.slice(0, lead));
    push(true, core);
    push(false, raw.slice(lead + core.length));
  }
  push(false, text.slice(at));
  return out;
}

/** A lone bracket (e.g. the tail of "（见 R04)") is punctuation, not code. */
function unbalanced(s: string): boolean {
  let depth = 0;
  for (const c of s) {
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    if (depth < 0) return true;
  }
  return depth !== 0;
}
