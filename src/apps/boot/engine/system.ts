import { assemble } from '../../../worlds/cpu/engine/assembler.ts';
import { OPCODES, REG } from '../../../worlds/cpu/engine/isa.ts';
import { createMachine, stepPhase, type MachineState } from '../../../worlds/cpu/engine/machine.ts';

/**
 * One processor, one bus, one memory, a disk controller and a keyboard controller, beat by beat.
 *
 * A beat is one phase of the course machine (fetch, decode, execute: Chap02 p56), so every
 * instruction takes three. The rules, all of them:
 * - The bus carries one word a beat for one owner. Fetching an instruction needs it, and so does the
 *   execute phase of an instruction that touches memory. Decoding and arithmetic do not.
 * - A controller with DMA writes its word straight into memory (Chap02 p63): one word, one beat.
 *   If both want the bus in the same beat the controller goes first and the processor stands still.
 * - Ports are memory locations (Chap02 p65).
 * - A program is changed by an interrupt or because it asks (Chap03 p50, 51). The hardware puts the
 *   program counter and the flags away in three beats; every other register is a real ST and later a
 *   real LD of the machine. A register that is not on the list simply stays in the processor.
 */

export const PC = REG.PC;
export type Saved = typeof PC | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const EVERY_REGISTER: readonly Saved[] = [PC, 0, 1, 2, 3, 4, 5, 6, 7];
/** Who gets the words of a device into memory. */
export type Way = 'dma' | 'irq' | 'poll';

/** `diskGo` takes 1 for DMA, 2 for an interrupt per word, 3 for a processor that keeps asking. */
export const PORT = { diskStatus: 0x7f0, diskData: 0x7f1, diskAddress: 0x7f2, diskCount: 0x7f3, diskGo: 0x7f4, keyStatus: 0x7f8, keyData: 0x7f9, keyBlock: 0x7fa } as const;
/** A small ring of keys between the interrupt routine and the program that shows them. */
export const RING = { base: 0x640, slots: 4, write: 0x64e, read: 0x64f } as const;
/** Keys that go in by DMA land here; the controller reports only once a whole block is in. */
export const KEY_BLOCK = { base: 0x650, size: 8 } as const;
export const DISK_TARGET = 0x680;
/** Beats the hardware needs to put the program counter and the flags away, or to bring them back. */
export const HARDWARE_BEATS = 3;
const STUBS = 0x400;
const PCB = 0x700;
const PCB_PC = 8;
const PCB_FLAGS = 9;

/** The interrupt routines. Each ends where its last label stands. */
const ROUTINES = `.org 0x080
keyIn:
  LD R1, [0x7F9]
  LD R2, [0x64E]
  LD R3, [0x64F]
  SUB R3, R2, R3
  MOVI R4, 4
  CMP R3, R4
  JGE keyDrop
  MOVI R4, 3
  AND R3, R2, R4
  STR R1, [R3 + 0x640]
  MOVI R4, 1
  ADD R2, R2, R4
  ST R2, [0x64E]
  JMP keyEnd
keyDrop:
  NOP
keyEnd:
  NOP
.org 0x0A0
wordIn:
  LD R1, [0x7F1]
  LD R2, [0x7F2]
  STR R1, [R2]
  MOVI R3, 1
  ADD R2, R2, R3
  ST R2, [0x7F2]
wordEnd:
  NOP
.org 0x0C0
diskIn:
  MOVI R1, 1
  ST R1, [0x67F]
diskEnd:
  NOP`;

export interface JobSpec {
  readonly name: string;
  /** Labels: where it starts, and the NOPs at which it hands the processor on. */
  readonly start: string;
  readonly gives?: string;
}
export interface SystemSpec {
  readonly source: string;
  readonly jobs: readonly JobSpec[];
  /** Beats a program may run before the timer interrupts it. */
  readonly slice: number;
  /** Registers that are changed over at the first, second … change; the last list holds from then on. */
  readonly lists: readonly (readonly Saved[])[];
  /** Once started, the platter brings a word every so many beats. The controller keeps what is not fetched. */
  readonly disk?: { readonly words: readonly number[]; readonly every: number };
  /** The keyboard controller has room for one key: the next one writes over it. */
  readonly keys?: { readonly presses: readonly { readonly at: number; readonly code: number }[]; readonly way: Way };
  readonly limit: number;
  /** Keep a picture of the registers after every instruction. */
  readonly film?: boolean;
}

/** What the processor does in one beat. The programs count from 0. */
export const DOING = { save: 200, load: 201, keyIn: 210, wordIn: 211, diskIn: 212, idle: 255 } as const;
export const BUS = { free: 0, cpu: 1, disk: 2, keys: 3 } as const;
/** Owner of a value that an interrupt routine left behind. */
export const ROUTINE = 100;

/** The first time a program worked with a value that was not its own. */
export interface Foreign {
  readonly t: number;
  readonly job: number;
  readonly owner: number;
  readonly reg: Saved;
  readonly pc: number;
  readonly got: number;
  readonly want: number;
}
export interface Frame {
  readonly t: number;
  readonly doing: number;
  /** The program whose turn it is, or is about to be. */
  readonly job: number;
  /** The instruction just executed. */
  readonly pc: number;
  readonly regs: readonly number[];
  /** Per register: the program whose value it is, or -1. */
  readonly owners: readonly number[];
}
export interface Change {
  readonly t: number;
  readonly end: number;
  readonly from: number;
  readonly to: number;
  readonly cause: 'timer' | 'give' | 'exit';
}
export interface Key {
  readonly t: number;
  readonly code: number;
  /** Written over in the port, or no room left in the ring. */
  lost: 'port' | 'ring' | null;
}
export interface SystemRun {
  readonly beats: number;
  readonly doing: Uint8Array;
  readonly bus: Uint8Array;
  /** 1 where the processor wanted the bus and had to stand still. */
  readonly waits: Uint8Array;
  /** Address of the instruction in hand. */
  readonly at: Uint16Array;
  readonly changes: readonly Change[];
  readonly interrupts: readonly { readonly t: number; readonly kind: 'key' | 'word' | 'disk' }[];
  /** Beat at which each word of the disk reached memory. */
  readonly words: readonly number[];
  readonly keys: readonly Key[];
  readonly shown: readonly { readonly t: number; readonly code: number }[];
  readonly foreign: Foreign | null;
  readonly frames: readonly Frame[];
  readonly finished: readonly (number | null)[];
  /** `limit`: still running when time was up. `starved`: a program waits for keys that will never come. */
  readonly end: 'done' | 'fault' | 'limit' | 'starved';
  readonly fault: { readonly pc: number; readonly code: string } | null;
  readonly memory: Uint32Array;
  readonly labels: Readonly<Record<string, number>>;
}

const USES_BUS = new Set<number>([OPCODES.LD, OPCODES.ST, OPCODES.LDR, OPCODES.STR, OPCODES.PUSH, OPCODES.POP, OPCODES.CALL, OPCODES.RET]);
const ROUTINE_OF = { key: ['keyIn', 'keyEnd'], word: ['wordIn', 'wordEnd'], disk: ['diskIn', 'diskEnd'] } as const;
const DOING_OF = { key: DOING.keyIn, word: DOING.wordIn, disk: DOING.diskIn } as const;

const built = new Map<string, ReturnType<typeof assemble>>();
export function build(source: string) {
  let b = built.get(source);
  if (!b) {
    b = assemble(source);
    if (!b.ok) throw new Error(`program does not assemble: ${b.diagnostics.map((d) => d.message).join('; ')}`);
    built.set(source, b);
  }
  return b;
}

/** A piece of the system's own work between two instructions of a program. */
type Task =
  | { readonly kind: 'keep' | 'bring'; readonly job: number; left: number }
  | { readonly kind: 'code'; readonly doing: number; readonly from: number; readonly to: number };

/** Runs everything until it is finished, broken or out of time. No clock and no chance is involved. */
export function runSystem(spec: SystemSpec): SystemRun {
  const { jobs, slice, limit, disk, keys, lists } = spec;
  const listAt = (n: number) => lists[Math.min(n, lists.length - 1)];

  /* the code that puts registers away and brings them back, written out once per program and list */
  const spans = new Map<string, readonly [number, number]>();
  const lines: string[] = [];
  let free = STUBS;
  for (const list of new Set(lists)) jobs.forEach((_, j) => (['ST', 'LD'] as const).forEach((op) => {
    const regs = list.filter((r) => r !== PC), key = `${op}${j}:${list.join()}`;
    if (spans.has(key)) return;
    spans.set(key, [free, free + regs.length]);
    lines.push(`.org ${free}`, ...regs.map((r) => `  ${op} R${r}, [${PCB + j * 16 + r}]`), '  NOP');
    free += regs.length + 1;
  }));
  const program = build(`${ROUTINES}\n${lines.join('\n')}\n${spec.source}`);
  const label = (name: string) => {
    const a = program.labels[name];
    if (a === undefined) throw new Error(`no label ${name}`);
    return a;
  };
  const starts = jobs.map((j) => label(j.start)), gives = jobs.map((j) => (j.gives ? label(j.gives) : -1)), dropAt = label('keyDrop');

  const m: MachineState = createMachine(program);
  const mem = m.memory;
  starts.forEach((pc, j) => (mem[PCB + j * 16 + PCB_PC] = pc));

  const doing = new Uint8Array(limit + 1).fill(DOING.idle), bus = new Uint8Array(limit + 1), waits = new Uint8Array(limit + 1), at = new Uint16Array(limit + 1);
  const changes: Change[] = [], interrupts: SystemRun['interrupts'][number][] = [], words: number[] = [], frames: Frame[] = [], pressed: Key[] = [], shown: { t: number; code: number }[] = [];
  const finished: (number | null)[] = jobs.map(() => null);
  let foreign: Foreign | null = null;

  /* whose value sits in each register, and what each program had there when it stepped aside */
  const owners: number[] = Array(11).fill(-1);
  const left = starts.map((pc) => {
    const r = new Uint16Array(11);
    r[PC] = pc;
    return r;
  });
  const before = new Uint16Array(11);

  let t = 0, ran = 0, held = starts[0], heldFlags = 0, end: SystemRun['end'] = 'limit';
  /** -1: every program is finished and the processor has nothing to do. */
  let job = 0;
  let gave = false;
  const queue: Task[] = [];
  let open: Omit<Change, 'end'> | null = null;

  /* controllers */
  let started = -1, mode = 0, taken = 0, writeTo = 0, diskReady = false;
  let press = 0, waiting: Key | null = null, keyReady = false, block = 0;
  const arrived = () => (disk && started >= 0 ? Math.min(disk.words.length, Math.floor((t - started) / disk.every)) : 0);
  const diskBusy = () => Boolean(disk && started >= 0 && (words.length < disk.words.length || diskReady) && mode !== 3);

  const jump = (pc: number) => {
    m.pc = m.regs[PC] = pc;
    m.phase = 'FETCH';
  };
  const film = (what: number, pc: number) => {
    if (spec.film) frames.push({ t, doing: what, job: open?.to ?? job, pc, regs: Array.from(m.regs), owners: [...owners] });
  };
  const nextJob = () => {
    for (let k = 1; k <= jobs.length; k += 1) if (finished[(job + k) % jobs.length] === null) return (job + k) % jobs.length;
    return -1;
  };
  const code = (op: 'ST' | 'LD', j: number, list: readonly Saved[]) => {
    const [from, to] = spans.get(`${op}${j}:${list.join()}`)!;
    if (to > from) queue.push({ kind: 'code', doing: op === 'ST' ? DOING.save : DOING.load, from, to });
  };
  /** The program in hand steps aside. Everything else has to be put away by somebody. */
  const aside = () => {
    held = m.pc;
    heldFlags = (m.flags.Z ? 1 : 0) | (m.flags.C ? 2 : 0) | (m.flags.N ? 4 : 0) | (m.flags.V ? 8 : 0);
    left[job].set(m.regs);
  };
  const keep = (list: readonly Saved[]) => {
    if (list.includes(PC)) queue.push({ kind: 'keep', job, left: HARDWARE_BEATS });
    code('ST', job, list);
  };
  const bring = (j: number, list: readonly Saved[]) => {
    code('LD', j, list);
    if (list.includes(PC)) queue.push({ kind: 'bring', job: j, left: HARDWARE_BEATS });
  };
  const change = (to: number, cause: Change['cause']) => {
    const list = listAt(changes.length);
    aside();
    open = { t: t + 1, from: job, to, cause };
    if (cause !== 'exit') keep(list);
    bring(to, list);
    if (!queue.length) settle();
  };
  const interrupt = (kind: 'key' | 'word' | 'disk') => {
    const list = listAt(changes.length), [a, b] = ROUTINE_OF[kind];
    interrupts.push({ t: t + 1, kind });
    if (job >= 0) {
      aside();
      keep(list);
    }
    queue.push({ kind: 'code', doing: DOING_OF[kind], from: label(a), to: label(b) });
    if (job >= 0) bring(job, list);
  };
  /** The system's work is done and a program goes on, wherever the program counter now points. */
  const settle = () => {
    if (open) {
      changes.push({ ...(open as Omit<Change, 'end'>), end: t });
      job = open.to;
      open = null;
      ran = 0;
    }
    if (job < 0) return;
    jump(held);
    m.flags = { Z: (heldFlags & 1) !== 0, C: (heldFlags & 2) !== 0, N: (heldFlags & 4) !== 0, V: (heldFlags & 8) !== 0 };
    film(job, held);
  };
  /** Between two instructions of a program: who gets the processor now? False when all is over. */
  const decide = (): boolean => {
    if (m.halted) {
      m.halted = false;
      finished[job] ??= t;
      const to = nextJob();
      if (to >= 0) {
        change(to, 'exit');
        return true;
      }
      job = -1;
    }
    if (keyReady) {
      keyReady = false;
      interrupt('key');
    } else if (diskReady) {
      diskReady = false;
      interrupt('disk');
    } else if (mode === 2 && arrived() > taken) interrupt('word');
    else if (job < 0) {
      if (diskBusy()) return true;
      end = 'done';
      return false;
    } else if (gave || ran >= slice) {
      const to = nextJob(), asked = gave;
      gave = false;
      if (to !== job) change(to, asked ? 'give' : 'timer');
      else {
        ran = 0;
        // alone, and nothing left that could still wake it
        if (asked && keys && press === keys.presses.length && !waiting && !diskBusy() && (keys.way === 'irq' ? mem[RING.read] === mem[RING.write] : keys.way === 'poll' || !mem[PORT.keyBlock])) {
          end = 'starved';
          return false;
        }
      }
    }
    return true;
  };
  /** Does the instruction about to be executed work with somebody else's value? */
  const inspect = () => {
    if (foreign || !owners.some((o, r) => o !== job && o !== -1 && r !== PC)) return;
    const d = m.decodedIr!;
    const reads: number[] = [];
    if (d.opcode === OPCODES.STR || (d.opcode >= OPCODES.ADD && d.opcode <= OPCODES.XOR) || d.opcode === OPCODES.CMP) reads.push(d.rs1, d.rs2);
    else if ([OPCODES.MOV, OPCODES.ST, OPCODES.LDR, OPCODES.NOT, OPCODES.SHIFT, OPCODES.PUSH].includes(d.opcode as never)) reads.push(d.rs1);
    for (const r of reads) if (r < 8 && owners[r] !== job && owners[r] !== -1 && m.regs[r] !== left[job][r]) {
      foreign = { t, job, owner: owners[r], reg: r as Saved, pc: m.fetchedPc!, got: m.regs[r], want: left[job][r] };
      return;
    }
  };

  film(0, starts[0]);
  jump(starts[0]);
  owners[PC] = 0;
  while (t < limit) {
    if (!queue.length && m.phase === 'FETCH' && !decide()) break;
    const q = queue[0] as Task | undefined;
    if (q?.kind === 'code' && m.phase === 'FETCH' && (m.pc < q.from || m.pc >= q.to)) jump(q.from);

    t += 1;
    /* the controllers look at their devices */
    if (keys && press < keys.presses.length && keys.presses[press].at <= t) {
      const key: Key = { t, code: keys.presses[press].code, lost: null };
      press += 1;
      if (waiting) waiting.lost = 'port';
      pressed.push((waiting = key));
      mem[PORT.keyData] = key.code;
      mem[PORT.keyStatus] = 1;
      keyReady = keys.way === 'irq';
    }
    if (disk) {
      mem[PORT.diskStatus] = arrived() > taken ? 1 : 0;
      mem[PORT.diskData] = disk.words[Math.min(taken, disk.words.length - 1)];
    }

    /* one owner for the bus */
    let owner: number = BUS.free;
    if (disk && mode === 1 && arrived() > taken) {
      mem[writeTo + taken] = disk.words[taken];
      taken += 1;
      words.push(t);
      owner = BUS.disk;
      diskReady = taken === disk.words.length;
    } else if (keys?.way === 'dma' && waiting) {
      mem[KEY_BLOCK.base + block] = waiting.code;
      mem[PORT.keyStatus] = 0;
      waiting = null;
      block = (block + 1) % KEY_BLOCK.size;
      if (block === 0) mem[PORT.keyBlock] = 1;
      owner = BUS.keys;
    }
    bus[t] = owner;
    if (job < 0 && !q) continue;

    const mine = q && q.kind !== 'code' ? q.left < HARDWARE_BEATS : m.phase === 'FETCH' || (m.phase === 'EXECUTE' && USES_BUS.has(m.decodedIr!.opcode));
    doing[t] = !q ? job : q.kind === 'code' ? q.doing : q.kind === 'keep' ? DOING.save : DOING.load;
    at[t] = q && q.kind !== 'code' ? held : m.phase === 'FETCH' ? m.pc : m.fetchedPc!;
    if (!q) ran += 1;
    if (mine && owner !== BUS.free) {
      waits[t] = 1;
      continue;
    }
    if (mine) bus[t] = BUS.cpu;

    if (q && q.kind !== 'code') {
      q.left -= 1;
      if (q.left) continue;
      const base = PCB + q.job * 16;
      if (q.kind === 'keep') {
        mem[base + PCB_PC] = held;
        mem[base + PCB_FLAGS] = heldFlags;
      } else {
        held = mem[base + PCB_PC];
        heldFlags = mem[base + PCB_FLAGS];
        owners[PC] = q.job;
      }
      queue.shift();
      film(q.kind === 'keep' ? DOING.save : DOING.load, held);
      if (!queue.length) settle();
      continue;
    }

    const phase = m.phase, printed = m.outChar.length;
    if (phase === 'EXECUTE') {
      before.set(m.regs);
      if (!q) inspect();
    } else if (phase === 'FETCH' && !q && !foreign && owners[PC] !== job && m.pc !== left[job][PC]) {
      foreign = { t, job, owner: owners[PC], reg: PC, pc: m.pc, got: m.pc, want: left[job][PC] };
    }
    stepPhase(m);
    if (m.fault) {
      end = 'fault';
      break;
    }
    if (phase !== 'EXECUTE') continue;

    /* one instruction is complete */
    const pc = m.fetchedPc!, { lastAccessKind: kind, lastAccessAddr: addr, lastWrittenReg: wrote } = m.trace;
    if (m.outChar.length > printed) shown.push({ t, code: m.lastOutChar });
    if (kind === 'read' && addr === PORT.keyData) {
      waiting = null;
      mem[PORT.keyStatus] = 0;
    }
    if (disk && kind === 'read' && addr === PORT.diskData) taken += 1;
    if (disk && kind === 'write') {
      if (addr === PORT.diskGo) [started, mode, writeTo] = [t, mem[PORT.diskGo], mem[PORT.diskAddress]];
      else if (addr! >= DISK_TARGET && addr! < DISK_TARGET + disk.words.length) words.push(t);
    }
    const loads = q?.kind === 'code' && q.doing === DOING.load;
    if (wrote !== null && wrote !== PC) owners[wrote] = !q ? job : loads ? ((open as Omit<Change, 'end'> | null)?.to ?? job) : ROUTINE;
    if (!q) {
      gave = pc === gives[job];
      film(job, pc);
    } else if (q.kind === 'code') {
      if (pc === dropAt) pressed[pressed.length - 1].lost = 'ring';
      film(q.doing, pc);
      if (m.pc !== q.to) continue;
      queue.shift();
      if (q.doing >= DOING.keyIn && job >= 0 && !listAt(changes.length).includes(PC)) {
        // nobody kept the old program counter: the processor goes on behind the routine
        held = q.to;
        owners[PC] = ROUTINE;
      }
      if (!queue.length) settle();
    }
  }
  const cut = t + 1;
  return {
    beats: t, doing: doing.slice(0, cut), bus: bus.slice(0, cut), waits: waits.slice(0, cut), at: at.slice(0, cut),
    changes, interrupts, words, keys: pressed, shown, foreign, frames, finished, end,
    fault: m.fault ? { pc: m.fault.pc, code: m.fault.code } : null,
    memory: mem, labels: program.labels,
  };
}
