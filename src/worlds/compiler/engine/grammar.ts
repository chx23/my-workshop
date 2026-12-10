/**
 * Tiny context-free grammar engine for the C07 "BNF and syntax diagrams" level.
 *
 * - `parseBnf` reads rules such as `Expression ::= Term | Term + Expression` (ε for empty).
 * - `parseSentence` runs an Earley parser (handles left recursion, ε and ambiguity), extracts
 *   up to `limit` distinct parse trees and, on failure, reports the first token that could not
 *   be consumed together with the terminals that were expected there.
 * - `leftmostDerivation` turns a parse tree back into the textbook derivation sequence.
 * Pure TS, no UI dependencies.
 */

export interface Production {
  readonly id: string;
  readonly lhs: string;
  /** Empty array = ε-production. */
  readonly rhs: readonly string[];
}

export interface Grammar {
  readonly start: string;
  readonly productions: readonly Production[];
}

export interface ParseTree {
  readonly symbol: string;
  /** Production used to expand this node (null for terminals). */
  readonly productionId: string | null;
  readonly children: readonly ParseTree[];
  /** Token index for terminal leaves. */
  readonly tokenIndex: number | null;
  readonly start: number;
  readonly end: number;
}

export interface ParseOutcome {
  readonly tokens: readonly string[];
  readonly accepted: boolean;
  /** Distinct parse trees, at most `limit`. Two or more means the grammar is ambiguous for this sentence. */
  readonly trees: readonly ParseTree[];
  /** Index of the first token the parser could not consume (tokens.length = ran out of input). */
  readonly failAt: number | null;
  /** Terminals that would have been accepted at `failAt` (`$` = end of sentence). */
  readonly expected: readonly string[];
}

export const END_MARK = '$';

const GLYPHS: Record<string, string> = { '×': '*', '÷': '/', '−': '-', '：': ':' };

/** Splits a sentence into terminals: words, or any single non-space symbol. */
export function tokenizeSentence(text: string): string[] {
  const out: string[] = [];
  const src = [...text].map((c) => GLYPHS[c] ?? c).join('');
  const re = /[A-Za-z_][A-Za-z0-9_]*|\d+|\S/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) out.push(m[0]);
  return out;
}

export function nonterminals(g: Grammar): Set<string> {
  return new Set(g.productions.map((p) => p.lhs));
}

export function isNonterminal(g: Grammar, symbol: string): boolean {
  return g.productions.some((p) => p.lhs === symbol);
}

function nullableSet(g: Grammar): Set<string> {
  const nullable = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of g.productions) {
      if (!nullable.has(p.lhs) && p.rhs.every((s) => nullable.has(s))) {
        nullable.add(p.lhs);
        changed = true;
      }
    }
  }
  return nullable;
}

interface Item {
  readonly p: number;
  readonly dot: number;
  readonly origin: number;
}

export function parseSentence(g: Grammar, tokens: readonly string[], limit = 2): ParseOutcome {
  const prods = g.productions;
  const nts = nonterminals(g);
  const nullable = nullableSet(g);
  const byLhs = new Map<string, number[]>();
  prods.forEach((p, i) => byLhs.set(p.lhs, [...(byLhs.get(p.lhs) ?? []), i]));

  const n = tokens.length;
  const sets: Item[][] = Array.from({ length: n + 1 }, () => []);
  const seen: Set<string>[] = Array.from({ length: n + 1 }, () => new Set());
  const add = (j: number, it: Item) => {
    const key = `${it.p}:${it.dot}:${it.origin}`;
    if (seen[j].has(key)) return;
    seen[j].add(key);
    sets[j].push(it);
  };
  for (const p of byLhs.get(g.start) ?? []) add(0, { p, dot: 0, origin: 0 });

  for (let j = 0; j <= n; j += 1) {
    for (let k = 0; k < sets[j].length; k += 1) {
      const it = sets[j][k];
      const rhs = prods[it.p].rhs;
      if (it.dot < rhs.length) {
        const sym = rhs[it.dot];
        if (nts.has(sym)) {
          for (const p of byLhs.get(sym) ?? []) add(j, { p, dot: 0, origin: j });
          if (nullable.has(sym)) add(j, { ...it, dot: it.dot + 1 });
        } else if (j < n && tokens[j] === sym) {
          add(j + 1, { ...it, dot: it.dot + 1 });
        }
      } else {
        const lhs = prods[it.p].lhs;
        for (const parent of sets[it.origin]) {
          const prhs = prods[parent.p].rhs;
          if (parent.dot < prhs.length && prhs[parent.dot] === lhs) add(j, { ...parent, dot: parent.dot + 1 });
        }
      }
    }
  }

  // Completed constituents: lhs spanning [origin, j) via production p.
  const complete = new Map<string, number[]>();
  for (let j = 0; j <= n; j += 1) {
    for (const it of sets[j]) {
      if (it.dot !== prods[it.p].rhs.length) continue;
      const key = `${prods[it.p].lhs}:${it.origin}:${j}`;
      const list = complete.get(key) ?? [];
      if (!list.includes(it.p)) list.push(it.p);
      complete.set(key, list);
    }
  }

  const accepted = (complete.get(`${g.start}:0:${n}`) ?? []).length > 0;
  if (!accepted) {
    let last = 0;
    for (let j = 0; j <= n; j += 1) if (sets[j].length > 0) last = j;
    const expected = new Set<string>();
    for (const it of sets[last]) {
      const rhs = prods[it.p].rhs;
      if (it.dot < rhs.length && !nts.has(rhs[it.dot])) expected.add(rhs[it.dot]);
      if (it.dot === rhs.length && prods[it.p].lhs === g.start && it.origin === 0) expected.add(END_MARK);
    }
    return { tokens, accepted: false, trees: [], failAt: last, expected: [...expected].sort() };
  }

  // Tree extraction (bounded): enumerate derivations of each constituent, guarding cycles.
  const memo = new Map<string, ParseTree[]>();
  const active = new Set<string>();
  const treesFor = (sym: string, i: number, j: number): ParseTree[] => {
    const key = `${sym}:${i}:${j}`;
    const cached = memo.get(key);
    if (cached) return cached;
    if (active.has(key)) return [];
    active.add(key);
    const out: ParseTree[] = [];
    for (const p of complete.get(key) ?? []) {
      for (const kids of sequences(prods[p].rhs, 0, i, j)) {
        out.push({ symbol: sym, productionId: prods[p].id, children: kids, tokenIndex: null, start: i, end: j });
        if (out.length >= limit) break;
      }
      if (out.length >= limit) break;
    }
    active.delete(key);
    memo.set(key, out);
    return out;
  };
  const sequences = (rhs: readonly string[], k: number, pos: number, end: number): ParseTree[][] => {
    if (k === rhs.length) return pos === end ? [[]] : [];
    const sym = rhs[k];
    const out: ParseTree[][] = [];
    if (!nts.has(sym)) {
      if (pos < end && tokens[pos] === sym) {
        const leaf: ParseTree = { symbol: sym, productionId: null, children: [], tokenIndex: pos, start: pos, end: pos + 1 };
        for (const rest of sequences(rhs, k + 1, pos + 1, end)) {
          out.push([leaf, ...rest]);
          if (out.length >= limit) break;
        }
      }
      return out;
    }
    for (let mid = pos; mid <= end && out.length < limit; mid += 1) {
      if (!complete.has(`${sym}:${pos}:${mid}`)) continue;
      for (const t of treesFor(sym, pos, mid)) {
        for (const rest of sequences(rhs, k + 1, mid, end)) {
          out.push([t, ...rest]);
          if (out.length >= limit) break;
        }
        if (out.length >= limit) break;
      }
    }
    return out;
  };

  return { tokens, accepted: true, trees: treesFor(g.start, 0, n), failAt: null, expected: [] };
}

export interface DerivationStep {
  /** Sentential form after this step. */
  readonly form: readonly string[];
  /** Index in the previous form of the symbol that was expanded (-1 for the start form). */
  readonly expanded: number;
  readonly productionId: string | null;
}

/** Leftmost derivation encoded by a parse tree, starting from the start symbol. */
export function leftmostDerivation(tree: ParseTree): DerivationStep[] {
  let form: ParseTree[] = [tree];
  const steps: DerivationStep[] = [{ form: [tree.symbol], expanded: -1, productionId: null }];
  for (;;) {
    const idx = form.findIndex((n) => n.productionId !== null);
    if (idx < 0) break;
    const node = form[idx];
    form = [...form.slice(0, idx), ...node.children, ...form.slice(idx + 1)];
    steps.push({ form: form.map((n) => n.symbol), expanded: idx, productionId: node.productionId });
  }
  return steps;
}

/** Number of nodes in a tree (internal + leaves). */
export function treeSize(tree: ParseTree): number {
  return 1 + tree.children.reduce((s, c) => s + treeSize(c), 0);
}

export interface BnfDiagnostic {
  readonly line: number;
  readonly message: string;
}

/**
 * Parses BNF text: one rule per line, `Lhs ::= alt | alt`, symbols separated by spaces, `ε`
 * for an empty alternative, `#` comments. The first rule's left side is the start symbol.
 */
export function parseBnf(text: string): { readonly grammar: Grammar | null; readonly diagnostics: readonly BnfDiagnostic[] } {
  const productions: Production[] = [];
  const diagnostics: BnfDiagnostic[] = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const m = /^([A-Za-z_][\w]*)\s*(?:::=|→|->)\s*(.*)$/.exec(line);
    if (!m) {
      diagnostics.push({ line: i + 1, message: '每条规则要写成「名字 ::= 右边」' });
      return;
    }
    const [, lhs, right] = m;
    right.split('|').forEach((alt, k) => {
      const syms = tokenizeSentence(alt).filter((s) => s !== 'ε');
      if (syms.length === 0 && !alt.includes('ε')) {
        diagnostics.push({ line: i + 1, message: `第 ${k + 1} 个候选是空的，空串请写 ε` });
        return;
      }
      productions.push({ id: `${lhs}#${productions.filter((p) => p.lhs === lhs).length + 1}`, lhs, rhs: syms });
    });
  });
  if (productions.length === 0) return { grammar: null, diagnostics: diagnostics.length ? diagnostics : [{ line: 1, message: '至少需要一条规则' }] };
  return { grammar: diagnostics.length ? null : { start: productions[0].lhs, productions }, diagnostics };
}

const PRETTY: Record<string, string> = { '*': '×', '/': '÷', '-': '−' };

export function prettySymbol(s: string): string {
  return PRETTY[s] ?? s;
}

export function formatProduction(p: Production): string {
  return `${p.lhs} ::= ${p.rhs.length ? p.rhs.map(prettySymbol).join(' ') : 'ε'}`;
}
