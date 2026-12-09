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
  getStageItems,
  getStageLessons,
  getStageSandbox,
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

describe('unlock mode and completion helpers', () => {
  it('unlocks entry lessons and sandboxes in guided mode, and all lessons in demo mode', () => {
    const empty: Record<string, CompletionRecord> = {};

    expect(isLessonUnlocked(LESSON_BY_ID.L01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.R01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.C01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID.N01, empty, 'guided')).toBe(true);
    expect(isLessonUnlocked(LESSON_BY_ID['S-LOGIC'], empty, 'guided')).toBe(true);

    expect(isLessonUnlocked(LESSON_BY_ID.L02, empty, 'guided')).toBe(false);
    expect(isLessonUnlocked(LESSON_BY_ID.N08, empty, 'guided')).toBe(false);

    expect(isLessonUnlocked(LESSON_BY_ID.L02, empty, 'demo')).toBe(true);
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

describe('platform storage and strict JSON import validation', () => {
  it('roundtrips workspace via export/import JSON and localStorage adapter', () => {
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
      },
      drafts: { 'risc:R06': 'MOVI R0, 1\nHLT' },
      customLibraries: { logic: ['NOT'] },
    };

    const exported = exportWorkspaceJson(custom);
    const imported = importWorkspaceJson(exported);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.value).toEqual(custom);
    }

    const mem = new MemoryStorage();
    expect(saveWorkspace(custom, mem)).toBe(true);
    expect(mem.getItem(STORAGE_KEY)).toBeTruthy();
    expect(loadWorkspace(mem)).toEqual(custom);
  });

  it('rejects malformed JSON and schema violations without throwing', () => {
    expect(importWorkspaceJson('').ok).toBe(false);
    expect(importWorkspaceJson('{not-valid-json').ok).toBe(false);
    expect(importWorkspaceJson('[]').ok).toBe(false);
    expect(importWorkspaceJson('null').ok).toBe(false);

    const valid = createDefaultWorkspace('2026-12-09T10:00:00.000Z');

    expect(validateWorkspace({ ...valid, version: 2 }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, theme: 'neon' }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, unlockMode: 'admin' }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, activeView: 'secret' }).ok).toBe(false);

    // Cross-stage activeLesson mismatch
    expect(
      validateWorkspace({
        ...valid,
        activeLessons: { ...valid.activeLessons, logic: 'N01' },
      }).ok
    ).toBe(false);

    // Unknown lesson in completions
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          X99: { lessonId: 'X99', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: 0 },
        },
      }).ok
    ).toBe(false);

    // Mismatched lessonId key vs record
    expect(
      validateWorkspace({
        ...valid,
        completions: {
          L01: { lessonId: 'L02', completedAt: '2026-12-09T10:00:00Z', origin: 'user', hintsUsed: 0 },
        },
      }).ok
    ).toBe(false);

    // Negative or non-integer hintsUsed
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

    // Non-plain-object drafts/customLibraries
    expect(validateWorkspace({ ...valid, drafts: ['bad'] }).ok).toBe(false);
    expect(validateWorkspace({ ...valid, customLibraries: null }).ok).toBe(false);

    // Corrupted localStorage falls back cleanly to default workspace
    const badMem = new MemoryStorage();
    badMem.setItem(STORAGE_KEY, '{"version": 999}');
    const loaded = loadWorkspace(badMem);
    expect(loaded.version).toBe(1);
    expect(loaded.theme).toBe('light');
    expect(loaded.unlockMode).toBe('guided');
  });
});
