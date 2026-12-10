import { describe, expect, it } from 'vitest';
import {
  buildCompilerAutoSolvePlan,
  createCompilerAutoSolveSteps,
} from '../../src/worlds/compiler/levels/compilerAutoSolvePlan.ts';
import { lexMiniC } from '../../src/worlds/compiler/engine/lexer.ts';
import {
  COMPILER_LEVELS,
  expectedC06Pixel,
  getCompilerLevel,
  gradeCompilerLevel,
  parseCompilerDraft,
  resolveCompilerDraftOrigin,
} from '../../src/worlds/compiler/levels/compilerLevels.ts';
import {
  parseMiniC,
  type AssignExprNode,
  type BinaryExprNode,
  type ExprStmtNode,
  type FnDeclNode,
  type ParamNode,
  type UnaryExprNode,
} from '../../src/worlds/compiler/engine/parser.ts';
import {
  compileMiniC,
  findAstNodeById,
  findDeepestAstNodeAtOffset,
  findMostSpecificSourceMapForAddr,
  findMostSpecificSourceMapForAsmLine,
  findSourceMapForAstNode,
  walkAst,
} from '../../src/worlds/compiler/engine/pipeline.ts';
import { MEM_MAP, toI16 } from '../../src/worlds/cpu/engine/isa.ts';
import {
  createMachine,
  runMachine,
  stepInstruction,
  type MachineState,
} from '../../src/worlds/cpu/engine/machine.ts';
import { runAutoSolveSequence } from '../../src/platform/autoSolve.ts';
import { COMPILER_LESSONS as COMPILER_ITEMS } from '../../src/worlds/compiler/meta.ts';
const COMPILER_LESSONS = COMPILER_ITEMS.filter((l) => l.kind === 'lesson' && l.id !== 'C07');

function compileAndRun(source: string, inputs: readonly number[] = [], maxSteps = 50000): MachineState {
  const compiled = compileMiniC(source);
  expect(compiled.diagnostics).toEqual([]);
  expect(compiled.ok).toBe(true);
  expect(compiled.assembled?.ok).toBe(true);
  const machine = createMachine(compiled.assembled!, { inputs });
  runMachine(machine, maxSteps);
  return machine;
}

describe('Mini-C Lexer (Stage 1)', () => {
  it('tokenizes all keywords, builtins, operators, punctuation, literals and skips comments with exact spans', () => {
    const src = [
      '// line comment',
      'int main() {',
      '  /* multi-line',
      '     block comment */',
      '  int x = 0x1A + 42;',
      '  if (x >= 10 && x != 0 || !x) {',
      '    out(x); outc(65); pixel(1, 2, 3);',
      '  } else { while (x <= 100) return x % 3; }',
      '}',
      'int f(ref int a) { return a; }',
    ].join('\r\n');

    const res = lexMiniC(src);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);

    // Every token span must slice back to its exact lexeme in source
    for (const tok of res.tokens) {
      expect(src.slice(tok.span.start, tok.span.end)).toBe(tok.value);
      expect(tok.span.line).toBeGreaterThanOrEqual(1);
      expect(tok.span.col).toBeGreaterThanOrEqual(1);
    }

    const kinds = new Map(res.tokens.map((t) => [t.value, t.kind]));
    expect(kinds.get('int')).toBe('keyword');
    expect(kinds.get('ref')).toBe('keyword');
    expect(kinds.get('if')).toBe('keyword');
    expect(kinds.get('else')).toBe('keyword');
    expect(kinds.get('while')).toBe('keyword');
    expect(kinds.get('return')).toBe('keyword');
    expect(kinds.get('out')).toBe('builtin');
    expect(kinds.get('outc')).toBe('builtin');
    expect(kinds.get('pixel')).toBe('builtin');
    expect(kinds.get('>=')).toBe('operator');
    expect(kinds.get('&&')).toBe('operator');
    expect(kinds.get('!=')).toBe('operator');
    expect(kinds.get('||')).toBe('operator');
    expect(kinds.get('!')).toBe('operator');
    expect(kinds.get('<=')).toBe('operator');
    expect(kinds.get('%')).toBe('operator');

    const hexTok = res.tokens.find((t) => t.value === '0x1A');
    expect(hexTok?.kind).toBe('number');
    expect(hexTok?.numericValue).toBe(26);
    expect(hexTok?.span.line).toBe(5);
    expect(hexTok?.span.col).toBe(11);
  });

  it('reports precise Chinese diagnostics for invalid chars, out-of-range literals, bad hex and unclosed comments', () => {
    const badChar = lexMiniC('int x = 1 @ 2;');
    expect(badChar.ok).toBe(false);
    expect(badChar.diagnostics[0].stage).toBe('lexer');
    expect(badChar.diagnostics[0].span?.line).toBe(1);
    expect(badChar.diagnostics[0].span?.col).toBe(11);

    const overflowNum = lexMiniC('int x = 70000;');
    expect(overflowNum.ok).toBe(false);
    expect(overflowNum.diagnostics[0].message).toContain('0..65535');

    const badHex = lexMiniC('int x = 0x;');
    expect(badHex.ok).toBe(false);
    expect(badHex.diagnostics[0].message).toContain('十六进制');

    const unclosed = lexMiniC('int main() { /* never closed');
    expect(unclosed.ok).toBe(false);
    expect(unclosed.diagnostics[0].message).toContain('未闭合');
  });
});

describe('Mini-C Parser & 10-Level Precedence (Stage 2)', () => {
  it('enforces all 10 precedence levels, right-associative =, and unique AST nodeIds', () => {
    const src = `
      int main() {
        int a = 1;
        int b = 2;
        int c = 3;
        int arr[4];
        a + b * c;
        (a + b) * c;
        a = b = c;
        a || b && c == 1 < 2 + 3 * -4;
        &arr[a + 1];
      }
    `;
    const lex = lexMiniC(src);
    expect(lex.ok).toBe(true);
    const parsed = parseMiniC(lex.tokens);
    expect(parsed.ok).toBe(true);
    expect(parsed.ast).not.toBeNull();

    // Unique nodeIds across entire AST
    const ids = new Set<string>();
    walkAst(parsed.ast!, (node) => {
      expect(ids.has(node.nodeId)).toBe(false);
      ids.add(node.nodeId);
      expect(node.span.end).toBeGreaterThanOrEqual(node.span.start);
    });

    const mainFn = parsed.ast!.declarations[0] as FnDeclNode;
    const stmts = mainFn.body.statements;

    // a + b * c => + (a, * (b, c))
    const e1 = (stmts[4] as ExprStmtNode).expr as BinaryExprNode;
    expect(e1.kind).toBe('BinaryExpr');
    expect(e1.op).toBe('+');
    expect(e1.left.kind).toBe('IdentExpr');
    expect(e1.right.kind).toBe('BinaryExpr');
    expect((e1.right as BinaryExprNode).op).toBe('*');

    // (a + b) * c => * (+ (a, b), c)
    const e2 = (stmts[5] as ExprStmtNode).expr as BinaryExprNode;
    expect(e2.kind).toBe('BinaryExpr');
    expect(e2.op).toBe('*');
    expect(e2.left.kind).toBe('BinaryExpr');
    expect((e2.left as BinaryExprNode).op).toBe('+');

    // a = b = c => Assign(a, Assign(b, c))
    const e3 = (stmts[6] as ExprStmtNode).expr as AssignExprNode;
    expect(e3.kind).toBe('AssignExpr');
    expect(e3.value.kind).toBe('AssignExpr');

    // a || b && c == 1 < 2 + 3 * -4 => root is ||, right is &&
    const e4 = (stmts[7] as ExprStmtNode).expr as BinaryExprNode;
    expect(e4.op).toBe('||');
    expect((e4.right as BinaryExprNode).op).toBe('&&');

    // &arr[a + 1] => UnaryExpr('&', IndexExpr('arr', BinaryExpr('+')))
    const e5 = (stmts[8] as ExprStmtNode).expr as UnaryExprNode;
    expect(e5.kind).toBe('UnaryExpr');
    expect(e5.op).toBe('&');
    expect(e5.operand.kind).toBe('IndexExpr');
  });

  it('produces line/col Chinese syntax error diagnostics on malformed Mini-C', () => {
    const missingSemi = compileMiniC('int main() {\n  int x = 1\n  return x;\n}');
    expect(missingSemi.ok).toBe(false);
    expect(missingSemi.diagnostics[0].stage).toBe('parser');
    expect(missingSemi.diagnostics[0].message).toContain('第 3 行');
    expect(missingSemi.diagnostics[0].message).toContain(';');

    const badLhs = compileMiniC('int main() { 1 = 2; return 0; }');
    expect(badLhs.ok).toBe(false);
    expect(badLhs.diagnostics[0].stage).toBe('parser');
    expect(badLhs.diagnostics[0].message).toContain('赋值');
  });
});

describe('Mini-C CodeGen + Real CS-RISC-16 Execution (Stages 3 & 4)', () => {
  it('executes arithmetic, unary ops, truncating modulo %, and signed 16-bit comparisons including overflow boundaries', () => {
    const src = `
      int main() {
        out(-7 % 3);
        out(7 % -3);
        out(-10 / 3);
        out(!0);
        out(!5);
        int maxv = 32767;
        int minv = -32768;
        out(maxv > minv);
        out(minv < maxv);
        out(maxv <= minv);
        out(minv >= maxv);
        out(-5 <= -5);
        out(-5 >= -5);
        out(-5 == -5);
        out(-5 != 5);
        return 0;
      }
    `;
    const m = compileAndRun(src);
    expect(m.fault).toBeNull();
    expect(m.halted).toBe(true);
    expect(m.outNum.map(toI16)).toEqual([-1, 1, -3, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1]);
  });

  it('implements genuine short-circuit && and || without evaluating RHS when decided', () => {
    const safeShortCircuit = `
      int main() {
        int a = 0 && (1 / 0);
        int b = 1 || (1 / 0);
        int c = 5 && 9;
        int d = 0 || 7;
        out(a);
        out(b);
        out(c);
        out(d);
        return 0;
      }
    `;
    const m1 = compileAndRun(safeShortCircuit);
    expect(m1.fault).toBeNull();
    expect(m1.outNum.map(toI16)).toEqual([0, 1, 1, 1]);

    // Conversely, when LHS of && is true, RHS (1 / 0) MUST execute and fault with DIV_BY_ZERO
    const faultsOnRhs = `
      int main() {
        int x = 1 && (1 / 0);
        out(x);
        return 0;
      }
    `;
    const m2 = compileAndRun(faultsOnRhs);
    expect(m2.fault?.code).toBe('DIV_BY_ZERO');
  });

  it('supports global scalars with expression initializers, global arrays at 0x600+, and local arrays in FP slots', () => {
    const src = `
      int gBase = 10 + 2 * 5;
      int gArr[4];

      int sumLocal() {
        int loc[3];
        loc[0] = 100;
        loc[1] = 200;
        loc[2] = 300;
        return loc[0] + loc[1] + loc[2];
      }

      int main() {
        int i = 0;
        while (i < 4) {
          gArr[i] = gBase + i;
          i = i + 1;
        }
        out(gArr[0]);
        out(gArr[3]);
        out(sumLocal());
        return 0;
      }
    `;
    const compiled = compileMiniC(src);
    expect(compiled.ok).toBe(true);
    expect(compiled.globals[0]).toMatchObject({ name: 'gBase', addr: MEM_MAP.DATA_START });
    expect(compiled.globals[1]).toMatchObject({
      name: 'gArr',
      addr: MEM_MAP.DATA_START + 1,
      isArray: true,
      size: 4,
    });

    const m = compileAndRun(src);
    expect(m.fault).toBeNull();
    expect(m.outNum.map(toI16)).toEqual([20, 23, 600]);
    expect(m.memory[MEM_MAP.DATA_START] & 0xffff).toBe(20);
    expect(m.memory[MEM_MAP.DATA_START + 4] & 0xffff).toBe(23);
  });

  it('distinguishes pass-by-value isolation from ref int + &var / &arr[i] pass-by-reference (including ref forwarding)', () => {
    const src = `
      int bumpVal(int x) {
        x = x + 50;
        return x;
      }

      int addTwice(ref int p, int d) {
        p = p + d;
        return 0;
      }

      int forwardRef(ref int q, int d) {
        addTwice(&q, d);
        addTwice(&q, d);
        return 0;
      }

      int swapRef(ref int a, ref int b) {
        int t = a;
        a = b;
        b = t;
        return 0;
      }

      int main() {
        int v = 10;
        int ret = bumpVal(v);
        out(v);   // still 10 (value copy isolated!)
        out(ret); // 60

        forwardRef(&v, 7);
        out(v);   // 24

        int arr[3];
        arr[0] = 11;
        arr[1] = 22;
        arr[2] = 33;
        swapRef(&arr[0], &arr[2]);
        out(arr[0]);
        out(arr[2]);
        return 0;
      }
    `;
    const m = compileAndRun(src);
    expect(m.fault).toBeNull();
    expect(m.outNum.map(toI16)).toEqual([10, 60, 24, 33, 11]);

    // Semantic validation: omitting & for ref int or passing & to value int must fail cleanly
    const missingAmp = compileMiniC(`
      int inc(ref int x) { x = x + 1; return x; }
      int main() { int a = 1; inc(a); return 0; }
    `);
    expect(missingAmp.ok).toBe(false);
    expect(missingAmp.diagnostics[0].stage).toBe('semantic');
    expect(missingAmp.diagnostics[0].message).toContain('ref int');

    const extraAmp = compileMiniC(`
      int inc(int x) { return x + 1; }
      int main() { int a = 1; inc(&a); return 0; }
    `);
    expect(extraAmp.ok).toBe(false);
    expect(extraAmp.diagnostics[0].stage).toBe('semantic');
    expect(extraAmp.diagnostics[0].message).toContain('按值');
  });

  it('unfolds real hardware CallFrameSnapshot chain during recursive calls', () => {
    const src = `
      int fact(int n) {
        if (n <= 1) {
          return 1;
        }
        return n * fact(n - 1);
      }
      int main() {
        out(fact(5));
        return 0;
      }
    `;
    const compiled = compileMiniC(src);
    expect(compiled.ok).toBe(true);
    const machine = createMachine(compiled.assembled!);

    let peakObservedFrames = 0;
    let sawDeepFactNames: string[] = [];
    for (let step = 0; step < 2000 && !machine.halted; step += 1) {
      stepInstruction(machine);
      if (machine.callFrames.length > peakObservedFrames) {
        peakObservedFrames = machine.callFrames.length;
        sawDeepFactNames = machine.callFrames.map((f) => f.functionName);
      }
    }

    expect(machine.fault).toBeNull();
    expect(machine.halted).toBe(true);
    expect(machine.outNum.map(toI16)).toEqual([120]);
    // main + fact(5) + fact(4) + fact(3) + fact(2) + fact(1) = 6 frames
    expect(peakObservedFrames).toBeGreaterThanOrEqual(6);
    expect(sawDeepFactNames[0]).toBe('fact');
    expect(sawDeepFactNames[sawDeepFactNames.length - 1]).toBe('main');
  });

  it('supports outc() ASCII output and pixel(x, y, c) writing (c&15) to 0xF00 + (y&15)*16 + (x&15)', () => {
    const src = `
      int main() {
        outc(72);
        outc(105);
        pixel(3, 5, 11);
        pixel(18, 17, 19); // wraps x=2, y=1, c=3
        return 0;
      }
    `;
    const m = compileAndRun(src);
    expect(m.fault).toBeNull();
    expect(m.outChar).toBe('Hi');
    expect(m.framebuffer[5 * 16 + 3]).toBe(11);
    expect(m.memory[MEM_MAP.FB_START + 5 * 16 + 3]).toBe(11);
    expect(m.framebuffer[1 * 16 + 2]).toBe(3);
    expect(m.memory[MEM_MAP.FB_START + 1 * 16 + 2]).toBe(3);
  });

  it('produces accurate bidirectional sourceMap links between Source, AST, ASM lines, and PC addresses', () => {
    const src = `int main() {\n  int a = 2 + 3 * 4;\n  out(a);\n  return 0;\n}`;
    const compiled = compileMiniC(src);
    expect(compiled.ok).toBe(true);
    expect(compiled.ast).not.toBeNull();

    // Locate the `3 * 4` BinaryExpr via source offset
    const mulOffset = src.indexOf('3 * 4') + 2;
    const mulNode = findDeepestAstNodeAtOffset(compiled.ast, mulOffset);
    expect(mulNode?.kind).toBe('BinaryExpr');

    const mapEntry = findSourceMapForAstNode(compiled.sourceMap, mulNode!.nodeId);
    expect(mapEntry).not.toBeNull();
    expect(mapEntry!.asmEndLine).toBeGreaterThanOrEqual(mapEntry!.asmStartLine);
    expect(mapEntry!.addrStart).toBeGreaterThanOrEqual(0);
    expect(mapEntry!.addrEnd).toBeGreaterThanOrEqual(mapEntry!.addrStart);

    // Reverse lookup by asm line & by code address must find an entry covering that region
    const byLine = findMostSpecificSourceMapForAsmLine(compiled.sourceMap, mapEntry!.asmEndLine);
    expect(byLine).not.toBeNull();
    const byAddr = findMostSpecificSourceMapForAddr(compiled.sourceMap, mapEntry!.addrEnd);
    expect(byAddr).not.toBeNull();
    expect(byAddr!.addrStart).toBeLessThanOrEqual(mapEntry!.addrEnd);
    expect(byAddr!.addrEnd).toBeGreaterThanOrEqual(mapEntry!.addrEnd);
  });
});

describe('Mini-C Draft Persistence & All 6 Progressive Levels (C01..C06 + S-COMPILER)', () => {
  it('aligns 1:1 with platform catalog COMPILER_LESSONS', () => {
    const catalogIds = COMPILER_LESSONS.map((l) => l.id);
    const levelIds = COMPILER_LEVELS.filter((l) => !l.isSandbox).map((l) => l.id);
    expect(levelIds).toEqual(catalogIds);
  });

  it('persists and parses { source, loadedFromDemo } drafts accurately', () => {
    expect(parseCompilerDraft({ source: 'int main() { return 0; }', loadedFromDemo: true })).toEqual({
      source: 'int main() { return 0; }',
      loadedFromDemo: true,
    });
    expect(parseCompilerDraft({ source: 'int main() { return 0; }', loadedFromDemo: false })).toEqual({
      source: 'int main() { return 0; }',
      loadedFromDemo: false,
    });
    expect(parseCompilerDraft('int main() { return 1; }')).toEqual({
      source: 'int main() { return 1; }',
      loadedFromDemo: false,
    });
    expect(parseCompilerDraft(null)).toBeNull();
    expect(parseCompilerDraft({ source: '   ', loadedFromDemo: true })).toBeNull();
    expect(parseCompilerDraft({ loadedFromDemo: true })).toBeNull();
  });

  it.each(['C01', 'C02', 'C03', 'C04', 'C05', 'C06'] as const)(
    'level %s reference program passes all real CS-RISC-16 tests while starter program fails',
    (levelId) => {
      const level = getCompilerLevel(levelId);

      // Starter code must compile cleanly (so students can inspect AST) yet fail grading
      const starterCompiled = compileMiniC(level.starterSource);
      expect(starterCompiled.ok).toBe(true);
      const starterGrade = gradeCompilerLevel(levelId, level.starterSource);
      expect(starterGrade.passed).toBe(false);

      // Official reference program must pass ALL public & hidden test cases on CS-RISC-16
      const refGrade = gradeCompilerLevel(levelId, level.referenceSource);
      expect(refGrade.diagnostics).toEqual([]);
      expect(refGrade.passed).toBe(true);
      expect(refGrade.passedCount).toBe(refGrade.totalCount);
      expect(refGrade.totalCount).toBeGreaterThanOrEqual(1);
    }
  );

  it('rejects anti-cheat / faulty submissions on C04 (no ref), C05 (iterative), and C06 (partial framebuffer)', () => {
    // C04 cheat: inline output without ref int
    const c04Cheat = `
      int main() {
        int a = in();
        int b = in();
        int d = in();
        out(b + d);
        out(a);
        return 0;
      }
    `;
    const g04 = gradeCompilerLevel('C04', c04Cheat);
    expect(g04.passed).toBe(false);
    expect(g04.summary).toContain('ref int');

    // C05 cheat: iterative loop instead of recursion
    const c05Cheat = `
      int fact(int n) {
        int r = 1;
        while (n > 1) {
          r = r * n;
          n = n - 1;
        }
        return r;
      }
      int main() {
        out(fact(in()));
        return 0;
      }
    `;
    const g05 = gradeCompilerLevel('C05', c05Cheat);
    expect(g05.passed).toBe(false);
    expect(g05.summary).toContain('递归');

    // C06 pixel oracle sanity check + partial drawing fails
    expect(expectedC06Pixel(0, 0)).toBe(3);
    expect(expectedC06Pixel(7, 7)).toBe(4);
    expect(expectedC06Pixel(2, 2)).toBe(5);
    expect(expectedC06Pixel(2, 13)).toBe(5);
    expect(expectedC06Pixel(3, 5)).toBe(0);

    const c06Partial = `int main() { pixel(0, 0, 3); return 0; }`;
    expect(gradeCompilerLevel('C06', c06Partial).passed).toBe(false);
  });

  it('S-COMPILER sandbox starter and reference programs compile and halt cleanly without faults', () => {
    const sandbox = getCompilerLevel('S-COMPILER');
    const starterGrade = gradeCompilerLevel('S-COMPILER', sandbox.starterSource);
    expect(starterGrade.passed).toBe(true);
    const refGrade = gradeCompilerLevel('S-COMPILER', sandbox.referenceSource);
    expect(refGrade.passed).toBe(true);
  });
});

describe('Mini-C Auto-Solve Plan & solvedBy Draft Provenance (C01..C06)', () => {
  it('roundtrips solvedBy: auto/demo/user cleanly while remaining backwards-compatible with legacy drafts', () => {
    const autoDraft = parseCompilerDraft({
      source: 'int main() { return 0; }',
      loadedFromDemo: false,
      solvedBy: 'auto',
    });
    expect(autoDraft).toEqual({
      source: 'int main() { return 0; }',
      loadedFromDemo: false,
      solvedBy: 'auto',
    });
    expect(resolveCompilerDraftOrigin(autoDraft!)).toBe('auto');

    const shorthandAuto = parseCompilerDraft({
      source: 'int main() { return 0; }',
      solvedBy: 'auto',
    });
    expect(shorthandAuto).toEqual({
      source: 'int main() { return 0; }',
      loadedFromDemo: false,
      solvedBy: 'auto',
    });

    const demoDraft = parseCompilerDraft({
      source: 'int main() { return 0; }',
      solvedBy: 'demo',
    });
    expect(demoDraft).toEqual({
      source: 'int main() { return 0; }',
      loadedFromDemo: true,
      solvedBy: 'demo',
    });
    expect(resolveCompilerDraftOrigin(demoDraft!)).toBe('demo');

    const legacyDemo = parseCompilerDraft({
      source: 'int main() { return 0; }',
      loadedFromDemo: true,
    });
    expect(resolveCompilerDraftOrigin(legacyDemo!)).toBe('demo');

    const legacyString = parseCompilerDraft('int main() { return 1; }');
    expect(resolveCompilerDraftOrigin(legacyString!)).toBe('user');

    // Invalid solvedBy falls back safely to loadedFromDemo
    const invalidOrigin = parseCompilerDraft({
      source: 'int main() { return 0; }',
      loadedFromDemo: false,
      solvedBy: 'forged',
    });
    expect(invalidOrigin).toEqual({
      source: 'int main() { return 0; }',
      loadedFromDemo: false,
    });
    expect(resolveCompilerDraftOrigin(invalidOrigin!)).toBe('user');
  });

  it.each(['C01', 'C02', 'C03', 'C04', 'C05', 'C06'] as const)(
    'buildCompilerAutoSolvePlan(%s) compiles cleanly, picks valid mapped AST spotlights, and passes real gradeCompilerLevel',
    (levelId) => {
      const plan = buildCompilerAutoSolvePlan(levelId);
      expect(plan.levelId).toBe(levelId);
      expect(plan.lines.length).toBeGreaterThan(5);
      expect(plan.compiled.ok).toBe(true);
      expect(plan.compiled.ast).not.toBeNull();
      expect(plan.compiled.assembled?.ok).toBe(true);

      // Human-readable 1x teaching standard budget (~9.5s..12.5s, strictly >= 8000ms)
      expect(plan.totalDurationMs).toBeGreaterThanOrEqual(8000);
      expect(plan.totalDurationMs).toBeGreaterThanOrEqual(9500);
      expect(plan.totalDurationMs).toBeLessThanOrEqual(12500);
      expect(plan.streamDurationMs).toBeGreaterThanOrEqual(3800);
      expect(plan.streamDurationMs).toBeLessThanOrEqual(4800);

      // Every spotlight AST node must exist in AST, map to generated CS-RISC assembly, and dwell >= 1200ms
      expect(plan.spotlights.length).toBeGreaterThanOrEqual(1);
      expect(plan.spotlights.length).toBeLessThanOrEqual(3);
      const seenSpotlightIds = new Set<string>();
      for (const spot of plan.spotlights) {
        expect(spot.durationMs).toBeGreaterThanOrEqual(1200);
        expect(seenSpotlightIds.has(spot.nodeId)).toBe(false);
        seenSpotlightIds.add(spot.nodeId);

        const node = findAstNodeById(plan.compiled.ast, spot.nodeId);
        expect(node).not.toBeNull();
        expect(node!.kind).toBe(spot.kind);

        const mapEntry = findSourceMapForAstNode(plan.compiled.sourceMap, spot.nodeId);
        expect(mapEntry).not.toBeNull();
        expect(mapEntry!.asmEndLine).toBeGreaterThanOrEqual(mapEntry!.asmStartLine);
      }

      // Phase 3 bursts must run real instructions across 10..14 visible bursts and finish at HLT
      expect(plan.executionBursts.length).toBeGreaterThanOrEqual(10);
      expect(plan.executionBursts.length).toBeLessThanOrEqual(14);
      expect(plan.executionBursts[plan.executionBursts.length - 1].runToHalt).toBe(true);
      expect(plan.totalInstructions).toBeGreaterThan(0);

      // Final reference source genuinely passes real CS-RISC-16 end-to-end grading
      const grade = gradeCompilerLevel(levelId, plan.source);
      expect(grade.passed).toBe(true);
      expect(grade.passedCount).toBe(grade.totalCount);
    }
  );

  it('produces pedagogically tailored spotlights and live frame/pixel bursts for C04, C05, and C06', () => {
    const c04 = buildCompilerAutoSolvePlan('C04');
    const c04RefSpot = c04.spotlights.find((s) => s.kind === 'Param');
    expect(c04RefSpot).toBeDefined();
    const refNode = findAstNodeById(c04.compiled.ast, c04RefSpot!.nodeId) as ParamNode | null;
    expect(refNode?.byRef).toBe(true);
    expect(c04.spotlights.some((s) => s.kind === 'UnaryExpr')).toBe(true);
    expect(c04.executionBursts.length).toBeGreaterThanOrEqual(10);

    const c05 = buildCompilerAutoSolvePlan('C05');
    expect(c05.spotlights.some((s) => s.kind === 'FnDecl')).toBe(true);
    expect(c05.spotlights.some((s) => s.kind === 'CallExpr')).toBe(true);
    expect(c05.peakCallDepth).toBeGreaterThanOrEqual(6);
    expect(c05.executionBursts.length).toBeGreaterThanOrEqual(10);

    const c06 = buildCompilerAutoSolvePlan('C06');
    expect(c06.spotlights.some((s) => s.kind === 'WhileStmt')).toBe(true);
    expect(c06.spotlights.some((s) => s.kind === 'CallExpr')).toBe(true);
    expect(c06.executionBursts.length).toBeGreaterThanOrEqual(10);
  });

  it('executes createCompilerAutoSolveSteps cleanly with real call frames, pause/resume runtime, and AbortSignal', async () => {
    const plan = buildCompilerAutoSolvePlan('C04');
    // Compress step durations for instant deterministic unit execution
    const fastPlan = {
      ...plan,
      streamDurationMs: 0,
      spotlights: plan.spotlights.map((s) => ({ ...s, durationMs: 0 })),
      executionBursts: plan.executionBursts.map((b) => ({ ...b, durationMs: 0 })),
    };

    let streamedLinesCount = 0;
    let finalSource = '';
    const spotlightIds: string[] = [];
    const machineSnapshots: MachineState[] = [];

    const steps = createCompilerAutoSolveSteps(fastPlan, {
      onStreamUpdate: () => {
        streamedLinesCount += 1;
      },
      onStreamComplete: (src) => {
        finalSource = src;
      },
      onSpotlightAstNode: (s) => {
        spotlightIds.push(s.nodeId);
      },
      onClearSpotlight: () => {},
      onMachineUpdate: (m) => {
        machineSnapshots.push(m);
      },
    });

    const controller = new AbortController();
    const completed = await runAutoSolveSequence(steps, {}, controller.signal, {
      getSpeed: () => 2,
      isPaused: () => false,
    });
    expect(completed).toBe(true);
    expect(streamedLinesCount).toBeGreaterThan(0);
    expect(finalSource).toBe(plan.source);
    expect(spotlightIds).toEqual(plan.spotlights.map((s) => s.nodeId));
    expect(machineSnapshots.length).toBe(plan.executionBursts.length);
    // Mid-run bursts genuinely land inside swap() and addTo() with live CallFrameSnapshot
    expect(machineSnapshots.some((m) => m.callFrames.some((f) => f.functionName === 'swap'))).toBe(
      true
    );
    expect(
      machineSnapshots.some((m) => m.callFrames.some((f) => f.functionName === 'addTo'))
    ).toBe(true);
    // Final snapshot halts with [30, 10] for C04 default inputs [10, 25, 5]
    const lastMachine = machineSnapshots[machineSnapshots.length - 1];
    expect(lastMachine.halted).toBe(true);
    expect(lastMachine.outNum.map(toI16)).toEqual([30, 10]);

    // Verify AbortSignal cancels remaining steps cleanly
    const abortController = new AbortController();
    const cancelledSpotlights: string[] = [];
    const cancelledMachines: MachineState[] = [];
    const cancelSteps = createCompilerAutoSolveSteps(fastPlan, {
      onStreamUpdate: () => {},
      onStreamComplete: () => {
        abortController.abort();
      },
      onSpotlightAstNode: (s) => {
        cancelledSpotlights.push(s.nodeId);
      },
      onClearSpotlight: () => {},
      onMachineUpdate: (m) => {
        cancelledMachines.push(m);
      },
    });
    const cancelledResult = await runAutoSolveSequence(cancelSteps, {}, abortController.signal);
    expect(cancelledResult).toBe(false);
    expect(cancelledSpotlights).toEqual([]);
    expect(cancelledMachines).toEqual([]);
  });

  it('respects runtime Pause/Resume and live speed scaling across streaming, spotlight, and execution phases', async () => {
    const plan = buildCompilerAutoSolvePlan('C05');
    const compactPlan = {
      ...plan,
      streamDurationMs: 0,
      spotlights: plan.spotlights.map((s) => ({ ...s, durationMs: 0 })),
      executionBursts: plan.executionBursts.map((b) => ({ ...b, durationMs: 0 })),
    };

    let paused = true;
    const pauseWaiters: Array<() => void> = [];
    const events: string[] = [];
    const depths: number[] = [];
    const controller = new AbortController();

    const steps = createCompilerAutoSolveSteps(compactPlan, {
      onStreamUpdate: () => {},
      onStreamComplete: () => {
        events.push('stream-done');
      },
      onSpotlightAstNode: (s) => {
        events.push(`spot:${s.kind}`);
      },
      onClearSpotlight: () => {},
      onMachineUpdate: (m) => {
        depths.push(m.callFrames.length);
      },
    });

    const runPromise = runAutoSolveSequence(steps, {}, controller.signal, {
      getSpeed: () => 2,
      isPaused: () => paused,
      waitWhilePaused: (sig) =>
        new Promise<void>((resolve) => {
          if (!paused || sig.aborted) {
            resolve();
            return;
          }
          pauseWaiters.push(resolve);
          sig.addEventListener('abort', () => resolve(), { once: true });
        }),
    });

    await new Promise((r) => setTimeout(r, 15));
    expect(events).toEqual([]);
    expect(depths).toEqual([]);

    paused = false;
    for (const wake of pauseWaiters.splice(0)) {
      wake();
    }

    expect(await runPromise).toBe(true);
    expect(events[0]).toBe('stream-done');
    expect(events.length).toBe(1 + plan.spotlights.length);
    // C05 animates recursion ascent up to peak depth >= 6 and unwind back to 0 at HLT
    expect(Math.max(...depths)).toBeGreaterThanOrEqual(6);
    expect(depths[depths.length - 1]).toBe(0);
  });
});
