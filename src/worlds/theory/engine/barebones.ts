/**
 * Bare Bones interpreter (Brookshear §12.3, course Ch11 p20).
 *
 *   clear name;   incr name;   decr name;   while name not 0 do; … end;
 *
 * Free format: every statement ends with `;`, several may share a line. `//` and `#` start a
 * comment. Variables are non-negative integers (bigint, so a program's own huge encoding fits),
 * start at 0 unless initialised, and `decr` on 0 leaves 0.
 */

export const BB_DEFAULT_LIMIT = 20_000;

export type BbOp =
  | { readonly kind: 'clear' | 'incr' | 'decr'; readonly name: string; readonly line: number }
  /** Jumps to `exit` when the variable is 0. */
  | { readonly kind: 'while'; readonly name: string; readonly line: number; readonly exit: number }
  /** Jumps back to the matching while at `loop`. */
  | { readonly kind: 'end'; readonly line: number; readonly loop: number };

export interface BbProgram {
  readonly ops: readonly BbOp[];
  /** Variable names in order of first appearance. */
  readonly vars: readonly string[];
}

export interface BbError {
  readonly line: number;
  readonly message: string;
}

export type BbParse = { readonly ok: true; readonly program: BbProgram } | { readonly ok: false; readonly errors: readonly BbError[] };

const KEYWORDS = new Set(['clear', 'incr', 'decr', 'while', 'not', 'do', 'end']);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const STATEMENT_HEADS = new Set(['clear', 'incr', 'decr', 'while', 'end']);

interface RawStmt {
  readonly words: readonly string[];
  readonly line: number;
}

/** Splits source into `;`-terminated statements, each tagged with the line where it starts. */
function splitStatements(src: string): { stmts: RawStmt[]; errors: BbError[] } {
  const stmts: RawStmt[] = [];
  const errors: BbError[] = [];
  let words: string[] = [];
  let startLine = 0;
  src.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const code = raw.replace(/(\/\/|#).*$/, '');
    const toks = code.match(/[^\s;]+|;/g) ?? [];
    // A line that opens with a statement keyword while the previous statement is still open
    // means a semicolon was forgotten there; report it on that line instead of merging the two.
    if (words.length > 0 && toks.length > 0 && STATEMENT_HEADS.has(toks[0] ?? "")) {
      errors.push({ line: startLine, message: `「${words.join(' ')}」后面缺少分号` });
      words = [];
    }
    for (const tok of toks) {
      if (tok === ';') {
        if (words.length === 0) errors.push({ line, message: '这里多了一个分号' });
        else stmts.push({ words, line: startLine });
        words = [];
        continue;
      }
      if (words.length === 0) startLine = line;
      words.push(tok);
    }
  });
  if (words.length > 0) errors.push({ line: startLine, message: `「${words.join(' ')}」后面缺少分号` });
  return { stmts, errors };
}

function checkName(name: string | undefined, line: number, errors: BbError[]): string | null {
  if (!name) {
    errors.push({ line, message: '缺少变量名' });
    return null;
  }
  if (!NAME.test(name) || KEYWORDS.has(name)) {
    errors.push({ line, message: `「${name}」不能当变量名（只能用字母、数字、下划线，且不能是关键字）` });
    return null;
  }
  return name;
}

export function parseBareBones(src: string): BbParse {
  const { stmts, errors } = splitStatements(src);
  const ops: BbOp[] = [];
  const vars: string[] = [];
  const open: number[] = [];
  const use = (n: string) => {
    if (!vars.includes(n)) vars.push(n);
  };
  for (const { words, line } of stmts) {
    const [head, ...rest] = words;
    if (head === 'clear' || head === 'incr' || head === 'decr') {
      if (rest.length !== 1) {
        errors.push({ line, message: `${head} 后面应当正好跟一个变量名，例如「${head} X;」` });
        continue;
      }
      const name = checkName(rest[0], line, errors);
      if (name) {
        use(name);
        ops.push({ kind: head, name, line });
      }
    } else if (head === 'while') {
      if (rest.length !== 4 || rest[1] !== 'not' || rest[2] !== '0' || rest[3] !== 'do') {
        errors.push({ line, message: 'while 语句的写法是「while X not 0 do;」' });
        continue;
      }
      const name = checkName(rest[0], line, errors);
      if (name) {
        use(name);
        open.push(ops.length);
        ops.push({ kind: 'while', name, line, exit: -1 });
      }
    } else if (head === 'end') {
      if (rest.length !== 0) {
        errors.push({ line, message: 'end 后面直接写分号：「end;」' });
        continue;
      }
      const loop = open.pop();
      if (loop === undefined) {
        errors.push({ line, message: '这个 end 前面没有对应的 while' });
        continue;
      }
      const w = ops[loop] as Extract<BbOp, { kind: 'while' }>;
      ops[loop] = { ...w, exit: ops.length + 1 };
      ops.push({ kind: 'end', line, loop });
    } else {
      errors.push({ line, message: `不认识「${head}」：Bare Bones 只有 clear、incr、decr、while … end` });
    }
  }
  for (const loop of open) errors.push({ line: ops[loop].line, message: '这个 while 没有配对的 end' });
  if (errors.length > 0) return { ok: false, errors: [...errors].sort((a, b) => a.line - b.line) };
  return { ok: true, program: { ops, vars } };
}

export type BbVars = Readonly<Record<string, bigint>>;

export interface BbFrame {
  /** Index of the op about to execute (ops.length once finished). */
  readonly pc: number;
  /** Source line of that op, or null once finished. */
  readonly line: number | null;
  readonly vars: BbVars;
}

export type BbStatus = 'halted' | 'limit';

export interface BbRun {
  readonly status: BbStatus;
  readonly vars: BbVars;
  /** Statements executed (each while test and each end counts as one). */
  readonly steps: number;
  /** frames[k] is the state before the k-th statement; the last frame is the end state. Only with `trace`. */
  readonly frames?: readonly BbFrame[];
}

export interface BbRunOptions {
  readonly limit?: number;
  readonly trace?: boolean;
}

/** Executes one op; returns the next pc. Mutates `vars`. */
function exec(op: BbOp, pc: number, vars: Record<string, bigint>): number {
  switch (op.kind) {
    case 'clear':
      vars[op.name] = 0n;
      return pc + 1;
    case 'incr':
      vars[op.name] = (vars[op.name] ?? 0n) + 1n;
      return pc + 1;
    case 'decr': {
      const v = vars[op.name] ?? 0n;
      vars[op.name] = v > 0n ? v - 1n : 0n;
      return pc + 1;
    }
    case 'while':
      return (vars[op.name] ?? 0n) === 0n ? op.exit : pc + 1;
    case 'end':
      return op.loop;
  }
}

export function runBareBones(program: BbProgram, init: Readonly<Record<string, bigint | number>> = {}, opts: BbRunOptions = {}): BbRun {
  const limit = opts.limit ?? BB_DEFAULT_LIMIT;
  const vars: Record<string, bigint> = {};
  for (const v of program.vars) vars[v] = 0n;
  for (const [k, v] of Object.entries(init)) {
    const b = BigInt(v);
    vars[k] = b < 0n ? 0n : b;
  }
  const frames: BbFrame[] | undefined = opts.trace ? [] : undefined;
  let pc = 0;
  let steps = 0;
  while (pc < program.ops.length && steps < limit) {
    frames?.push({ pc, line: program.ops[pc].line, vars: { ...vars } });
    pc = exec(program.ops[pc], pc, vars);
    steps += 1;
  }
  const done = pc >= program.ops.length;
  frames?.push({ pc, line: done ? null : program.ops[pc].line, vars: { ...vars } });
  return { status: done ? 'halted' : 'limit', vars: { ...vars }, steps, frames };
}

/** Names a variable can be written by inside ops[from..to) (clear/incr/decr targets). */
export function writtenIn(program: BbProgram, from: number, to: number): Set<string> {
  const out = new Set<string>();
  for (let i = from; i < to; i += 1) {
    const op = program.ops[i];
    if (op.kind === 'clear' || op.kind === 'incr' || op.kind === 'decr') out.add(op.name);
  }
  return out;
}

export type BbVerdict = 'halts' | 'loops' | 'unknown';

export interface BbDecision {
  readonly verdict: BbVerdict;
  readonly steps: number;
  /** Why we know: it stopped, or a loop whose variable is non-zero and never written in its body. */
  readonly reason: string;
  readonly line?: number;
}

/**
 * Decides termination for one run when the evidence is airtight: either the program stops within
 * `limit`, or execution reaches `while V` with V ≠ 0 and nothing in that loop body ever writes V
 * (then V stays non-zero forever). Otherwise the answer is honestly 'unknown'.
 */
export function decideTermination(program: BbProgram, init: Readonly<Record<string, bigint | number>> = {}, limit = BB_DEFAULT_LIMIT): BbDecision {
  const vars: Record<string, bigint> = {};
  for (const v of program.vars) vars[v] = 0n;
  for (const [k, v] of Object.entries(init)) vars[k] = BigInt(v);
  let pc = 0;
  let steps = 0;
  while (pc < program.ops.length) {
    const op = program.ops[pc];
    if (op.kind === 'while' && (vars[op.name] ?? 0n) !== 0n && !writtenIn(program, pc + 1, op.exit - 1).has(op.name)) {
      return { verdict: 'loops', steps, reason: `第 ${op.line} 行的 while ${op.name}：${op.name} 不是 0，循环体里又没有改它`, line: op.line };
    }
    if (steps >= limit) return { verdict: 'unknown', steps, reason: `跑了 ${limit} 步还没停` };
    pc = exec(op, pc, vars);
    steps += 1;
  }
  return { verdict: 'halts', steps, reason: `${steps} 步后停机` };
}

/** Brookshear Figure 12.4: Z ← X × Y (destroys X, restores Y through W). */
export const BB_MULTIPLY = `clear Z;
while X not 0 do;
  clear W;
  while Y not 0 do;
    incr Z;
    incr W;
    decr Y;
  end;
  while W not 0 do;
    incr Y;
    decr W;
  end;
  decr X;
end;`;

/** Brookshear Figure 12.5 style copy: Y ← X, keeping X, through an auxiliary T. */
export const BB_COPY = `clear Y;
clear T;
while X not 0 do;
  incr T;
  decr X;
end;
while T not 0 do;
  incr X;
  incr Y;
  decr T;
end;`;
