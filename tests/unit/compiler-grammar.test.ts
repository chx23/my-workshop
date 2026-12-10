import { describe, expect, it } from 'vitest';
import {
  END_MARK,
  formatProduction,
  leftmostDerivation,
  parseBnf,
  parseSentence,
  tokenizeSentence,
  treeSize,
  type Grammar,
  type ParseTree,
} from '../../src/worlds/compiler/engine/grammar.ts';

/** Brookshear Ch5 / course slides p.32: Statement, Expression, Term, Factor. */
const COURSE = parseBnf(`
Statement  ::= Factor = Expression
Expression ::= Term | Term + Expression | Term - Expression
Term       ::= Factor | Factor * Term | Factor / Term
Factor     ::= x | y | z
`).grammar!;

function shape(t: ParseTree): string {
  return t.children.length === 0 ? t.symbol : `${t.symbol}(${t.children.map(shape).join(' ')})`;
}

function parse(g: Grammar, text: string) {
  return parseSentence(g, tokenizeSentence(text));
}

describe('grammar engine: BNF reader', () => {
  it('reads alternatives, arrows and ε, and names productions per left side', () => {
    expect(COURSE.start).toBe('Statement');
    expect(COURSE.productions).toHaveLength(10);
    expect(COURSE.productions.map((p) => p.id).slice(1, 4)).toEqual(['Expression#1', 'Expression#2', 'Expression#3']);
    expect(formatProduction(COURSE.productions[5])).toBe('Term ::= Factor × Term');
    const eps = parseBnf('A -> a A | ε').grammar!;
    expect(eps.productions[1].rhs).toEqual([]);
    expect(formatProduction(eps.productions[1])).toBe('A ::= ε');
  });

  it('reports malformed rules with their line number', () => {
    const bad = parseBnf('S ::= a\nthis is not a rule\nT ::= b |');
    expect(bad.grammar).toBeNull();
    expect(bad.diagnostics.map((d) => d.line)).toEqual([2, 3]);
    expect(parseBnf('   ').diagnostics[0].message).toContain('至少');
  });

  it('tokenizes words and single symbols, normalising × ÷ −', () => {
    expect(tokenizeSentence('z=x×y−z÷x')).toEqual(['z', '=', 'x', '*', 'y', '-', 'z', '/', 'x']);
    expect(tokenizeSentence('  while x12 do  ')).toEqual(['while', 'x12', 'do']);
  });
});

describe('grammar engine: Earley parser on the course grammar', () => {
  it('derives Z = X + Y with exactly the slide-37 parse tree', () => {
    const r = parse(COURSE, 'z = x + y');
    expect(r.accepted).toBe(true);
    expect(r.trees).toHaveLength(1);
    expect(shape(r.trees[0])).toBe('Statement(Factor(z) = Expression(Term(Factor(x)) + Expression(Term(Factor(y)))))');
    expect(treeSize(r.trees[0])).toBe(13);
  });

  it('puts × deeper than + so it is evaluated first (one tree, no ambiguity)', () => {
    const r = parse(COURSE, 'z = x + y * z');
    expect(r.trees).toHaveLength(1);
    expect(shape(r.trees[0])).toContain('Term(Factor(y) * Term(Factor(z)))');
  });

  it('rejects sentences and pinpoints where and what was expected', () => {
    const noAssign = parse(COURSE, 'x + y');
    expect(noAssign.accepted).toBe(false);
    expect(noAssign.failAt).toBe(1);
    expect(noAssign.expected).toEqual(['=']);

    const doubleOp = parse(COURSE, 'z = x + * y');
    expect(doubleOp.failAt).toBe(4);
    expect(doubleOp.expected).toEqual(['x', 'y', 'z']);

    const early = parse(COURSE, 'z = x +');
    expect(early.failAt).toBe(4);
    expect(early.expected).toEqual(['x', 'y', 'z']);

    const tooLong = parse(COURSE, 'z = x y');
    expect(tooLong.failAt).toBe(3);
    expect(tooLong.expected).toContain(END_MARK);
    expect(tooLong.expected).toContain('+');
  });

  it('detects ambiguity: E ::= E + E gives two different trees for x + y + z', () => {
    const amb = parseBnf('S ::= F = E\nE ::= E + E | F\nF ::= x | y | z').grammar!;
    const r = parse(amb, 'z = x + y + z');
    expect(r.accepted).toBe(true);
    expect(r.trees).toHaveLength(2);
    expect(shape(r.trees[0])).not.toBe(shape(r.trees[1]));
    expect(parse(amb, 'z = x + y').trees).toHaveLength(1);
  });

  it('handles left recursion, ε-productions and cycles without looping forever', () => {
    const left = parseBnf('E ::= E + T | T\nT ::= x').grammar!;
    const r = parse(left, 'x + x + x');
    expect(r.trees).toHaveLength(1);
    expect(shape(r.trees[0])).toBe('E(E(E(T(x)) + T(x)) + T(x))');

    const eps = parseBnf('S ::= a S b | ε').grammar!;
    expect(parse(eps, 'a a b b').accepted).toBe(true);
    expect(parse(eps, '').accepted).toBe(true);
    expect(parse(eps, 'a b b').accepted).toBe(false);

    const cyc = parseBnf('S ::= S | x').grammar!;
    const c = parse(cyc, 'x');
    expect(c.accepted).toBe(true);
    expect(c.trees.length).toBeGreaterThanOrEqual(1);
  });

  it('dangling else is ambiguous (textbook if-then-else example)', () => {
    const g = parseBnf('S ::= if c then S | if c then S else S | a').grammar!;
    expect(parse(g, 'if c then if c then a else a').trees).toHaveLength(2);
    expect(parse(g, 'if c then a else a').trees).toHaveLength(1);
  });
});

describe('grammar engine: leftmost derivation', () => {
  it('replays the derivation of z = x + y step by step', () => {
    const tree = parse(COURSE, 'z = x + y').trees[0];
    const steps = leftmostDerivation(tree);
    expect(steps[0].form).toEqual(['Statement']);
    expect(steps[1].form).toEqual(['Factor', '=', 'Expression']);
    expect(steps[2].form).toEqual(['z', '=', 'Expression']);
    expect(steps[steps.length - 1].form).toEqual(['z', '=', 'x', '+', 'y']);
    // One step per internal node of the tree.
    expect(steps).toHaveLength(1 + 8);
    expect(steps.slice(1).every((s) => s.productionId !== null)).toBe(true);
  });
});
