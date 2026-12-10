import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { toI16 } from '../../src/worlds/cpu/engine/isa.ts';
import { levels } from '../../src/worlds/compiler/index.ts';
import { COMPILER_LESSONS } from '../../src/worlds/compiler/meta.ts';
import { getCompilerLevel } from '../../src/worlds/compiler/levels/compilerLevels.ts';
import {
  createCompilerState,
  editActions,
  execAsmLine,
  execSourceLine,
  gradeCompiler,
  linkedView,
  reduceCompiler,
  selectionForAsmLine,
  serializeCompilerDraft,
  type CompilerAction,
  type CompilerState,
} from '../../src/worlds/compiler/levels/compilerRuntime.ts';
import { buildPipelineLayout, focusRootFor } from '../../src/worlds/compiler/scenes/pipelineLayout.ts';

const MINI_C_LESSONS = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'] as const;

async function load(id: string): Promise<LevelModule> {
  const loader = levels[id];
  expect(loader, `${id} is registered`).toBeDefined();
  return loader();
}

describe('compiler world registry', () => {
  it('registers a LevelModule for every lesson and the sandbox', async () => {
    for (const lesson of COMPILER_LESSONS) {
      const mod = await load(lesson.id);
      expect(mod.id).toBe(lesson.id);
      expect(mod.brief.hints).toHaveLength(3);
      expect(mod.brief.goal.length).toBeGreaterThan(8);
    }
  });
});

describe.each(MINI_C_LESSONS)('Mini-C level %s', (id) => {
  it('fails from the starter state and passes after its own auto-solve script', async () => {
    const mod = await load(id);
    const initial = await mod.grade(mod.createInitialState());
    expect(initial.passed).toBe(false);
    const solved = await gradeAutoSolve(mod);
    expect(solved.checks.filter((c) => !c.passed)).toEqual([]);
    expect(solved.passed).toBe(true);
    expect(solved.stars).toBeGreaterThanOrEqual(1);
  });

  it('auto-solve lasts 15–40 s at 1x, captions every step and also works from an edited state', async () => {
    const mod = (await load(id)) as LevelModule<CompilerState, CompilerAction>;
    const script = mod.autoSolve(mod.createInitialState());
    const total = script.reduce((s, a) => s + a.delayMs, 0);
    expect(total).toBeGreaterThanOrEqual(15000);
    expect(total).toBeLessThanOrEqual(40000);
    expect(script.every((a) => (a.caption ?? '').length > 4)).toBe(true);
    expect(script.some((a) => a.action.type === 'compile')).toBe(true);
    // The demo starts by restoring the starter, so it reaches the same end from a broken draft.
    const broken = mod.createInitialState({ source: 'int main() { return 0 }' });
    expect(broken.compiled.ok).toBe(false);
    const final = applyActions(mod, broken, mod.autoSolve(broken));
    expect((await mod.grade(final)).passed).toBe(true);
    expect(final.machine?.halted).toBe(true);
  });
});

describe('Mini-C level runtime', () => {
  it('recompiles on every edit and drops the stale machine', () => {
    let s = createCompilerState('C01');
    expect(s.compiled.ok).toBe(true);
    s = reduceCompiler(s, { type: 'run' });
    expect(s.machine?.halted).toBe(true);
    expect(s.machine?.outNum.map(toI16)).toEqual([19, 19]);
    s = reduceCompiler(s, { type: 'edit', source: 'int main() { out(1 + ); return 0; }' });
    expect(s.machine).toBeNull();
    expect(s.compiled.ok).toBe(false);
    expect(s.compiled.diagnostics[0].stage).toBe('parser');
    expect(reduceCompiler(s, { type: 'run' })).toBe(s);
    expect(reduceCompiler(s, { type: 'step' })).toBe(s);
  });

  it('compile bumps the replay tick, step batches run real instructions and play stops at HLT', () => {
    let s = createCompilerState('C01', { source: getCompilerLevel('C01').referenceSource });
    s = reduceCompiler(s, { type: 'compile' });
    expect(s.compileTick).toBe(1);
    s = reduceCompiler(s, { type: 'step' });
    expect(s.machine?.instructionCount).toBe(1);
    s = reduceCompiler(s, { type: 'step', count: 10 });
    expect(s.machine?.instructionCount).toBe(11);
    expect(execAsmLine(s)).not.toBeNull();
    expect(execSourceLine(s)).toBeGreaterThan(2);
    s = reduceCompiler(s, { type: 'play', on: true });
    expect(s.playing).toBe(true);
    for (let i = 0; i < 400 && s.playing; i += 1) s = reduceCompiler(s, { type: 'step' });
    expect(s.playing).toBe(false);
    expect(s.machine?.outNum.map(toI16)).toEqual([19, 39]);
  });

  it('switching test inputs reboots the machine with that case', () => {
    let s = createCompilerState('C01', { source: getCompilerLevel('C01').referenceSource });
    s = reduceCompiler(reduceCompiler(s, { type: 'selectInputs', index: 1 }), { type: 'run' });
    expect(s.machine?.outNum.map(toI16)).toEqual([20, 29]);
  });

  it('links a source line to its tokens, AST nodes and generated assembly', () => {
    let s = createCompilerState('C01', { source: getCompilerLevel('C01').referenceSource });
    const line = s.source.split('\n').findIndex((l) => l.includes('int r2')) + 1;
    s = reduceCompiler(s, { type: 'select', selection: { kind: 'line', line } });
    const v = linkedView(s);
    const lineTokens = s.compiled.tokens.filter((t) => t.span.line === line);
    expect(lineTokens.map((t) => t.value).join(' ')).toBe('int r2 = ( a + b ) * c - a % 3 ;');
    expect(v.tokenIds.size).toBe(lineTokens.length);
    expect(v.primaryNodeId).not.toBeNull();
    expect(v.asmLines.length).toBeGreaterThan(10);
    const asm = s.compiled.assembly.split('\n');
    expect(v.asmLines.some((l) => asm[l - 1].includes('DIV'))).toBe(true);

    // Clicking a DIV line resolves to the % node, whose tokens are exactly `a % 3`.
    const divLine = v.asmLines.find((l) => asm[l - 1].includes('DIV'))!;
    s = reduceCompiler(s, { type: 'select', selection: selectionForAsmLine(s.compiled, divLine) });
    const mod = linkedView(s);
    const modTokens = s.compiled.tokens.filter((t) => mod.tokenIds.has(t.id)).map((t) => t.value);
    expect(modTokens).toEqual(['a', '%', '3']);
    expect(mod.sourceLines).toEqual([line]);
  });

  it('stage layout keeps the tree, belt and assembly column of the focused statement', () => {
    const s = createCompilerState('C01', { source: getCompilerLevel('C01').referenceSource });
    const line = s.source.split('\n').findIndex((l) => l.includes('int r2')) + 1;
    const root = focusRootFor(s.compiled, s.source, null, line);
    expect(root?.kind).toBe('VarDeclStmt');
    const layout = buildPipelineLayout(s.compiled, root);
    expect(layout.nodes[0].text).toBe('int r2');
    expect(layout.nodes.find((n) => n.depth === 1)?.text).toBe('−');
    expect(layout.tokens).toHaveLength(15);
    expect(layout.asm.length).toBeGreaterThan(0);
    expect(layout.beams.length).toBeGreaterThan(3);
    // Deeper nodes sit lower: the tree grows upward from the token belt.
    const leaf = layout.nodes.find((n) => n.text === '3')!;
    expect(leaf.position[1]).toBeLessThan(layout.nodes[0].position[1]);
  });

  it('round-trips drafts and falls back to the starter on garbage', () => {
    let s = createCompilerState('C02');
    s = reduceCompiler(s, { type: 'edit', source: s.source + '\n// note' });
    s = reduceCompiler(s, { type: 'selectInputs', index: 2 });
    const back = createCompilerState('C02', serializeCompilerDraft(s));
    expect(back.source).toBe(s.source);
    expect(back.inputCase).toBe(2);
    for (const bad of [null, 42, { source: 7 }, { source: 'x'.repeat(30000) }, { source: 'int main() { return 0; }', inputCase: 99 }]) {
      const st = createCompilerState('C02', bad);
      expect(st.inputCase).toBe(0);
      if (typeof bad !== 'object' || bad === null || typeof bad.source !== 'string' || bad.source.length > 20000) {
        expect(st.source).toBe(getCompilerLevel('C02').starterSource);
      }
    }
  });

  it('grades compile errors with line diagnostics and structural cheats with a clear message', () => {
    const broken = gradeCompiler(createCompilerState('C01', { source: 'int main() {\n  int a = ;\n}' }));
    expect(broken.passed).toBe(false);
    expect(broken.checks[0].label).toBe('第 2 行');
    const iterative = gradeCompiler(createCompilerState('C05', { source: 'int fact(int n) { int r = 1; while (n > 1) { r = r * n; n = n - 1; } return r; }\nint main() { out(fact(in())); return 0; }' }));
    expect(iterative.passed).toBe(false);
    expect(iterative.summary).toContain('递归');
  });

  it('editActions types multi-line fixes one line at a time and rejects missing targets', () => {
    const { actions, final } = editActions('a\nX\nb', [{ find: 'X', replace: 'one\ntwo\nthree', caption: 'c' }]);
    expect(final).toBe('a\none\ntwo\nthree\nb');
    expect(actions).toHaveLength(3);
    expect(actions.map((a) => (a.action.type === 'edit' ? a.action.source : ''))[0]).toBe('a\none\n\nb');
    expect(() => editActions('abc', [{ find: 'zzz', replace: '', caption: 'c' }])).toThrow();
  });

  it('the sandbox has no demo and its starter program halts cleanly', async () => {
    const mod = await load('S-COMPILER');
    const s = mod.createInitialState();
    expect(mod.autoSolve(s)).toEqual([]);
    expect((await mod.grade(s)).passed).toBe(true);
  });
});
