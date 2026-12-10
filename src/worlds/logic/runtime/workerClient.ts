import { useCallback, useEffect, useRef, useState } from 'react';
import { sessionIdentityKey } from '../levels/referenceCircuits.ts';
import type {
  Circuit,
  ComponentLibrary,
  Inputs,
  Simulation,
  TestResult,
  WorkerHealthState,
  WorkerStatus,
} from '../engine/contracts.ts';
import type { WorkerOperation } from './simulation.worker.ts';

interface WorkerReply<T> {
  id: number;
  result?: T;
  error?: string;
}

const DEFAULT_TASK_TIMEOUT_MS = 20000;

export function createWorkerHealth(
  status: WorkerStatus,
  message: string,
  lastError?: string
): WorkerHealthState {
  return {
    status,
    message,
    ...(lastError ? { lastError } : {}),
    updatedAt: Date.now(),
  };
}

/**
 * Runs a one-shot operation (e.g. 'judge') in an isolated module Worker with explicit timeout,
 * abort handling, and error surfacing. Never silently hangs or fabricates a passing result.
 */
export function backgroundJudgeTask(
  circuit: Circuit,
  library: ComponentLibrary,
  options: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<TestResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TASK_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./simulation.worker.ts', import.meta.url), { type: 'module' });
    } catch (error) {
      reject(
        new Error(
          `仿真判题 Worker 创建失败：${error instanceof Error ? error.message : String(error)}`
        )
      );
      return;
    }

    let settled = false;
    const cleanup = () => {
      if (timer !== null) clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };
    const onAbort = () => {
      finishError(new DOMException('判题任务已取消', 'AbortError'));
    };

    const timer = setTimeout(() => {
      finishError(new Error(`判题 Worker 超时（>${Math.round(timeoutMs / 1000)}s），请重试或检查电路规模。`));
    }, timeoutMs);

    if (options.signal?.aborted) {
      onAbort();
      return;
    }
    options.signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = ({ data }: MessageEvent<WorkerReply<TestResult>>) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (data.error) {
        reject(new Error(data.error));
      } else if (!data.result) {
        reject(new Error('判题 Worker 返回空结果。'));
      } else {
        resolve(data.result);
      }
    };

    worker.onerror = (event) => {
      finishError(new Error(event.message || '判题 Worker 执行异常，请点击重试。'));
    };

    worker.onmessageerror = () => {
      finishError(new Error('判题 Worker 消息序列化异常。'));
    };

    worker.postMessage({ id: 1, operation: 'judge', circuit, library });
  });
}

const EMPTY_SIMULATION: Simulation = { values: {}, portValues: {}, wires: {} };

export interface SimulationController extends Simulation {
  readonly status: WorkerStatus;
  readonly health: WorkerHealthState;
  readonly error: string;
  readonly pending: boolean;
  readonly retryWorker: () => void;
  readonly tick: () => void;
  readonly reset: () => void;
  readonly replay: (scenarioId: string, stepIndex: number) => void;
  readonly programStep: (instruction?: boolean) => void;
  readonly programRun: (breakpoints: number[], maxCycles?: number) => void;
  readonly programCase: (caseId: string) => void;
}

/**
 * Interactive Web Worker simulation controller with explicit lifecycle states:
 * `loading` -> `compiling` -> `idle` | `error`, plus one-click `retryWorker()`.
 */
export function useSimulation(
  circuit: Circuit,
  inputs: Inputs,
  library: ComponentLibrary,
  epoch = 0,
  paused = false
): SimulationController {
  const [state, setState] = useState<{
    sim: Simulation;
    health: WorkerHealthState;
    error: string;
    pending: boolean;
  }>({
    sim: EMPTY_SIMULATION,
    health: createWorkerHealth('loading', '正在启动门级仿真 Worker...'),
    error: '',
    pending: true,
  });

  const [workerEpoch, setWorkerEpoch] = useState(0);
  const workerRef = useRef<Worker | null>(null);
  const requestRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const graphKey = sessionIdentityKey(circuit, library, String(epoch));
  const inputKey = JSON.stringify(inputs);
  const payloadRef = useRef({ circuit, inputs, library, sessionKey: graphKey });
  payloadRef.current = { circuit, inputs, library, sessionKey: graphKey };
  const sentSession = useRef('');

  const clearPendingTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const send = useCallback(
    (
      operation: Exclude<WorkerOperation, 'ping' | 'judge'>,
      extra: Record<string, unknown> = {}
    ) => {
      const worker = workerRef.current;
      if (!worker) {
        setState((prev) => ({
          ...prev,
          error: '仿真 Worker 尚未就绪或已异常终止，请点击“重试 Worker”。',
          pending: false,
          health: createWorkerHealth('error', '仿真 Worker 不可用', '仿真 Worker 尚未就绪或已异常终止'),
        }));
        return;
      }

      const payload = payloadRef.current;
      const changed = sentSession.current !== payload.sessionKey;
      sentSession.current = payload.sessionKey;
      const id = ++requestRef.current;

      clearPendingTimer();
      timeoutRef.current = setTimeout(() => {
        if (requestRef.current !== id) return;
        const msg = '仿真 Worker 响应超时（>12s），可能存在异常或线程卡死，请点击重试。';
        setState((prev) => ({
          ...prev,
          error: msg,
          pending: false,
          health: createWorkerHealth('error', msg, msg),
        }));
      }, 12000);

      setState((prev) => ({
        sim: changed || operation === 'reset' ? EMPTY_SIMULATION : prev.sim,
        error: '',
        pending: true,
        health: createWorkerHealth(
          'compiling',
          changed ? '正在编译门级网表并求解...' : '正在推进门级仿真...'
        ),
      }));

      try {
        worker.postMessage({ id, operation, ...payload, ...extra });
      } catch (err) {
        clearPendingTimer();
        const msg = err instanceof Error ? err.message : '向仿真 Worker 发送消息失败。';
        setState({
          sim: EMPTY_SIMULATION,
          error: msg,
          pending: false,
          health: createWorkerHealth('error', msg, msg),
        });
      }
    },
    [clearPendingTimer]
  );

  useEffect(() => {
    sentSession.current = '';
    setState({
      sim: EMPTY_SIMULATION,
      error: '',
      pending: true,
      health: createWorkerHealth('loading', '正在启动门级仿真 Worker...'),
    });

    let worker: Worker;
    try {
      worker = new Worker(new URL('./simulation.worker.ts', import.meta.url), { type: 'module' });
    } catch (err) {
      const msg = `仿真 Worker 初始化失败：${err instanceof Error ? err.message : String(err)}`;
      workerRef.current = null;
      setState({
        sim: EMPTY_SIMULATION,
        error: msg,
        pending: false,
        health: createWorkerHealth('error', msg, msg),
      });
      return;
    }

    workerRef.current = worker;

    worker.onmessage = ({ data }: MessageEvent<WorkerReply<Simulation>>) => {
      if (data.id !== requestRef.current) return;
      clearPendingTimer();
      if (data.error) {
        setState({
          sim: EMPTY_SIMULATION,
          error: data.error,
          pending: false,
          health: createWorkerHealth('error', data.error, data.error),
        });
      } else {
        setState({
          sim: data.result ?? EMPTY_SIMULATION,
          error: '',
          pending: false,
          health: createWorkerHealth('idle', '门级仿真就绪'),
        });
      }
    };

    worker.onerror = (event) => {
      clearPendingTimer();
      const msg = event.message || '仿真 Worker 启动或运行失败，请点击重试。';
      workerRef.current = null;
      setState({
        sim: EMPTY_SIMULATION,
        error: msg,
        pending: false,
        health: createWorkerHealth('error', msg, msg),
      });
    };

    worker.onmessageerror = () => {
      clearPendingTimer();
      const msg = '仿真 Worker 返回数据损坏，请点击重试。';
      setState({
        sim: EMPTY_SIMULATION,
        error: msg,
        pending: false,
        health: createWorkerHealth('error', msg, msg),
      });
    };

    return () => {
      clearPendingTimer();
      worker.terminate();
      workerRef.current = null;
    };
  }, [workerEpoch, clearPendingTimer]);

  useEffect(() => {
    if (!workerRef.current || paused) return;
    send('simulate');
  }, [graphKey, inputKey, workerEpoch, paused, send]);

  const retryWorker = useCallback(() => {
    clearPendingTimer();
    workerRef.current?.terminate();
    workerRef.current = null;
    setWorkerEpoch((n) => n + 1);
  }, [clearPendingTimer]);

  const tick = useCallback(() => send('tick'), [send]);
  const reset = useCallback(() => send('reset'), [send]);
  const replay = useCallback(
    (scenarioId: string, stepIndex: number) => send('replay', { scenarioId, stepIndex }),
    [send]
  );
  const programStep = useCallback(
    (instruction = true) => send('programStep', { instruction }),
    [send]
  );
  const programRun = useCallback(
    (breakpoints: number[], maxCycles = 90) => send('programRun', { breakpoints, maxCycles }),
    [send]
  );
  const programCase = useCallback(
    (caseId: string) => send('programCase', { caseId }),
    [send]
  );

  return {
    ...state.sim,
    status: state.health.status,
    health: state.health,
    error: state.error,
    pending: state.pending,
    retryWorker,
    tick,
    reset,
    replay,
    programStep,
    programRun,
    programCase,
  };
}
