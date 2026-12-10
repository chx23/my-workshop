import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type AutoSolveStatus = 'idle' | 'running' | 'ready_to_submit' | 'cancelled';

export type AutoSolveSpeed = 0.5 | 1 | 2 | 4;

export const AUTO_SOLVE_SPEEDS: readonly AutoSolveSpeed[] = [0.5, 1, 2, 4];

export interface AutoSolveRuntimeOptions {
  readonly getSpeed?: () => AutoSolveSpeed;
  readonly isPaused?: () => boolean;
  readonly waitWhilePaused?: (signal: AbortSignal) => Promise<void>;
}

export interface AutoSolveStepRuntime {
  readonly sleep: (ms: number) => Promise<void>;
  readonly tween: (
    from: readonly number[],
    to: readonly number[],
    durationMs: number,
    onFrame: (values: number[]) => void
  ) => Promise<void>;
  readonly streamLines: (
    targetLines: readonly string[],
    totalDurationMs: number,
    onUpdate: (text: string, activeLine: number) => void
  ) => Promise<void>;
  readonly getSpeed: () => AutoSolveSpeed;
  readonly waitWhilePaused: () => Promise<void>;
}

export interface AutoSolveStep {
  readonly label: string;
  readonly durationMs: number;
  readonly run: (signal: AbortSignal, runtime?: AutoSolveStepRuntime) => void | Promise<void>;
}

export interface AutoSolveCallbacks {
  readonly onStepStart?: (stepIndex: number, step: AutoSolveStep, totalSteps: number) => void;
  readonly onComplete?: () => void;
  readonly onCancel?: () => void;
}

export interface AutoSolveController {
  readonly status: AutoSolveStatus;
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly stepLabel: string;
  readonly progressPercent: number;
  readonly speed: AutoSolveSpeed;
  readonly setSpeed: (speed: AutoSolveSpeed) => void;
  readonly isPaused: boolean;
  readonly togglePause: () => void;
  readonly pause: () => void;
  readonly resume: () => void;
  readonly start: (steps: readonly AutoSolveStep[]) => void;
  readonly cancel: () => void;
  readonly reset: () => void;
  readonly markManualEdit: () => void;
}

const REDUCED_MOTION_MAX_STEP_MS = 30;
const SLEEP_TICK_MS = 40;
const PAUSE_POLL_MS = 25;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function resolveDurationMs(ms: number, reduced = prefersReducedMotion()): number {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return reduced ? Math.min(safeMs, REDUCED_MOTION_MAX_STEP_MS) : safeMs;
}

function normalizeSpeed(raw: unknown): AutoSolveSpeed {
  if (raw === 0.5 || raw === 1 || raw === 2 || raw === 4) {
    return raw;
  }
  return 1;
}

function readSpeed(runtime?: AutoSolveRuntimeOptions): AutoSolveSpeed {
  return normalizeSpeed(runtime?.getSpeed?.());
}

function readEffectiveSpeed(runtime: AutoSolveRuntimeOptions | undefined, reduced: boolean): number {
  const speed = readSpeed(runtime);
  return reduced ? Math.max(1, speed) : speed;
}

function readPaused(runtime?: AutoSolveRuntimeOptions): boolean {
  return Boolean(runtime?.isPaused?.());
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function sleepRaw(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || ms <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      signal.removeEventListener('abort', onAbort);
      resolve();
    };

    const onAbort = () => {
      finish();
    };

    signal.addEventListener('abort', onAbort, { once: true });
    timerId = setTimeout(finish, ms);
  });
}

async function waitUntilUnpaused(
  signal: AbortSignal,
  runtime?: AutoSolveRuntimeOptions
): Promise<void> {
  while (!signal.aborted && readPaused(runtime)) {
    if (runtime?.waitWhilePaused) {
      await runtime.waitWhilePaused(signal);
      if (signal.aborted || !readPaused(runtime)) {
        return;
      }
      // Guard against a custom waiter resolving synchronously while still paused
      await sleepRaw(PAUSE_POLL_MS, signal);
    } else {
      await sleepRaw(PAUSE_POLL_MS, signal);
    }
  }
}

/**
 * Sleeps for up to `ms` virtual milliseconds (auto-compressed to <= 30ms under
 * prefers-reduced-motion). Slices waits into ~40ms responsive ticks when `runtime`
 * is provided so live speed changes (0.5x / 1x / 2x) and Pause/Resume take effect
 * mid-step. Resolves immediately and releases timers/listeners when `signal` aborts.
 */
export async function sleepAbortable(
  ms: number,
  signal: AbortSignal,
  runtime?: AutoSolveRuntimeOptions
): Promise<void> {
  if (signal.aborted) {
    return;
  }
  const reduced = prefersReducedMotion();
  const effectiveMs = resolveDurationMs(ms, reduced);
  if (effectiveMs <= 0) {
    if (readPaused(runtime)) {
      await waitUntilUnpaused(signal, runtime);
    }
    return;
  }

  if (!runtime) {
    await sleepRaw(effectiveMs, signal);
    return;
  }

  let virtualElapsed = 0;
  while (!signal.aborted && virtualElapsed < effectiveMs) {
    if (readPaused(runtime)) {
      await waitUntilUnpaused(signal, runtime);
      if (signal.aborted) {
        return;
      }
    }

    const speed = readEffectiveSpeed(runtime, reduced);
    const remainingVirtual = effectiveMs - virtualElapsed;
    const remainingRealMs = remainingVirtual / speed;
    const chunkRealMs = Math.min(SLEEP_TICK_MS, remainingRealMs);

    const tickStart = nowMs();
    await sleepRaw(chunkRealMs, signal);
    if (signal.aborted) {
      return;
    }

    const actualRealDt = Math.max(0, nowMs() - tickStart);
    const effectiveRealDt = Math.max(actualRealDt, chunkRealMs);
    virtualElapsed += effectiveRealDt * speed;
  }
}

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Smoothly interpolates numeric arrays using requestAnimationFrame + easeInOutCubic
 * in browsers (accumulating virtual progress `dt * speed` and freezing `dt = 0` while paused),
 * or abortable speed/pause-aware stepped timers in non-DOM test environments.
 * Immediately stops emitting frames on AbortSignal cancellation.
 */
export async function tweenValues(
  from: readonly number[],
  to: readonly number[],
  durationMs: number,
  onFrame: (values: number[]) => void,
  signal: AbortSignal,
  runtime?: AutoSolveRuntimeOptions
): Promise<void> {
  if (signal.aborted) {
    return;
  }
  if (readPaused(runtime)) {
    await waitUntilUnpaused(signal, runtime);
    if (signal.aborted) {
      return;
    }
  }

  const len = Math.min(from.length, to.length);
  const reduced = prefersReducedMotion();
  const effectiveMs = resolveDurationMs(durationMs, reduced);

  if (effectiveMs <= 0) {
    onFrame(to.slice(0, len));
    return;
  }

  const hasRaf =
    typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function';

  if (hasRaf) {
    await new Promise<void>((resolve) => {
      let settled = false;
      let rafId = 0;
      let virtualElapsed = 0;
      let lastFrameTime: number | null = nowMs();

      const cleanup = () => {
        if (settled) return;
        settled = true;
        if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        signal.removeEventListener('abort', onAbort);
        resolve();
      };

      const onAbort = () => {
        cleanup();
      };

      const scheduleOrWaitPause = () => {
        if (settled || signal.aborted) {
          cleanup();
          return;
        }
        if (readPaused(runtime)) {
          lastFrameTime = null;
          void waitUntilUnpaused(signal, runtime).then(() => {
            if (settled || signal.aborted) {
              cleanup();
              return;
            }
            lastFrameTime = null;
            rafId = requestAnimationFrame(tick);
          });
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      const tick = (frameTime: number) => {
        rafId = 0;
        if (settled || signal.aborted) {
          cleanup();
          return;
        }
        if (readPaused(runtime)) {
          scheduleOrWaitPause();
          return;
        }
        if (lastFrameTime === null) {
          lastFrameTime = frameTime;
          scheduleOrWaitPause();
          return;
        }
        const dt = Math.max(0, frameTime - lastFrameTime);
        lastFrameTime = frameTime;
        const speed = readEffectiveSpeed(runtime, reduced);
        virtualElapsed += dt * speed;
        const rawT = Math.min(1, Math.max(0, virtualElapsed / effectiveMs));
        if (rawT >= 1) {
          onFrame(to.slice(0, len));
          cleanup();
          return;
        }
        const eased = easeInOutCubic(rawT);
        const interpolated = new Array<number>(len);
        for (let i = 0; i < len; i += 1) {
          interpolated[i] = from[i] + (to[i] - from[i]) * eased;
        }
        onFrame(interpolated);
        scheduleOrWaitPause();
      };

      signal.addEventListener('abort', onAbort, { once: true });
      scheduleOrWaitPause();
    });
    return;
  }

  // Non-DOM fallback (e.g. Vitest node environment)
  const frameCount = Math.max(2, Math.min(8, Math.ceil(effectiveMs / 16)));
  const frameDelay = effectiveMs / frameCount;

  for (let frame = 1; frame <= frameCount; frame += 1) {
    await sleepAbortable(frameDelay, signal, runtime);
    if (signal.aborted) {
      return;
    }
    if (readPaused(runtime)) {
      await waitUntilUnpaused(signal, runtime);
      if (signal.aborted) {
        return;
      }
    }
    if (frame === frameCount) {
      onFrame(to.slice(0, len));
      return;
    }
    const eased = easeInOutCubic(frame / frameCount);
    const interpolated = new Array<number>(len);
    for (let i = 0; i < len; i += 1) {
      interpolated[i] = from[i] + (to[i] - from[i]) * eased;
    }
    onFrame(interpolated);
  }
}

/**
 * Streams code lines smoothly over `totalDurationMs` (respecting live speed and pause).
 * `activeLine` is 1-based (0 only when `targetLines` is empty).
 * Stops emitting immediately when `signal` aborts.
 */
export async function streamLines(
  targetLines: readonly string[],
  totalDurationMs: number,
  onUpdate: (text: string, activeLine: number) => void,
  signal: AbortSignal,
  runtime?: AutoSolveRuntimeOptions
): Promise<void> {
  if (signal.aborted) {
    return;
  }
  if (readPaused(runtime)) {
    await waitUntilUnpaused(signal, runtime);
    if (signal.aborted) {
      return;
    }
  }
  if (targetLines.length === 0) {
    onUpdate('', 0);
    return;
  }

  const effectiveMs = resolveDurationMs(totalDurationMs);
  const linesPerTick = targetLines.length > 60 ? Math.ceil(targetLines.length / 40) : 1;
  const chunks = Math.ceil(targetLines.length / linesPerTick);
  const delayPerChunk = chunks > 0 ? effectiveMs / chunks : 0;

  for (let chunk = 0; chunk < chunks; chunk += 1) {
    if (readPaused(runtime)) {
      await waitUntilUnpaused(signal, runtime);
    }
    if (signal.aborted) {
      return;
    }
    const end = Math.min(targetLines.length, (chunk + 1) * linesPerTick);
    onUpdate(targetLines.slice(0, end).join('\n'), end);

    if (signal.aborted) {
      return;
    }
    if (delayPerChunk > 0) {
      await sleepAbortable(delayPerChunk, signal, runtime);
      if (signal.aborted) {
        return;
      }
    }
  }
}

/**
 * Pure async step sequence runner for Auto-Solve demonstrations.
 * Returns `true` if all steps completed normally, or `false` if cancelled via `signal`.
 * Guarantees remaining steps NEVER execute after `signal` aborts, and cleanly pauses
 * between or inside steps when `runtime` reports paused state.
 */
export async function runAutoSolveSequence(
  steps: readonly AutoSolveStep[],
  callbacks: AutoSolveCallbacks,
  signal: AbortSignal,
  runtime?: AutoSolveRuntimeOptions
): Promise<boolean> {
  if (signal.aborted) {
    callbacks.onCancel?.();
    return false;
  }

  for (let i = 0; i < steps.length; i += 1) {
    if (readPaused(runtime)) {
      await waitUntilUnpaused(signal, runtime);
    }
    if (signal.aborted) {
      callbacks.onCancel?.();
      return false;
    }

    const step = steps[i];
    callbacks.onStepStart?.(i, step, steps.length);

    let usedRuntimeHelpers = false;
    let virtualConsumed = 0;

    const stepRuntime: AutoSolveStepRuntime = {
      sleep: async (ms: number) => {
        usedRuntimeHelpers = true;
        const planned = resolveDurationMs(ms);
        await sleepAbortable(ms, signal, runtime);
        if (!signal.aborted) {
          virtualConsumed += planned;
        }
      },
      tween: async (from, to, durationMs, onFrame) => {
        usedRuntimeHelpers = true;
        const planned = resolveDurationMs(durationMs);
        await tweenValues(from, to, durationMs, onFrame, signal, runtime);
        if (!signal.aborted) {
          virtualConsumed += planned;
        }
      },
      streamLines: async (targetLines, totalDurationMs, onUpdate) => {
        usedRuntimeHelpers = true;
        const planned = resolveDurationMs(totalDurationMs);
        await streamLines(targetLines, totalDurationMs, onUpdate, signal, runtime);
        if (!signal.aborted) {
          virtualConsumed += planned;
        }
      },
      getSpeed: () => readSpeed(runtime),
      waitWhilePaused: () => waitUntilUnpaused(signal, runtime),
    };

    const stepStart = nowMs();
    try {
      await step.run(signal, stepRuntime);
    } catch (error) {
      if (signal.aborted) {
        callbacks.onCancel?.();
        return false;
      }
      throw error;
    }

    if (signal.aborted) {
      callbacks.onCancel?.();
      return false;
    }

    const targetDuration = resolveDurationMs(step.durationMs);
    const remaining = usedRuntimeHelpers
      ? targetDuration - virtualConsumed
      : targetDuration - (nowMs() - stepStart);
    if (remaining > 0) {
      await sleepAbortable(remaining, signal, runtime);
    }

    if (signal.aborted) {
      callbacks.onCancel?.();
      return false;
    }
  }

  if (readPaused(runtime)) {
    await waitUntilUnpaused(signal, runtime);
  }
  if (signal.aborted) {
    callbacks.onCancel?.();
    return false;
  }

  callbacks.onComplete?.();
  return true;
}

interface RunnerState {
  readonly status: AutoSolveStatus;
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly stepLabel: string;
}

const IDLE_STATE: RunnerState = {
  status: 'idle',
  stepIndex: 0,
  totalSteps: 0,
  stepLabel: '',
};

/**
 * React hook orchestrating cancellable Auto-Solve playback with live speed
 * (`0.5x | 1x | 2x`) and Pause/Resume support.
 * Automatically aborts on unmount or whenever any dependency in `resetDeps` changes
 * (clearing `isPaused` while preserving the user's chosen `speed`).
 */
export function useAutoSolveRunner(resetDeps?: readonly unknown[]): AutoSolveController {
  const [state, setState] = useState<RunnerState>(IDLE_STATE);
  const [speed, setSpeedState] = useState<AutoSolveSpeed>(1);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef<number>(0);
  const speedRef = useRef<AutoSolveSpeed>(1);
  const pausedRef = useRef<boolean>(false);
  const pauseWaitersRef = useRef<Set<() => void>>(new Set());

  const flushPauseWaiters = useCallback(() => {
    if (pauseWaitersRef.current.size === 0) return;
    const waiters = Array.from(pauseWaitersRef.current);
    pauseWaitersRef.current.clear();
    for (const wake of waiters) {
      wake();
    }
  }, []);

  const clearPauseState = useCallback(() => {
    if (pausedRef.current) {
      pausedRef.current = false;
    }
    flushPauseWaiters();
    setIsPaused((prev) => (prev ? false : prev));
  }, [flushPauseWaiters]);

  const setSpeed = useCallback((nextSpeed: AutoSolveSpeed) => {
    const normalized = normalizeSpeed(nextSpeed);
    speedRef.current = normalized;
    setSpeedState(normalized);
  }, []);

  const pause = useCallback(() => {
    if (!abortRef.current || pausedRef.current) return;
    pausedRef.current = true;
    setIsPaused(true);
  }, []);

  const resume = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    flushPauseWaiters();
    setIsPaused(false);
  }, [flushPauseWaiters]);

  const togglePause = useCallback(() => {
    if (pausedRef.current) {
      resume();
    } else {
      pause();
    }
  }, [pause, resume]);

  const waitWhilePaused = useCallback((signal: AbortSignal): Promise<void> => {
    if (signal.aborted || !pausedRef.current) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        pauseWaitersRef.current.delete(finish);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      pauseWaitersRef.current.add(finish);
      signal.addEventListener('abort', finish, { once: true });
      if (signal.aborted || !pausedRef.current) {
        finish();
      }
    });
  }, []);

  const abortInFlight = useCallback(() => {
    runIdRef.current += 1;
    clearPauseState();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, [clearPauseState]);

  const reset = useCallback(() => {
    abortInFlight();
    setState((prev) => (prev.status === 'idle' && prev.totalSteps === 0 ? prev : IDLE_STATE));
  }, [abortInFlight]);

  const cancel = useCallback(() => {
    abortInFlight();
    setState((prev) =>
      prev.status === 'running'
        ? {
            ...prev,
            status: 'cancelled',
            stepLabel: '已停止自动演示，可继续手动编辑',
          }
        : prev
    );
  }, [abortInFlight]);

  const markManualEdit = useCallback(() => {
    abortInFlight();
    setState((prev) => (prev.status === 'idle' && prev.totalSteps === 0 ? prev : IDLE_STATE));
  }, [abortInFlight]);

  const start = useCallback(
    (steps: readonly AutoSolveStep[]) => {
      abortInFlight();
      const currentRunId = runIdRef.current;

      if (steps.length === 0) {
        setState({
          status: 'ready_to_submit',
          stepIndex: 0,
          totalSteps: 0,
          stepLabel: '',
        });
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      setState({
        status: 'running',
        stepIndex: 0,
        totalSteps: steps.length,
        stepLabel: steps[0].label,
      });

      const runtime: AutoSolveRuntimeOptions = {
        getSpeed: () => speedRef.current,
        isPaused: () => pausedRef.current,
        waitWhilePaused,
      };

      void runAutoSolveSequence(
        steps,
        {
          onStepStart: (idx, step, total) => {
            if (runIdRef.current !== currentRunId) return;
            setState({
              status: 'running',
              stepIndex: idx,
              totalSteps: total,
              stepLabel: step.label,
            });
          },
          onComplete: () => {
            if (runIdRef.current !== currentRunId) return;
            abortRef.current = null;
            clearPauseState();
            setState({
              status: 'ready_to_submit',
              stepIndex: steps.length,
              totalSteps: steps.length,
              stepLabel: '',
            });
          },
          onCancel: () => {
            if (runIdRef.current !== currentRunId) return;
            abortRef.current = null;
            clearPauseState();
            setState((prev) => ({
              ...prev,
              status: 'cancelled',
            }));
          },
        },
        controller.signal,
        runtime
      ).catch(() => {
        if (runIdRef.current !== currentRunId) return;
        abortRef.current = null;
        clearPauseState();
        setState(IDLE_STATE);
      });
    },
    [abortInFlight, clearPauseState, waitWhilePaused]
  );

  // Abort and reset whenever any value in resetDeps (e.g. activeLessonId) changes
  const prevResetDepsRef = useRef<readonly unknown[] | undefined>(resetDeps);
  useEffect(() => {
    const prev = prevResetDepsRef.current;
    prevResetDepsRef.current = resetDeps;
    if (!prev || !resetDeps) return;
    const changed =
      prev.length !== resetDeps.length ||
      resetDeps.some((value, idx) => !Object.is(value, prev[idx]));
    if (changed) {
      reset();
    }
  });

  // Always abort on unmount
  useEffect(() => {
    return () => {
      abortInFlight();
    };
  }, [abortInFlight]);

  const progressPercent = useMemo(() => {
    if (state.status === 'ready_to_submit') {
      return 100;
    }
    if (state.status === 'running' && state.totalSteps > 0) {
      return Math.min(100, Math.max(5, Math.round(((state.stepIndex + 1) / state.totalSteps) * 100)));
    }
    return 0;
  }, [state.status, state.stepIndex, state.totalSteps]);

  return useMemo<AutoSolveController>(
    () => ({
      status: state.status,
      stepIndex: state.stepIndex,
      totalSteps: state.totalSteps,
      stepLabel: state.stepLabel,
      progressPercent,
      speed,
      setSpeed,
      isPaused,
      togglePause,
      pause,
      resume,
      start,
      cancel,
      reset,
      markManualEdit,
    }),
    [
      state,
      progressPercent,
      speed,
      setSpeed,
      isPaused,
      togglePause,
      pause,
      resume,
      start,
      cancel,
      reset,
      markManualEdit,
    ]
  );
}
