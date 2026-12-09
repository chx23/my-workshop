import { describe, expect, it } from 'vitest';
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
      demoCompleted: 1,
      percent: 33,
    });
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
