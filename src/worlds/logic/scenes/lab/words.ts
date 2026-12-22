import { EXPERIMENTS } from '../../levels/experiments.ts';
import { findUnconnectedInputPorts } from '../../engine/diagnostics.ts';
import { canReveal, fullLibrary, type CircuitState, type Guess } from '../../levels/circuitRuntime.ts';
import type { ownCpuFrom } from '../../levels/ownCpu.ts';
import { PROGRAM_QUESTION, canRevealProgram, type ProgramState } from '../../levels/programRuntime.ts';

export interface Verdict {
  readonly head: string;
  readonly body: string;
  readonly tone: 'good' | 'off' | 'bad' | 'wait';
}

/** One question, as both the card on the bench and the strip in the dock show it. */
export interface QuestionCard {
  readonly question: string;
  readonly options: readonly string[];
  readonly verdict: Verdict | null;
  /** Something to break by hand afterwards. */
  readonly next: string;
  /** The machine can be run to find out. */
  readonly ready: boolean;
  /** Nothing is left to wire or write: a good moment to ask. */
  readonly done: boolean;
}

interface Asked {
  readonly question: string;
  readonly options: readonly string[];
  readonly why: string;
  readonly next: string;
}

function answer(q: Asked, g: Guess | null, wait: string, amiss: string): Verdict | null {
  if (!g) return null;
  const mine = q.options[g.choice];
  if (g.got === null) return { tone: 'wait', head: `记下了，你猜「${mine}」`, body: wait };
  const got = q.options[g.got] ?? '说不清';
  if (g.got !== g.truth) return { tone: 'bad', head: `你这边的结果是「${got}」`, body: amiss };
  return g.choice === g.got ? { tone: 'good', head: `猜对了，是「${got}」`, body: q.why } : { tone: 'off', head: `你猜「${mine}」，实际是「${got}」`, body: q.why };
}

export function circuitCard(state: CircuitState): QuestionCard | null {
  const q = EXPERIMENTS[state.levelId];
  return q ? { ...q, ready: canReveal(state), done: findUnconnectedInputPorts(state.circuit, fullLibrary(state)).length === 0, verdict: answer(q, state.guess, '先把板子接完整，再来揭晓。', '参考电路不是这样。先提交判题，它会指出哪根线接错。') } : null;
}

export function programCard(state: ProgramState): QuestionCard {
  const ready = canRevealProgram(state);
  return { ...PROGRAM_QUESTION, ready, done: ready, verdict: answer(PROGRAM_QUESTION, state.guess, '先把循环写好，OUT 后面紧跟 JZ，再来揭晓。', '照要求写的程序不是这样。先提交判题，看哪一组 n 对不上。') };
}

const hex = (v: unknown, pin: string) => (typeof v !== 'number' ? '没有值' : pin === 'IR' ? `0x${v.toString(16).toUpperCase().padStart(4, '0')}` : String(v));

/** How the player's own CPU is doing next to the reference machine. */
export function cpuNote(state: ProgramState, mount: ReturnType<typeof ownCpuFrom>): { readonly text: string; readonly tone: 'plain' | 'good' | 'bad' } {
  if ('why' in mount) return { text: mount.why, tone: 'plain' };
  if (!state.own) return { text: '扳过来，把程序装进你在 L13 搭的 CPU', tone: 'plain' };
  const run = state.own.run;
  if (!run) return { text: '你的 CPU 已插好，等着开机', tone: 'plain' };
  const d = run.diff;
  if (d) return { text: `第 ${d.cycle} 拍 ${d.pin} 不同：应为 ${hex(d.want, d.pin)}，你的是 ${hex(d.got, d.pin)}`, tone: 'bad' };
  return state.machine?.stop === 'halt' ? { text: `成功：${run.runtime.cycle} 拍，每一拍都和参考机一样`, tone: 'good' } : { text: `第 ${run.runtime.cycle} 拍，到现在都和参考机一样`, tone: 'plain' };
}
