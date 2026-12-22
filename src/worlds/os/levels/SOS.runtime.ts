import type { GradeResult } from '../../../platform/contracts.ts';
import { simulate, type Policy, type PolicyKind, type ProcSpec, type SimResult } from '../engine/scheduler.ts';
import { isIntIn, isRecord } from './common.ts';

/**
 * S-OS 调度沙盒: edit up to five processes (arrival, CPU burst, optional I/O and a second CPU
 * burst), pick a policy, a quantum and a switch cost, and watch the Gantt chart and statistics.
 */

export interface SandboxProc {
  readonly arrival: number;
  readonly cpu1: number;
  readonly io: number;
  readonly cpu2: number;
}
export type ProcField = keyof SandboxProc;
export const PROC_FIELDS: readonly ProcField[] = ['arrival', 'cpu1', 'io', 'cpu2'];
export const FIELD_NAMES: Readonly<Record<ProcField, string>> = { arrival: '到达', cpu1: '运行', io: '读盘', cpu2: '再运行' };
export const FIELD_RANGE: Readonly<Record<ProcField, readonly [number, number]>> = { arrival: [0, 30], cpu1: [1, 20], io: [0, 20], cpu2: [0, 20] };
export const POLICIES: readonly PolicyKind[] = ['fcfs', 'rr', 'sjf', 'srtf'];
export const MAX_PROCS = 5;

export interface SOSState {
  readonly procs: readonly SandboxProc[];
  readonly policy: PolicyKind;
  readonly quantum: number;
  readonly switchCost: number;
  readonly runTick: number;
}

export type SOSAction =
  | { readonly type: 'setField'; readonly index: number; readonly field: ProcField; readonly value: number }
  | { readonly type: 'addProc' }
  | { readonly type: 'removeProc'; readonly index: number }
  | { readonly type: 'setPolicy'; readonly policy: PolicyKind }
  | { readonly type: 'setQuantum'; readonly value: number }
  | { readonly type: 'setSwitch'; readonly value: number }
  | { readonly type: 'replay' };

export const DEFAULT_PROCS: readonly SandboxProc[] = [
  { arrival: 0, cpu1: 8, io: 0, cpu2: 0 },
  { arrival: 1, cpu1: 2, io: 4, cpu2: 2 },
  { arrival: 2, cpu1: 4, io: 0, cpu2: 0 },
  { arrival: 3, cpu1: 1, io: 2, cpu2: 1 },
];

const procOk = (v: unknown): v is SandboxProc => isRecord(v) && PROC_FIELDS.every((f) => isIntIn(v[f], FIELD_RANGE[f][0], FIELD_RANGE[f][1]));

export function createSOSState(draft?: unknown): SOSState {
  const base: SOSState = { procs: DEFAULT_PROCS, policy: 'rr', quantum: 2, switchCost: 0, runTick: 0 };
  if (!isRecord(draft)) return base;
  const procs = Array.isArray(draft.procs) && draft.procs.length >= 1 && draft.procs.length <= MAX_PROCS && draft.procs.every(procOk) ? (draft.procs as SandboxProc[]) : null;
  if (!procs || !POLICIES.includes(draft.policy as PolicyKind) || !isIntIn(draft.quantum, 1, 10) || !isIntIn(draft.switchCost, 0, 3)) return base;
  return { procs: procs.map((p) => ({ arrival: p.arrival, cpu1: p.cpu1, io: p.io, cpu2: p.cpu2 })), policy: draft.policy as PolicyKind, quantum: draft.quantum, switchCost: draft.switchCost, runTick: 0 };
}

export function serializeSOS(s: SOSState): unknown {
  return { procs: s.procs, policy: s.policy, quantum: s.quantum, switchCost: s.switchCost };
}

export function reduceSOS(s: SOSState, a: SOSAction): SOSState {
  switch (a.type) {
    case 'setField': {
      if (!isIntIn(a.index, 0, s.procs.length - 1) || !PROC_FIELDS.includes(a.field)) return s;
      const [lo, hi] = FIELD_RANGE[a.field];
      const value = Math.max(lo, Math.min(hi, Math.round(Number.isFinite(a.value) ? a.value : lo)));
      return {
        ...s,
        procs: s.procs.map((p, i) => {
          if (i !== a.index) return p;
          const next = { ...p, [a.field]: value };
          // a process that reads the disk has something to do with what it read
          return next.io > 0 && next.cpu2 === 0 ? { ...next, cpu2: 1 } : next;
        }),
      };
    }
    case 'addProc':
      return s.procs.length < MAX_PROCS ? { ...s, procs: [...s.procs, { arrival: s.procs.length, cpu1: 3, io: 0, cpu2: 0 }] } : s;
    case 'removeProc':
      return s.procs.length > 1 && isIntIn(a.index, 0, s.procs.length - 1) ? { ...s, procs: s.procs.filter((_, i) => i !== a.index) } : s;
    case 'setPolicy':
      return POLICIES.includes(a.policy) ? { ...s, policy: a.policy } : s;
    case 'setQuantum':
      return isIntIn(a.value, 1, 10) ? { ...s, quantum: a.value } : s;
    case 'setSwitch':
      return isIntIn(a.value, 0, 3) ? { ...s, switchCost: a.value } : s;
    case 'replay':
      return { ...s, runTick: s.runTick + 1 };
    default:
      return s;
  }
}

/** A process with no I/O (or no second burst) is a single CPU burst. */
export function specsOf(s: SOSState): ProcSpec[] {
  return s.procs.map((p, i) => ({ id: `P${i + 1}`, arrival: p.arrival, bursts: p.io > 0 && p.cpu2 > 0 ? [p.cpu1, p.io, p.cpu2] : [p.cpu1] }));
}

export function policyOf(s: SOSState): Policy {
  return s.policy === 'rr' ? { kind: 'rr', quantum: s.quantum } : { kind: s.policy };
}

export function simOf(s: SOSState): SimResult {
  return simulate(specsOf(s), policyOf(s), { switchCost: s.switchCost });
}

export function gradeSOS(): GradeResult {
  return { passed: true, summary: '沙盒没有标准答案，随便试', checks: [] };
}
