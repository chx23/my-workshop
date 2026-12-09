import { describe, expect, it } from 'vitest';
import {
  AUTO_SOLVE_SPEEDS,
  easeInOutCubic,
  runAutoSolveSequence,
  sleepAbortable,
  streamLines,
  tweenValues,
  type AutoSolveRuntimeOptions,
  type AutoSolveSpeed,
  type AutoSolveStep,
} from '../../src/platform/autoSolve.ts';
import {
  ALL_LESSONS,
  ALL_SANDBOXES,
  CATALOG,
  COMPILER_LESSONS,
  DEFAULT_ACTIVE_LESSONS,
  LESSON_BY_ID,
  LOGIC_LESSONS,
  NEURAL_LESSONS,
  RISC_LESSONS,
  getMissingPrerequisites,
  getNextLessonTarget,
  getStageItems,
  getStageLessons,
  getStageSandbox,
  resolveUnlockedLessonId,
} from '../../src/platform/catalog.ts';
import {
  computeTrackProgress,
  isLessonUnlocked,
  mergeCompletion,
  type CompletionRecord,
  type UnifiedWorkspace,
} from '../../src/platform/contracts.ts';
import {
  STORAGE_KEY,
  createDefaultWorkspace,
  exportWorkspaceJson,
  importWorkspaceJson,
  loadWorkspace,
  resetWorkspaceProgress,
  saveWorkspace,
  validateWorkspace,
} from '../../src/platform/storage.ts';

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

describe('platform catalog', () => {
  it('registers exactly 34 lessons and 4 sandboxes with unique IDs', () => {
    expect(LOGIC_LESSONS).toHaveLength(14);
    expect(RISC_LESSONS).toHaveLength(6);
    expect(COMPILER_LESSONS).toHaveLength(6);
    expect(NEURAL_LESSONS).toHaveLength(8);
    expect(ALL_LESSONS).toHaveLength(34);
    expect(ALL_SANDBOXES).toHaveLength(4);
    expect(CATALOG).toHaveLength(38);

    const ids = new Set(CATALOG.map((item) => item.id));
    expect(ids.size).toBe(38);

    expect(LOGIC_LESSONS.map((l) => l.id)).toEqual([
      'L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07',
      'L08', 'L09', 'L10', 'L11', 'L12', 'L13', 'L14',
    ]);
    expect(RISC_LESSONS.map((l) => l.id)).toEqual(['R01', 'R02', 'R03', 'R04', 'R05', 'R06']);
    expect(COMPILER_LESSONS.map((l) => l.id)).toEqual(['C01', 'C02', 'C03', 'C04', 'C05', 'C06']);
    expect(NEURAL_LESSONS.map((l) => l.id)).toEqual([
      'N01', 'N02', 'N03', 'N04', 'N05', 'N06', 'N07', 'N08',
    ]);
    expect(ALL_SANDBOXES.map((s) => s.id)).toEqual(['S-LOGIC', 'S-RISC', 'S-COMPILER', 'S-NEURAL']);
  });

  it('has valid metadata, stage queries, and acyclic prerequisites for every item', () => {
    for (const item of CATALOG) {
      expect(item.title.trim().length).toBeGreaterThan(0);
      expect(item.subtitle.trim().length).toBeGreaterThan(0);
      expect(item.courseRef.trim().length).toBeGreaterThan(0);
      expect(LESSON_BY_ID[item.id]).toBe(item);
      for (const reqId of item.prerequisiteIds) {
        expect(reqId).not.toBe(item.id);
        expect(LESSON_BY_ID[reqId]).toBeDefined();
      }
    }

    expect(getStageItems('logic')).toHaveLength(15);
    expect(getStageLessons('risc')).toHaveLength(6);
    expect(getStageSandbox('compiler').id).toBe('S-COMPILER');
    expect(getStageSandbox('neural').id).toBe('S-NEURAL');

    expect(LESSON_BY_ID[DEFAULT_ACTIVE_LESSONS.logic].stage).toBe('logic');
    expect(LESSON_BY_ID[DEFAULT_ACTIVE_LESSONS.risc].stage).toBe('risc');
    expect(LESSON_BY_ID[DEFAULT_ACTIVE_LESSONS.compiler].stage).toBe('compiler');
    expect(LESSON_BY_ID[DEFAULT_ACTIVE_LESSONS.neural].stage).toBe('neural');
  });
});

describe('unlock mode, prerequisite guards, and completion helpers', () => {
  it('unlocks entry lessons and sandboxes in guided mode, and all lessons in demo mode', () => {
    const empty: Record<string, CompletionRecord> = {};

    expect(isLessonUnlocked(LESSON_BY_ID.L01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.R01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.C01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.N01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID['S-LOGIC'], empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID['S-NEURAL'], empty, 'guided')).toBe(true);

    expect(isLessonUnlocked(LESSON_BY_ID.L02, empty, 'guided')).toBe(false);
    expect(isLessonUnlocked(LESSON_BY_ID.R06, empty, 'guided')).toBe(false);
    expect(isLessonUnlocked(LESSON_BY_ID.C02, empty, 'guided')).toBe(false);
    expect(isLessonUnlocked(LESSON_BY_ID.N08, empty, 'guided')).toBe(false);

    expect(isLessonUnlocked(LESSON_BY_ID.L02, empty, 'demo')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.R06, empty, 'demo')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.N08, empty, 'demo')).toBe(true);

    const afterL01: Record<string, CompletionRecord> = {
      L01: {
        lessonId: 'L01',
        completedAt: '2026-12-09T10:00:00.000Z',
        origin: 'user',
        hintsUsed: 0,
      },
    };
    expect(isLessonUnlocked(LESSON_BY_ID.L02, afterL01, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.L03, afterL01, 'guided')).toBe(false);
  });

  it('reports missing prerequisites and resolves safe unlocked fallback lesson IDs', () => {
    const empty: Record<string, CompletionRecord> = {};
    expect(getMissingPrerequisites(LESSON_BY_ID.L01, empty)).toEqual([]);
    expect(getMissingPrerequisites(LESSON_BY_ID.L02, empty).map((m) => m.id)).toEqual(['L01']);
    expect(getMissingPrerequisites(LESSON_BY_ID.N08, empty).map((m) => m.id)).toEqual(['N07']);

    // In guided mode, requesting locked L05 falls back to latest unlocked lesson (L01)
    expect(resolveUnlockedLessonId('logic', 'L05', empty, 'guided')).toBe('L01');
    // Sandbox is always unlocked even in guided mode
    expect(resolveUnlockedLessonId('logic', 'S-LOGIC', empty, 'guided')).toBe('S-LOGIC');
    // In demo mode, requesting L05 keeps L05
    expect(resolveUnlockedLessonId('logic', 'L05', empty, 'demo')).toBe('L05');
    // Cross-stage or unknown IDs fall back safely
    expect(resolveUnlockedLessonId('logic', 'N01', empty, 'demo')).toBe('L01');
    expect(resolveUnlockedLessonId('risc', 'toString', empty, 'guided')).toBe('R01');

    const withL01L02: Record<string, CompletionRecord> = {
      L01: { lessonId: 'L01', completedAt: '2026-12-09T10:00:00.000Z', origin: 'user', hintsUsed: 0 },
      L02: { lessonId: 'L02', completedAt: '2026-12-09T10:05:00.000Z', origin: 'user', hintsUsed: 0 },
    };
    expect(getMissingPrerequisites(LESSON_BY_ID.L02, withL01L02)).toEqual([]);
    expect(resolveUnlockedLessonId('logic', 'L05', withL01L02, 'guided')).toBe('L03');
    expect(resolveUnlockedLessonId('logic', 'L02', withL01L02, 'guided')).toBe('L02');
  });

  it('preserves user completion proofs when a demo reference completion arrives later', () => {
    const userProof: CompletionRecord = {
      lessonId: 'L05',
      completedAt: '2026-12-09T10:00:00.000Z',
      origin: 'user',
      hintsUsed: 1,
      proofHash: 'sha256:user-proof',
    };
    const demoAttempt: CompletionRecord = {
      lessonId: 'L05',
      completedAt: '2026-12-09T11:00:00.000Z',
      origin: 'demo',
      hintsUsed: 0,
      summary: 'demo reference loaded',
    };

    const withUser = mergeCompletion({}, userProof);
    const afterDemo = mergeCompletion(withUser, demoAttempt);
    expect(afterDemo.L05.origin).toBe('user');
    expect(afterDemo.L05.proofHash).toBe('sha256:user-proof');
    expect(afterDemo.L05.hintsUsed).toBe(1);

    // Conversely, earning a real user proof upgrades a prior demo record
    const withDemo = mergeCompletion({}, demoAttempt);
    const upgraded = mergeCompletion(withDemo, userProof);
    expect(upgraded.L05.origin).toBe('user');
    expect(upgraded.L05.proofHash).toBe('sha256:user-proof');
  });

  it('computes track progress excluding sandboxes and separating user vs demo counts', () => {
    const completions: Record<string, CompletionRecord> = {
      R01: { lessonId: 'R01', completedAt: '2026-12-09T10:00:00.000Z', origin: 'user', hintsUsed: 0 },
      R02: { lessonId: 'R02', completedAt: '2026-12-09T10:05:00.000Z', origin: 'demo', hintsUsed: 0 },
      'S-RISC': { lessonId: 'S-RISC', completedAt: '2026-12-09T10:10:00.000Z', origin: 'user', hintsUsed: 0 },
    };

    const progress = computeTrackProgress(getStageItems('risc'), completions);
    expect(progress).toEqual({
      total: 6,
      completed: 2,
      userCompleted: 1,
      autoCompleted: 0,
      demoCompleted: 1,
      percent: 33,
    });
  });

  it('handles auto completion origin: unlocks next lesson, tracks autoCompleted, and never overwrites user proofs', () => {
    const userProof: CompletionRecord = {
      lessonId: 'L01',
      completedAt: '2026-12-09T10:00:00.000Z',
      origin: 'user',
      hintsUsed: 0,
      proofHash: 'sha256:l01-user',
    };
    const autoAttempt: CompletionRecord = {
      lessonId: 'L01',
      completedAt: '2026-12-09T10:15:00.000Z',
      origin: 'auto',
      hintsUsed: 0,
      summary: 'auto-solve verified',
    };

    // auto must NOT overwrite existing user completion
    const withUser = mergeCompletion({}, userProof);
    const afterAuto = mergeCompletion(withUser, autoAttempt);
    expect(afterAuto.L01.origin).toBe('user');
    expect(afterAuto.L01.proofHash).toBe('sha256:l01-user');

    // user ALWAYS upgrades an existing auto completion
    const withAuto = mergeCompletion({}, autoAttempt);
    expect(withAuto.L01.origin).toBe('auto');
    expect(isLessonUnlocked(LESSON_BY_ID.L02, withAuto, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.L03, withAuto, 'guided')).toBe(false);

    const upgraded = mergeCompletion(withAuto, userProof);
    expect(upgraded.L01.origin).toBe('user');
    expect(upgraded.L01.proofHash).toBe('sha256:l01-user');

    // computeTrackProgress tracks user, auto, and demo separately and sums into completed
    const mixed: Record<string, CompletionRecord> = {
      C01: { lessonId: 'C01', completedAt: '2026-12-09T10:00:00.000Z', origin: 'user', hintsUsed: 0 },
      C02: { lessonId: 'C02', completedAt: '2026-12-09T10:05:00.000Z', origin: 'auto', hintsUsed: 0 },
      C03: { lessonId: 'C03', completedAt: '2026-12-09T10:10:00.000Z', origin: 'demo', hintsUsed: 0 },
      'S-COMPILER': { lessonId: 'S-COMPILER', completedAt: '2026-12-09T10:15:00.000Z', origin: 'auto', hintsUsed: 0 },
    };
    expect(computeTrackProgress(getStageItems('compiler'), mixed)).toEqual({
      total: 6,
      completed: 3,
      userCompleted: 1,
      autoCompleted: 1,
      demoCompleted: 1,
      percent: 50,
    });
  });

  it('resolves getNextLessonTarget across intra-stage, cross-stage, and final sandbox transitions', () => {
    // Intra-stage
    expect(getNextLessonTarget('L01')).toEqual({
      stage: 'logic',
      lesson: LESSON_BY_ID.L02,
      isCrossStage: false,
    });
    expect(getNextLessonTarget('R01')).toEqual({
      stage: 'risc',
      lesson: LESSON_BY_ID.R02,
      isCrossStage: false,
    });
    expect(getNextLessonTarget('C01')).toEqual({
      stage: 'compiler',
      lesson: LESSON_BY_ID.C02,
      isCrossStage: false,
    });
    expect(getNextLessonTarget('N01')).toEqual({
      stage: 'neural',
      lesson: LESSON_BY_ID.N02,
      isCrossStage: false,
    });

    // Cross-stage bridges
    expect(getNextLessonTarget('L14')).toEqual({
      stage: 'risc',
      lesson: LESSON_BY_ID.R01,
      isCrossStage: true,
    });
    expect(getNextLessonTarget('R06')).toEqual({
      stage: 'compiler',
      lesson: LESSON_BY_ID.C01,
      isCrossStage: true,
    });
    expect(getNextLessonTarget('C06')).toEqual({
      stage: 'neural',
      lesson: LESSON_BY_ID.N01,
      isCrossStage: true,
    });

    // End of curriculum -> S-NEURAL -> null
    expect(getNextLessonTarget('N08')).toEqual({
      stage: 'neural',
      lesson: LESSON_BY_ID['S-NEURAL'],
      isCrossStage: false,
    });
    expect(getNextLessonTarget('S-NEURAL')).toBeNull();
    expect(getNextLessonTarget('S-LOGIC')).toBeNull();
    expect(getNextLessonTarget('S-RISC')).toBeNull();
    expect(getNextLessonTarget('S-COMPILER')).toBeNull();
    expect(getNextLessonTarget('UNKNOWN')).toBeNull();
    expect(getNextLessonTarget('toString')).toBeNull();

    // Exhaustive walk from L01 visits all 34 lessons in order plus S-NEURAL
    const visited: string[] = ['L01'];
    let cursor = getNextLessonTarget('L01');
    while (cursor) {
      visited.push(cursor.lesson.id);
      cursor = getNextLessonTarget(cursor.lesson.id);
    }
    expect(visited).toEqual([...ALL_LESSONS.map((l) => l.id), 'S-NEURAL']);
  });
});

describe('platform storage, strict JSON validation, and progress reset', () => {
  it('roundtrips workspace with complex nested drafts via export/import JSON and localStorage adapter', () => {
    const base = createDefaultWorkspace('2026-12-09T10:00:00.000Z');
    const custom: UnifiedWorkspace = {
      ...base,
      theme: 'dark',
      unlockMode: 'demo',
      activeView: 'neural',
      activeLessons: {
        logic: 'L05',
        risc: 'R06',
        compiler: 'C04',
        neural: 'N08',
      },
      completions: {
        L01: {
          lessonId: 'L01',
          completedAt: '2026-12-09T10:01:00.000Z',
          origin: 'user',
          hintsUsed: 0,
          proofHash: 'proof-l01',
        },
        N08: {
          lessonId: 'N08',
          completedAt: '2026-12-09T10:08:00.000Z',
          origin: 'demo',
          hintsUsed: 1,
          summary: 'Mini-GPT demo verified',
        },
        R01: {
          lessonId: 'R01',
          completedAt: '2026-12-09T10:04:00.000Z',
          origin: 'auto',
          hintsUsed: 0,
          summary: 'Auto-solve assembly verified',
        },
      },
      drafts: {
        'risc:R06': { source: 'MOVI R0, 1\nHLT', loadedFromDemo: false },
        'neural:N08': { state: { promptText: 'CPU 包含', generatedIds: [1, 3, 5], temperature: 0.7 }, loadedFromDemo: true },
        'logic:workspace:v1': { circuits: { L01: { nodes: [{ id: 'n1', type: 'NAND' }], wires: [] } } },
      },
      customLibraries: { logic: { NOT: { version: 1, ports: ['A', 'Y'] } } },
    };

    const exported = exportWorkspaceJson(custom);
    const imported = importWorkspaceJson(exported);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.value).toEqual(custom);
      // Verify deep clone isolation (mutating imported value doesn't affect original)
      (imported.value.drafts['risc:R06'] as Record<string, unknown>).source = 'MUTATED';
      expect((custom.drafts['risc:R06'] as Record<string, unknown>).source).toBe('MOVI R0, 1\nHLT');
    }

    const mem = new MemoryStorage();
    expect(saveWorkspace(custom, mem)).toBe(true);
    expect(mem.getItem(STORAGE_KEY)).toBeTruthy();
    expect(loadWorkspace(mem)).toEqual(custom);
  });

  it('rejects malformed JSON, unknown versions, corrupted completions, and prototype keys without throwing', () => {
    expect(importWorkspaceJson('').ok).toBe(false);
    expect(importWorkspaceJson('{not-valid-json').ok).toBe(false);
    expect(importWorkspaceJson('[]').ok).toBe(false);
    expect(importWorkspaceJson('null').ok).toBe(false);

    const valid = createDefaultWorkspace('2026-12-09T10:00:00.000Z');

    expect(validateWorkspace({ ...valid, version: 2 }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, version: '1' }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, updatedAt: 'not-a-timestamp' }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, theme: 'neon' }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, unlockMode: 'admin' }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, activeView: 'secret' }).ok).toBe(false);

    // Cross-stage or unknown stage key in activeLessons
    expect(
      validateWorkspace({
        ...valid,
        activeLessons: { ...valid.activeLessons, logic: 'N01' },
      }).ok
    ).toBe(false);
    expect(
      validateWorkspace({
        ...valid,
        activeLessons: { ...valid.activeLessons, extra: 'L01' },
      }).ok
    ).toBe(false);

    // Unknown lesson or Object.prototype property name in completions
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          X99: { lessonId: 'X99', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: 0 },
        },
      }).ok
    ).toBe(false);
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          toString: { lessonId: 'toString', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: 0 },
        },
      }).ok
    ).toBe(false);

    // Mismatched lessonId key vs record or corrupted completedAt / origin
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          L01: { lessonId: 'L02', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: 0 },
        },
      }).ok
    ).toBe(false);
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          L01: { lessonId: 'L01', completedAt: 'yesterday-ish', origin: 'user', hintsUsed: 0 },
        },
      }).ok
    ).toBe(false);
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          L01: { lessonId: 'L01', completedAt: '2026-12-09T10:00:00Z', origin: 'cheat', hintsUsed: 0 },
        },
      }).ok
    ).toBe(false);

    // Negative, NaN, Infinity, or non-integer hintsUsed
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          L01: { lessonId: 'L01', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: -1 },
        },
      }).ok
    ).toBe(false);
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          L01: { lessonId: 'L01', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: 1.5 },
        },
      }).ok
    ).toBe(false);
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          L01: { lessonId: 'L01', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: Number.NaN },
        },
      }).ok
    ).toBe(false);

    // Non-plain-object drafts/customLibraries, non-finite numbers, and prototype-pollution keys
    expect(validateWorkspace({ ...valid, drafts: ['bad'] }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, drafts: 'bad' }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, drafts: null }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, drafts: { bad: Number.POSITIVE_INFINITY } }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, customLibraries: null }).ok).toBe(false);

    const protoPollutedJson = JSON.stringify(valid).replace(
      '"drafts":{}',
      '"drafts":{"__proto__":{"polluted":true}}'
    );
    expect(importWorkspaceJson(protoPollutedJson).ok).toBe(false);

    // Corrupted localStorage falls back cleanly to default workspace
    const badMem = new MemoryStorage();
    badMem.setItem(STORAGE_KEY, '{"version": 999}');
    const loaded = loadWorkspace(badMem);
    expect(loaded.version).toBe(1);
    expect(loaded.theme).toBe('light');
    expect(loaded.unlockMode).toBe('guided');
  });

  it('resetWorkspaceProgress wipes completions, drafts, libraries, and active lessons while preserving theme', () => {
    const filled: UnifiedWorkspace = {
      version: 1,
      updatedAt: '2026-12-09T10:00:00.000Z',
      theme: 'dark',
      unlockMode: 'demo',
      activeView: 'risc',
      activeLessons: {
        logic: 'L05',
        risc: 'R06',
        compiler: 'C03',
        neural: 'N08',
      },
      completions: {
        L01: {
          lessonId: 'L01',
          completedAt: '2026-12-09T10:01:00.000Z',
          origin: 'user',
          hintsUsed: 0,
        },
        R01: {
          lessonId: 'R01',
          completedAt: '2026-12-09T10:02:00.000Z',
          origin: 'demo',
          hintsUsed: 0,
        },
      },
      drafts: {
        'risc:R06': { source: 'HLT', loadedFromDemo: false },
        'neural:N01': { state: {}, loadedFromDemo: false },
      },
      customLibraries: { logic: { customNot: {} } },
    };

    const reset = resetWorkspaceProgress(filled, '2026-12-09T12:00:00.000Z');
    expect(reset.theme).toBe('dark');
    expect(reset.unlockMode).toBe('demo');
    expect(reset.activeView).toBe('risc');
    expect(reset.updatedAt).toBe('2026-12-09T12:00:00.000Z');
    expect(reset.completions).toEqual({});
    expect(reset.drafts).toEqual({});
    expect(reset.customLibraries).toEqual({});
    expect(reset.activeLessons).toEqual(DEFAULT_ACTIVE_LESSONS);

    // Validated reset workspace passes strict schema validation
    expect(validateWorkspace(reset).ok).toBe(true);

    // Also preserves light theme
    const lightReset = resetWorkspaceProgress({ ...filled, theme: 'light', unlockMode: 'guided' });
    expect(lightReset.theme).toBe('light');
    expect(lightReset.unlockMode).toBe('guided');
  });
});

describe('generic cancellable Auto-Solve core', () => {
  it('computes easeInOutCubic smoothly and clamps out-of-range inputs', () => {
    expect(easeInOutCubic(-0.5)).toBe(0);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(1.5)).toBe(1);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75);
  });

  it('wakes sleepAbortable immediately upon abort without throwing', async () => {
    const controller = new AbortController();
    const start = Date.now();
    const waitPromise = sleepAbortable(5000, controller.signal);
    setTimeout(() => controller.abort(), 15);
    await waitPromise;
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('executes runAutoSolveSequence in order on normal completion', async () => {
    const executed: string[] = [];
    const startedIndices: number[] = [];
    let completedCount = 0;
    let cancelledCount = 0;

    const steps: AutoSolveStep[] = [
      { label: '步骤一', durationMs: 5, run: () => { executed.push('s1'); } },
      { label: '步骤二', durationMs: 5, run: async (sig) => { await sleepAbortable(5, sig); executed.push('s2'); } },
      { label: '步骤三', durationMs: 5, run: () => { executed.push('s3'); } },
    ];

    const controller = new AbortController();
    const finished = await runAutoSolveSequence(
      steps,
      {
        onStepStart: (idx) => startedIndices.push(idx),
        onComplete: () => { completedCount += 1; },
        onCancel: () => { cancelledCount += 1; },
      },
      controller.signal
    );

    expect(finished).toBe(true);
    expect(executed).toEqual(['s1', 's2', 's3']);
    expect(startedIndices).toEqual([0, 1, 2]);
    expect(completedCount).toBe(1);
    expect(cancelledCount).toBe(0);
  });

  it('aborts runAutoSolveSequence mid-way and guarantees remaining steps never execute', async () => {
    const executed: string[] = [];
    let completedCount = 0;
    let cancelledCount = 0;
    const controller = new AbortController();

    const steps: AutoSolveStep[] = [
      { label: '步骤一', durationMs: 5, run: () => { executed.push('s1'); } },
      {
        label: '步骤二（中断点）',
        durationMs: 500,
        run: async (sig) => {
          executed.push('s2');
          controller.abort();
          await sleepAbortable(500, sig);
        },
      },
      { label: '步骤三（不可执行）', durationMs: 5, run: () => { executed.push('s3'); } },
      { label: '步骤四（不可执行）', durationMs: 5, run: () => { executed.push('s4'); } },
    ];

    const finished = await runAutoSolveSequence(
      steps,
      {
        onComplete: () => { completedCount += 1; },
        onCancel: () => { cancelledCount += 1; },
      },
      controller.signal
    );

    expect(finished).toBe(false);
    expect(executed).toEqual(['s1', 's2']);
    expect(completedCount).toBe(0);
    expect(cancelledCount).toBe(1);

    // Pre-aborted signal executes zero steps
    const preAbortedExecuted: string[] = [];
    let preCancel = 0;
    const preFinished = await runAutoSolveSequence(
      [{ label: '不可执行', durationMs: 0, run: () => { preAbortedExecuted.push('never'); } }],
      { onCancel: () => { preCancel += 1; } },
      controller.signal
    );
    expect(preFinished).toBe(false);
    expect(preAbortedExecuted).toEqual([]);
    expect(preCancel).toBe(1);
  });

  it('interpolates tweenValues cleanly and stops emitting frames after abort', async () => {
    const normalFrames: number[][] = [];
    const acNormal = new AbortController();
    await tweenValues([0, 10], [10, 20], 30, (vals) => normalFrames.push(vals), acNormal.signal);

    expect(normalFrames.length).toBeGreaterThanOrEqual(2);
    expect(normalFrames[normalFrames.length - 1]).toEqual([10, 20]);
    for (let i = 1; i < normalFrames.length; i += 1) {
      expect(normalFrames[i][0]).toBeGreaterThanOrEqual(normalFrames[i - 1][0]);
      expect(normalFrames[i][1]).toBeGreaterThanOrEqual(normalFrames[i - 1][1]);
    }

    // Abort mid-way after the very first frame
    const abortedFrames: number[][] = [];
    const acAbort = new AbortController();
    await tweenValues(
      [0, 0],
      [100, 200],
      200,
      (vals) => {
        abortedFrames.push(vals);
        acAbort.abort();
      },
      acAbort.signal
    );

    expect(abortedFrames).toHaveLength(1);
    expect(abortedFrames[0][0]).toBeLessThan(100);
  });

  it('streams lines progressively and halts remaining lines upon mid-way abort', async () => {
    const lines = ['int main() {', '  int a = 1;', '  int b = 2;', '  out(a + b);', '  return 0;', '}'];
    const updates: Array<{ text: string; activeLine: number }> = [];
    const acNormal = new AbortController();

    await streamLines(lines, 30, (text, activeLine) => updates.push({ text, activeLine }), acNormal.signal);
    expect(updates).toHaveLength(lines.length);
    expect(updates[0]).toEqual({ text: lines[0], activeLine: 1 });
    expect(updates[updates.length - 1]).toEqual({
      text: lines.join('\n'),
      activeLine: lines.length,
    });

    // Mid-way abort at line 2 guarantees lines 3..6 never emit
    const abortedUpdates: Array<{ text: string; activeLine: number }> = [];
    const acAbort = new AbortController();
    await streamLines(
      lines,
      200,
      (text, activeLine) => {
        abortedUpdates.push({ text, activeLine });
        if (activeLine === 2) {
          acAbort.abort();
        }
      },
      acAbort.signal
    );

    expect(abortedUpdates).toHaveLength(2);
    expect(abortedUpdates[1].activeLine).toBe(2);
  });

  it('scales sleepAbortable, tweenValues, streamLines, and AutoSolveStepRuntime with 0.5x vs 2x and supports live mid-step speed changes', async () => {
    expect(AUTO_SOLVE_SPEEDS).toEqual([0.5, 1, 2]);

    const ac = new AbortController();

    // 1. Direct sleepAbortable scaling: 0.5x (~160ms) vs 2x (~40ms)
    const tSlowStart = Date.now();
    await sleepAbortable(80, ac.signal, { getSpeed: () => 0.5 });
    const slowSleepMs = Date.now() - tSlowStart;

    const tFastStart = Date.now();
    await sleepAbortable(80, ac.signal, { getSpeed: () => 2 });
    const fastSleepMs = Date.now() - tFastStart;

    expect(slowSleepMs).toBeGreaterThan(fastSleepMs * 1.8);

    // 2. Live mid-step speed switch: starting 400ms wait at 0.5x (would take 800ms),
    // switching to 2x after 40ms should finish well below 550ms
    let liveSpeed: AutoSolveSpeed = 0.5;
    const tSwitchStart = Date.now();
    const switchTimer = setTimeout(() => {
      liveSpeed = 2;
    }, 45);
    await sleepAbortable(400, ac.signal, { getSpeed: () => liveSpeed });
    clearTimeout(switchTimer);
    const switchedMs = Date.now() - tSwitchStart;
    expect(switchedMs).toBeLessThan(550);

    // 3. runAutoSolveSequence passes pre-bound AutoSolveStepRuntime helpers that scale with speed
    const observedSpeeds: AutoSolveSpeed[] = [];
    const tweenOut: number[][] = [];
    const streamedLines: number[] = [];

    const makeRuntimeSteps = (): AutoSolveStep[] => [
      {
        label: '缓动步骤',
        durationMs: 60,
        run: async (_sig, runtime) => {
          expect(runtime).toBeDefined();
          observedSpeeds.push(runtime!.getSpeed());
          await runtime!.tween([0], [10], 60, (vals) => tweenOut.push(vals));
        },
      },
      {
        label: '流式步骤',
        durationMs: 60,
        run: async (_sig, runtime) => {
          observedSpeeds.push(runtime!.getSpeed());
          await runtime!.streamLines(['line1', 'line2', 'line3'], 60, (_text, line) => {
            streamedLines.push(line);
          });
        },
      },
    ];

    const tSeqSlowStart = Date.now();
    const slowOk = await runAutoSolveSequence(
      makeRuntimeSteps(),
      {},
      ac.signal,
      { getSpeed: () => 0.5 }
    );
    const seqSlowMs = Date.now() - tSeqSlowStart;

    const tSeqFastStart = Date.now();
    const fastOk = await runAutoSolveSequence(
      makeRuntimeSteps(),
      {},
      ac.signal,
      { getSpeed: () => 2 }
    );
    const seqFastMs = Date.now() - tSeqFastStart;

    expect(slowOk).toBe(true);
    expect(fastOk).toBe(true);
    expect(observedSpeeds).toEqual([0.5, 0.5, 2, 2]);
    expect(tweenOut[tweenOut.length - 1]).toEqual([10]);
    expect(streamedLines.slice(-3)).toEqual([1, 2, 3]);
    expect(seqSlowMs).toBeGreaterThan(seqFastMs * 1.6);
  });

  it('freezes execution across steps, tweens, and streams while paused and resumes cleanly', async () => {
    let paused = false;
    let speed: AutoSolveSpeed = 1;
    const waiters = new Set<() => void>();

    const pause = () => {
      paused = true;
    };
    const resume = () => {
      paused = false;
      for (const wake of Array.from(waiters)) {
        waiters.delete(wake);
        wake();
      }
    };

    const runtime: AutoSolveRuntimeOptions = {
      getSpeed: () => speed,
      isPaused: () => paused,
      waitWhilePaused: (signal: AbortSignal) => {
        if (signal.aborted || !paused) {
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          const finish = () => {
            waiters.delete(finish);
            signal.removeEventListener('abort', finish);
            resolve();
          };
          waiters.add(finish);
          signal.addEventListener('abort', finish, { once: true });
        });
      },
    };

    const executed: string[] = [];
    const frames: number[][] = [];
    const linesSeen: number[] = [];
    let completed = 0;
    let cancelled = 0;
    const ac = new AbortController();

    const steps: AutoSolveStep[] = [
      {
        label: '步骤一（触发暂停）',
        durationMs: 20,
        run: () => {
          executed.push('s1');
          pause();
        },
      },
      {
        label: '步骤二（缓动）',
        durationMs: 40,
        run: async (_sig, rt) => {
          executed.push('s2');
          await rt!.tween([0], [100], 40, (v) => frames.push(v));
        },
      },
      {
        label: '步骤三（流式）',
        durationMs: 30,
        run: async (_sig, rt) => {
          executed.push('s3');
          await rt!.streamLines(['a', 'b'], 30, (_txt, idx) => linesSeen.push(idx));
        },
      },
    ];

    const runPromise = runAutoSolveSequence(
      steps,
      {
        onComplete: () => {
          completed += 1;
        },
        onCancel: () => {
          cancelled += 1;
        },
      },
      ac.signal,
      runtime
    );

    // Wait while paused: step 2 must NOT run
    await new Promise((r) => setTimeout(r, 90));
    expect(executed).toEqual(['s1']);
    expect(frames).toHaveLength(0);
    expect(completed).toBe(0);

    // Resume at 2x speed and verify clean completion
    speed = 2;
    resume();
    const finished = await runPromise;

    expect(finished).toBe(true);
    expect(executed).toEqual(['s1', 's2', 's3']);
    expect(frames[frames.length - 1]).toEqual([100]);
    expect(linesSeen).toEqual([1, 2]);
    expect(completed).toBe(1);
    expect(cancelled).toBe(0);

    // Also verify mid-stream pause freezes line emissions until resumed (without custom waitWhilePaused)
    let pollPaused = false;
    const pollLines: number[] = [];
    const streamPromise = streamLines(
      ['L1', 'L2', 'L3', 'L4'],
      80,
      (_text, activeLine) => {
        pollLines.push(activeLine);
        if (activeLine === 1) {
          pollPaused = true;
        }
      },
      ac.signal,
      { isPaused: () => pollPaused }
    );

    await new Promise((r) => setTimeout(r, 90));
    expect(pollLines).toEqual([1]);

    pollPaused = false;
    await streamPromise;
    expect(pollLines).toEqual([1, 2, 3, 4]);
  });

  it('resolves cleanly with false when aborted while paused without executing remaining steps', async () => {
    let paused = false;
    const waiters = new Set<() => void>();

    const runtime: AutoSolveRuntimeOptions = {
      isPaused: () => paused,
      waitWhilePaused: (signal: AbortSignal) => {
        if (signal.aborted || !paused) {
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          const finish = () => {
            waiters.delete(finish);
            signal.removeEventListener('abort', finish);
            resolve();
          };
          waiters.add(finish);
          signal.addEventListener('abort', finish, { once: true });
        });
      },
    };

    const executed: string[] = [];
    let completed = 0;
    let cancelled = 0;
    const controller = new AbortController();

    const steps: AutoSolveStep[] = [
      {
        label: '步骤一（执行后暂停）',
        durationMs: 30,
        run: () => {
          executed.push('s1');
          paused = true;
        },
      },
      {
        label: '步骤二（暂停中止后不可执行）',
        durationMs: 30,
        run: () => {
          executed.push('s2');
        },
      },
      {
        label: '步骤三（暂停中止后不可执行）',
        durationMs: 30,
        run: () => {
          executed.push('s3');
        },
      },
    ];

    const runPromise = runAutoSolveSequence(
      steps,
      {
        onComplete: () => {
          completed += 1;
        },
        onCancel: () => {
          cancelled += 1;
        },
      },
      controller.signal,
      runtime
    );

    await new Promise((r) => setTimeout(r, 70));
    expect(executed).toEqual(['s1']);

    const abortStart = Date.now();
    controller.abort();
    const finished = await runPromise;

    expect(Date.now() - abortStart).toBeLessThan(250);
    expect(finished).toBe(false);
    expect(executed).toEqual(['s1']);
    expect(completed).toBe(0);
    expect(cancelled).toBe(1);
    expect(waiters.size).toBe(0);
  });

  it('accumulates virtual progress dt * speed and freezes dt = 0 while paused under requestAnimationFrame', async () => {
    const origRaf = globalThis.requestAnimationFrame;
    const origCancelRaf = globalThis.cancelAnimationFrame;

    const queue = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    let now = 1000;

    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextId++;
      queue.set(id, cb);
      return id;
    }) as typeof requestAnimationFrame;

    globalThis.cancelAnimationFrame = ((id: number) => {
      queue.delete(id);
    }) as typeof cancelAnimationFrame;

    const flushFrame = (dtMs: number) => {
      now += dtMs;
      const callbacks = Array.from(queue.entries());
      queue.clear();
      for (const [, cb] of callbacks) {
        cb(now);
      }
    };

    try {
      let speed: AutoSolveSpeed = 1;
      let paused = false;
      const waiters = new Set<() => void>();
      const frames: number[][] = [];
      const ac = new AbortController();

      const runtime: AutoSolveRuntimeOptions = {
        getSpeed: () => speed,
        isPaused: () => paused,
        waitWhilePaused: (signal: AbortSignal) => {
          if (signal.aborted || !paused) return Promise.resolve();
          return new Promise<void>((resolve) => {
            const finish = () => {
              waiters.delete(finish);
              signal.removeEventListener('abort', finish);
              resolve();
            };
            waiters.add(finish);
            signal.addEventListener('abort', finish, { once: true });
          });
        },
      };

      const tweenPromise = tweenValues([0], [100], 100, (v) => frames.push(v), ac.signal, runtime);

      // Frame 1 establishes baseline timestamp or advances 0ms from performance.now;
      // advance a couple of frames at 1x speed
      flushFrame(0);
      flushFrame(25);
      const countBeforePause = frames.length;
      expect(countBeforePause).toBeGreaterThanOrEqual(1);
      const valueBeforePause = frames[frames.length - 1][0];
      expect(valueBeforePause).toBeLessThan(100);

      // Pause and let wall clock advance by 5000ms: virtual progress MUST stay frozen
      paused = true;
      flushFrame(5000);
      expect(frames.length).toBe(countBeforePause);

      // Resume at 2x speed: first post-resume frame resets anchor (dt=0),
      // then a 40ms real frame advances 80ms virtual -> finishes cleanly at [100]
      paused = false;
      speed = 2;
      for (const wake of Array.from(waiters)) {
        waiters.delete(wake);
        wake();
      }
      await Promise.resolve();
      await Promise.resolve();
      flushFrame(0);
      flushFrame(50);

      await tweenPromise;
      expect(frames[frames.length - 1]).toEqual([100]);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancelRaf;
    }
  });
});
