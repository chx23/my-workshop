import type { RelicData } from '../../../platform/relics.ts';
import type { Inputs, RuntimeState, Signal } from '../engine/contracts.ts';
import { nandCount } from '../engine/nandCount.ts';
import { CASES, wholeRun, type ProgramState } from './programRuntime.ts';
import { fullLibrary, liveSnapshot, probeOf, type CircuitState } from './circuitRuntime.ts';

/* What each chapter hands on, read off the player's own boards. */

export interface Sealed {
  readonly name: string;
  readonly nands: number;
}

/** OUTPUT pin and name of every gate built in the first three lessons. */
export const GATE_NAMES = [
  [['Y', '非门']],
  [['AND', '与门'], ['OR', '或门'], ['XOR', '异或门']],
  [['Y1', '选择器'], ['Y4', '4 位选择器']],
] as const;

/** The gates that came off one board, each with the NAND gates really used for it. */
function sealedGates(act: number, s: CircuitState): Sealed[] {
  const library = fullLibrary(s);
  // a chip the player closed on the first board keeps the name they gave it
  const own = act === 0 ? s.circuit.nodes.map((n) => s.custom[n.componentKey ?? '']).find(Boolean) : undefined;
  return GATE_NAMES[act].map(([port, name]) => ({ name: own ? own.name.slice(0, 12) : name, nands: Math.min(99, Math.max(1, nandCount(s.circuit, library, port))) }));
}

const pick = (a: number, b: number, s: number) => (s ? b : a);
/** What each of those pins should say, and the inputs worth trying. */
const DUTIES: readonly { readonly rows: readonly Inputs[]; readonly want: Readonly<Record<string, (i: Inputs) => number>> }[] = [
  { rows: [{ A: 0 }, { A: 1 }], want: { Y: (i) => 1 - i.A } },
  { rows: [0, 1, 2, 3].map((n) => ({ A: n >> 1, B: n & 1 })), want: { AND: (i) => i.A & i.B, OR: (i) => i.A | i.B, XOR: (i) => i.A ^ i.B } },
  {
    rows: Array.from({ length: 8 }, (_, n) => ({ A1: n >> 2, B1: (n >> 1) & 1, S: n & 1, A4: n >> 2 ? 9 : 6, B4: (n >> 1) & 1 ? 12 : 3 })),
    want: { Y1: (i) => pick(i.A1, i.B1, i.S), Y4: (i) => pick(i.A4, i.B4, i.S) },
  },
];

/** The gates of one board that do their job; a board skipped or taken apart since leaves its places empty. */
export function workingGates(act: number, s: CircuitState): (Sealed | null)[] {
  const { probe } = probeOf(s.circuit, fullLibrary(s));
  const { rows, want } = DUTIES[act];
  const out = rows.map((r) => probe?.evaluate(r).outputs);
  return sealedGates(act, s).map((g, k) => {
    const port = GATE_NAMES[act][k][0];
    return rows.every((r, n) => out[n]?.[port] === want[port](r)) ? g : null;
  });
}

export function gatesRelic(acts: readonly CircuitState[]): RelicData['gates'] {
  const gates = acts.flatMap((s, i) => workingGates(i, s)).filter((g) => g !== null);
  return { gates: gates.length ? gates : sealedGates(acts.length - 1, acts[acts.length - 1]) };
}

export function adderRelic(s: CircuitState): RelicData['adder'] {
  const [a, b] = [s.inputs.A ?? 0, s.inputs.B ?? 0];
  const out = liveSnapshot(s)?.outputs.Diff;
  return { a, b, subtract: true, out: typeof out === 'number' ? out : (a - b) & 15 };
}

/** The four words, read the only way the board allows: by addressing each in turn, without a tick. */
export function readCells(s: CircuitState, clock: RuntimeState | null = s.clock): Signal[] {
  const { probe } = probeOf(s.circuit, fullLibrary(s));
  return [0, 1, 2, 3].map((Addr) => probe?.evaluate({ ...s.inputs, Addr, W: 0, R: 0 }, clock).outputs.Q ?? 'X');
}

export const memoryRelic = (s: CircuitState): RelicData['memory'] => ({ bits: 4, cells: readCells(s).map((v) => (typeof v === 'number' ? v : 0)) });

/** The player's program and what it really puts out, run from power-on on the gate-level machine. */
export function processorRelic(s: ProgramState): RelicData['processor'] & { readonly n: number } {
  const words = s.assembled.ok && s.assembled.words.length ? s.assembled.words : [0x9000];
  return { program: words, outputs: wholeRun(words, s.caseIndex).outputs.slice(0, 64), n: Number(CASES[s.caseIndex].memory[240]) };
}
