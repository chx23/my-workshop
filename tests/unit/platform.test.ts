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
  LESSON_BY_ID,
  WORLDS,
  getMissingPrerequisites,
  getNextLesson,
  getResumeLesson,
  getWorldLessons,
  isWorldUnlocked,
} from '../../src/platform/catalog.ts';
import {
  WORLD_IDS,
  computeTrackProgress,
  isLessonUnlocked,
  mergeCompletion,
  type CompletionRecord,
} from '../../src/platform/contracts.ts';
import {
  LEGACY_STORAGE_KEY,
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
  readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

const done = (lessonId: string, origin: CompletionRecord['origin'] = 'user', stars?: number): CompletionRecord => ({
  lessonId,
  completedAt: '2026-12-01T00:00:00.000Z',
  origin,
  hintsUsed: 0,
  ...(stars !== undefined ? { stars } : {}),
});

describe('v3 world catalog', () => {
  it('registers 8 worlds, 73 lessons and 8 sandboxes with unique ids', () => {
    expect(WORLDS.map((w) => w.id)).toEqual([...WORLD_IDS]);
    expect(ALL_LESSONS).toHaveLength(73);
    expect(ALL_SANDBOXES).toHaveLength(8);
    expect(new Set(CATALOG.map((l) => l.id)).size).toBe(CATALOG.length);
    const perWorld = Object.fromEntries(WORLD_IDS.map((w) => [w, getWorldLessons(w).length]));
    expect(perWorld).toEqual({ bits: 6, logic: 14, cpu: 12, compiler: 7, os: 7, algo: 11, ai: 11, theory: 5 });
  });

  it('keeps every v2 lesson id so old saves still resolve', () => {
    const legacy = [
      ...Array.from({ length: 14 }, (_, i) => `L${String(i + 1).padStart(2, '0')}`),
      ...Array.from({ length: 6 }, (_, i) => `R0${i + 1}`),
      ...Array.from({ length: 6 }, (_, i) => `C0${i + 1}`),
      ...Array.from({ length: 8 }, (_, i) => `N0${i + 1}`),
      'S-LOGIC', 'S-RISC', 'S-COMPILER', 'S-NEURAL',
    ];
    for (const id of legacy) expect(LESSON_BY_ID[id], id).toBeDefined();
  });

  it('has prerequisites that exist and form an acyclic graph', () => {
    for (const lesson of CATALOG) {
      for (const req of lesson.prerequisiteIds) expect(LESSON_BY_ID[req], `${lesson.id} → ${req}`).toBeDefined();
    }
    const visiting = new Set<string>();
    const ok = new Set<string>();
    const visit = (id: string): void => {
      if (ok.has(id)) return;
      expect(visiting.has(id), `cycle at ${id}`).toBe(false);
      visiting.add(id);
      LESSON_BY_ID[id].prerequisiteIds.forEach(visit);
      visiting.delete(id);
      ok.add(id);
    };
    CATALOG.forEach((l) => visit(l.id));
  });
});

describe('unlocking, progress and next-lesson routing', () => {
  it('opens only entry worlds in guided mode and everything in demo mode', () => {
    expect(isWorldUnlocked('bits', {}, 'guided')).toBe(true);
    expect(isWorldUnlocked('cpu', {}, 'guided')).toBe(false);
    expect(isWorldUnlocked('cpu', {}, 'demo')).toBe(true);
    expect(isWorldUnlocked('logic', { D01: done('D01') }, 'guided')).toBe(true);
    expect(ALL_SANDBOXES.every((s) => isLessonUnlocked(s, {}, 'guided'))).toBe(true);
  });

  it('reports missing prerequisites and resumes at the first open, unfinished lesson', () => {
    expect(getMissingPrerequisites(LESSON_BY_ID.R04, {}).map((l) => l.id)).toEqual(['R03']);
    expect(getResumeLesson('bits', { D01: done('D01') }, 'guided').id).toBe('D02');
    expect(getResumeLesson('cpu', {}, 'guided').id).toBe('V01');
  });

  it('routes next lesson inside a world, then across to a dependent world', () => {
    expect(getNextLesson('R03')?.id).toBe('R04');
    expect(getNextLesson('D06')).toBeNull();
    expect(getNextLesson('D01')?.id).toBe('D02');
    expect(getNextLesson('L14')).toBeNull();
    expect(getNextLesson('L11')?.id).toBe('L12');
    expect(getNextLesson('S-RISC')).toBeNull();
    expect(getNextLesson('V04')?.id).toBe('R01');
  });

  it('never lets auto/demo overwrite a user proof, and keeps the best star count', () => {
    let map = mergeCompletion({}, done('L01', 'user', 2));
    map = mergeCompletion(map, done('L01', 'auto', 3));
    expect(map.L01.origin).toBe('user');
    map = mergeCompletion(map, done('L01', 'user', 1));
    expect(map.L01.stars).toBe(2);
    const p = computeTrackProgress(getWorldLessons('logic'), { L01: done('L01'), L02: done('L02', 'auto'), L03: done('L03', 'demo') });
    expect(p).toMatchObject({ total: 14, completed: 3, userCompleted: 1, autoCompleted: 1, demoCompleted: 1, percent: 21 });
  });
});

describe('workspace storage v2', () => {
  it('roundtrips through JSON and storage', () => {
    const storage = new MemoryStorage();
    const ws = {
      ...createDefaultWorkspace('2026-12-01T00:00:00.000Z'),
      completions: { R04: done('R04', 'user', 3) },
      activeLessons: { cpu: 'R04' },
      introsSeen: { R04: true as const },
      drafts: { 'cpu:R04': { source: 'HLT', nested: [1, { a: null }] } },
    };
    expect(saveWorkspace(ws, storage)).toBe(true);
    expect(storage.store.has(STORAGE_KEY)).toBe(true);
    expect(loadWorkspace(storage)).toEqual(ws);
    const back = importWorkspaceJson(exportWorkspaceJson(ws));
    expect(back.ok && back.value).toEqual(ws);
  });

  it('migrates a v1 four-workbench save, keeping completions and drafts', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        updatedAt: '2026-11-01T00:00:00.000Z',
        theme: 'light',
        unlockMode: 'demo',
        activeView: 'risc',
        activeLessons: { logic: 'L03', risc: 'R02', compiler: 'C01', neural: 'N05' },
        completions: { L01: { lessonId: 'L01', completedAt: '2026-11-01T00:00:00.000Z', origin: 'auto', hintsUsed: 1 } },
        drafts: { 'risc:R02': { source: 'HLT', loadedFromDemo: false }, 'compiler:C01': { source: 'x', loadedFromDemo: true, solvedBy: 'demo' }, 'compiler:C02': { source: 'x', loadedFromDemo: true, solvedBy: 'user' } },
        customLibraries: {},
      })
    );
    const ws = loadWorkspace(storage);
    expect(ws.version).toBe(2);
    expect(ws.unlockMode).toBe('demo');
    expect(ws.activeLessons).toEqual({ logic: 'L03', cpu: 'R02', compiler: 'C01', ai: 'N05' });
    expect(ws.completions.L01.origin).toBe('auto');
    expect(ws.drafts['risc:R02']).toEqual({ source: 'HLT', loadedFromDemo: false });
    // Copied under the v3 key so the R02 level can pick the code back up.
    expect(ws.drafts['v3:R02']).toEqual({ source: 'HLT', loadedFromDemo: false });
    // A draft a demonstration wrote stays one: handing it in does not make it the player's.
    expect(Object.keys(ws.drafts).filter((k) => k.startsWith('auto:'))).toEqual(['auto:v3:C01']);
    // Version 6 carried such drafts over without saying so: they are told apart when a v2 save is read.
    const { 'auto:v3:C01': _, ...unmarked } = ws.drafts;
    const again = validateWorkspace({ ...ws, drafts: unmarked });
    expect(again.ok && again.value.drafts).toEqual(ws.drafts);
  });

  it('rejects malformed input without throwing', () => {
    const base = createDefaultWorkspace('2026-12-01T00:00:00.000Z');
    const bad: unknown[] = [
      null,
      [],
      { ...base, version: 3 },
      { ...base, quality: 'ultra' },
      { ...base, unlockMode: 'free' },
      { ...base, updatedAt: 'not-a-date' },
      { ...base, activeLessons: { cpu: 'L01' } },
      { ...base, activeLessons: { neural: 'N01' } },
      { ...base, completions: { ZZZ: done('ZZZ') } },
      { ...base, completions: { L01: { ...done('L01'), stars: 7 } } },
      { ...base, completions: { L01: { ...done('L01'), lessonId: 'L02' } } },
      { ...base, introsSeen: { L01: 'yes' } },
      JSON.parse('{"version":2,"updatedAt":"2026-12-01T00:00:00.000Z","unlockMode":"guided","quality":"auto","introsSeen":{},"activeLessons":{},"completions":{},"drafts":{"__proto__":{"x":1}}}'),
    ];
    for (const input of bad) expect(validateWorkspace(input).ok, JSON.stringify(input)).toBe(false);
    expect(importWorkspaceJson('{oops').ok).toBe(false);
    expect(importWorkspaceJson('').ok).toBe(false);
    const deep: Record<string, unknown> = {};
    let cur = deep;
    for (let i = 0; i < 40; i += 1) {
      cur.n = {};
      cur = cur.n as Record<string, unknown>;
    }
    expect(validateWorkspace({ ...base, drafts: { deep } }).ok).toBe(false);
  });

  it('reset clears progress but keeps preferences', () => {
    const ws = { ...createDefaultWorkspace(), unlockMode: 'demo' as const, quality: 'low' as const, completions: { L01: done('L01') } };
    const reset = resetWorkspaceProgress(ws, '2026-12-02T00:00:00.000Z');
    expect(reset.completions).toEqual({});
    expect(reset.unlockMode).toBe('demo');
    expect(reset.quality).toBe('low');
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
    expect(AUTO_SOLVE_SPEEDS).toEqual([0.5, 1, 2, 4]);

    const ac = new AbortController();

    // 4x is honoured (not normalised back to 1x): 160ms at 4x sleeps ~40ms.
    const tQuadStart = Date.now();
    await sleepAbortable(160, ac.signal, { getSpeed: () => 4 });
    expect(Date.now() - tQuadStart).toBeLessThan(120);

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

describe('timed-action captions follow their actions', () => {
  it('shows each caption only after its action has been dispatched, and keeps total timing', async () => {
    const { toAutoSolveSteps, AUTO_SOLVE_TAIL_MS } = await import('../../src/platform/level/runLevel.ts');
    const dispatched: string[] = [];
    const seenAtCaption: Array<{ label: string; dispatched: string[] }> = [];
    const actions = [
      { action: 'push-4', delayMs: 30, caption: '压入第 4 层' },
      { action: 'type-a', delayMs: 20 },
      { action: 'pop', delayMs: 20, caption: '弹出一层' },
    ];
    const steps = toAutoSolveSteps(actions, (a: string) => dispatched.push(a));

    // lead-in, then one step per action; captions carry forward; holds are the next delays.
    expect(steps.map((s) => s.label)).toEqual(['演示开始', '压入第 4 层', '压入第 4 层', '弹出一层']);
    expect(steps.map((s) => s.durationMs)).toEqual([30, 20, 20, AUTO_SOLVE_TAIL_MS]);

    const ok = await runAutoSolveSequence(
      steps,
      {
        onStepStart: (_i, step) => {
          // the runner publishes the label at step start; record what is on screen a tick later
          queueMicrotask(() => seenAtCaption.push({ label: step.label, dispatched: [...dispatched] }));
        },
      },
      new AbortController().signal,
      { getSpeed: () => 4 }
    );
    expect(ok).toBe(true);
    expect(dispatched).toEqual(['push-4', 'type-a', 'pop']);
    const firstPush = seenAtCaption.find((s) => s.label === '压入第 4 层');
    const firstPop = seenAtCaption.find((s) => s.label === '弹出一层');
    expect(firstPush?.dispatched).toContain('push-4');
    expect(firstPop?.dispatched).toContain('pop');
    expect(seenAtCaption[0]).toEqual({ label: '演示开始', dispatched: [] });
  });
});

describe('cross-world links', () => {
  it('connect real lessons in different worlds, without duplicates', async () => {
    const { CROSS_LINKS, linksFor } = await import('../../src/platform/links.ts');
    const seen = new Set<string>();
    for (const l of CROSS_LINKS) {
      expect(LESSON_BY_ID[l.a], l.a).toBeDefined();
      expect(LESSON_BY_ID[l.b], l.b).toBeDefined();
      expect(LESSON_BY_ID[l.a].world).not.toBe(LESSON_BY_ID[l.b].world);
      const key = [l.a, l.b].sort().join('|');
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
    expect(linksFor('A04').map((x) => x.id).sort()).toEqual(['C05', 'R05']);
    expect(linksFor('S-LOGIC')).toEqual([]);
  });
});
