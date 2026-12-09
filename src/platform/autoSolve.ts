import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type AutoSolveStatus = 'idle' | 'running' | 'ready_to_submit' | 'cancelled';

export interface AutoSolveStep {
  readonly label: string;
  readonly durationMs: number;
  readonly run: (signal: AbortSignal) => void | Promise<void>;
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
  readonly start: (steps: readonly AutoSolveStep[]) => void;
  readonly cancel: () => void;
  readonly reset: () => void;
  readonly markManualEdit: () => void;
}

const REDUCED_MOTION_MAX_STEP_MS = 30;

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

function resolveDurationMs(ms: number): number {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return prefersReducedMotion() ? Math.min(safeMs, REDUCED_MOTION_MAX_STEP_MS) : safeMs;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Sleeps for up to `ms` milliseconds (auto-compressed to <= 30ms under prefers-reduced-motion).
 * Resolves immediately and releases timers/listeners when `signal` aborts.
 */
export function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.resolve();
  }
  const effectiveMs = resolveDurationMs(ms);
  if (effectiveMs <= 0) {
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
    timerId = setTimeout(finish, effectiveMs);
  });
}

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Smoothly interpolates numeric arrays using requestAnimationFrame + easeInOutCubic
 * in browsers, or abortable stepped timers in non-DOM test environments.
 * Immediately stops emitting frames on AbortSignal cancellation.
 */
export async function tweenValues(
  from: readonly number[],
  to: readonly number[],
  durationMs: number,
  onFrame: (values: number[]) => void,
  signal: AbortSignal
): Promise<void> {
  if (signal.aborted) {
    return;
  }

  const len = Math.min(from.length, to.length);
  const effectiveMs = resolveDurationMs(durationMs);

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
      const startTime = nowMs();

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

      const tick = (frameTime: number) => {
        if (settled || signal.aborted) {
          cleanup();
          return;
        }
        const rawT = Math.min(1, Math.max(0, (frameTime - startTime) / effectiveMs));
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
        if (signal.aborted) {
          cleanup();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      signal.addEventListener('abort', onAbort, { once: true });
      rafId = requestAnimationFrame(tick);
    });
    return;
  }

  // Non-DOM fallback (e.g. Vitest node environment)
  const frameCount = Math.max(2, Math.min(8, Math.ceil(effectiveMs / 16)));
  const frameDelay = effectiveMs / frameCount;

  for (let frame = 1; frame <= frameCount; frame += 1) {
    await sleepAbortable(frameDelay, signal);
    if (signal.aborted) {
      return;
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
 * Streams code lines smoothly over `totalDurationMs`.
 * `activeLine` is 1-based (0 only when `targetLines` is empty).
 * Stops emitting immediately when `signal` aborts.
 */
export async function streamLines(
  targetLines: readonly string[],
  totalDurationMs: number,
  onUpdate: (text: string, activeLine: number) => void,
  signal: AbortSignal
): Promise<void> {
  if (signal.aborted) {
    return;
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
    if (signal.aborted) {
      return;
    }
    const end = Math.min(targetLines.length, (chunk + 1) * linesPerTick);
    onUpdate(targetLines.slice(0, end).join('\n'), end);

    if (signal.aborted) {
      return;
    }
    if (delayPerChunk > 0) {
      await sleepAbortable(delayPerChunk, signal);
      if (signal.aborted) {
        return;
      }
    }
  }
}

/**
 * Pure async step sequence runner for Auto-Solve demonstrations.
 * Returns `true` if all steps completed normally, or `false` if cancelled via `signal`.
 * Guarantees remaining steps NEVER execute after `signal` aborts.
 */
export async function runAutoSolveSequence(
  steps: readonly AutoSolveStep[],
  callbacks: AutoSolveCallbacks,
  signal: AbortSignal
): Promise<boolean> {
  if (signal.aborted) {
    callbacks.onCancel?.();
    return false;
  }

  for (let i = 0; i < steps.length; i += 1) {
    if (signal.aborted) {
      callbacks.onCancel?.();
      return false;
    }

    const step = steps[i];
    callbacks.onStepStart?.(i, step, steps.length);

    const stepStart = nowMs();
    try {
      await step.run(signal);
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
    const elapsed = nowMs() - stepStart;
    const remaining = targetDuration - elapsed;
    if (remaining > 0) {
      await sleepAbortable(remaining, signal);
    }

    if (signal.aborted) {
      callbacks.onCancel?.();
      return false;
    }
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
 * React hook orchestrating cancellable Auto-Solve playback.
 * Automatically aborts on unmount or whenever any dependency in `resetDeps` changes.
 */
export function useAutoSolveRunner(resetDeps?: readonly unknown[]): AutoSolveController {
  const [state, setState] = useState<RunnerState>(IDLE_STATE);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef<number>(0);

  const abortInFlight = useCallback(() => {
    runIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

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
            setState((prev) => ({
              ...prev,
              status: 'cancelled',
            }));
          },
        },
        controller.signal
      ).catch(() => {
        if (runIdRef.current !== currentRunId) return;
        abortRef.current = null;
        setState(IDLE_STATE);
      });
    },
    [abortInFlight]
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
      start,
      cancel,
      reset,
      markManualEdit,
    }),
    [state, progressPercent, start, cancel, reset, markManualEdit]
  );
}
