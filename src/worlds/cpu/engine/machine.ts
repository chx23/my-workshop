/**
 * CS-RISC-16 Cycle-Accurate 3-Phase Von Neumann CPU Simulator (FETCH -> DECODE -> EXECUTE).
 * Strictly conforms to docs/specs/cs-risc-isa.md:
 * - 4096-word unified memory (0x000-0x5FF Code, 0x600-0x9FF Data, 0xA00-0xDFF Stack, 0xE00-0xFFF MMIO)
 * - Exact Z, C, N, V flags and signed JL (N !== V) / JGE (N === V)
 * - Exact hardware stack bounds (STACK_OVERFLOW / STACK_UNDERFLOW) and all 6 structured faults
 * - Live micro-phase bus trace & hardware FP/SP CallFrameSnapshot reconstruction
 */

import type { AssembleResult, AssembledInstruction, DataWrite } from './assembler.ts';
import {
  decodeInstruction,
  formatHex12,
  formatHex16,
  formatInstruction,
  isAddressRegister,
  JCC_MODES,
  MEM_MAP,
  OPCODES,
  REG,
  REG_NAMES,
  SHIFT_MODES,
  toI16,
  toU12,
  toU16,
  type DecodedInstruction,
  type RegId,
} from './isa.ts';

export type MachinePhase = 'FETCH' | 'DECODE' | 'EXECUTE';

export type MachineFaultCode =
  | 'DIV_BY_ZERO'
  | 'STACK_OVERFLOW'
  | 'STACK_UNDERFLOW'
  | 'INVALID_OPCODE'
  | 'INVALID_PC'
  | 'STEP_LIMIT_EXCEEDED';

export interface MachineFault {
  readonly code: MachineFaultCode;
  readonly message: string;
  readonly pc: number;
  readonly ir: number;
}

export interface FlagsState {
  Z: boolean;
  C: boolean;
  N: boolean;
  V: boolean;
}

export type BusName = 'address' | 'data' | 'control' | 'alu' | 'stack' | 'mmio';

export interface MachineTrace {
  readonly phase: MachinePhase | 'IDLE';
  readonly activeBuses: readonly BusName[];
  readonly lastAccessAddr: number | null;
  readonly lastAccessKind: 'read' | 'write' | null;
  readonly lastWrittenReg: RegId | null;
  readonly lastReadRegs: readonly RegId[];
  readonly aluOperation: string | null;
  readonly summary: string;
}

export interface StackSlotView {
  readonly addr: number;
  readonly offsetFromFp: number;
  readonly value: number;
}

export interface CallFrameSnapshot {
  readonly index: number;
  readonly functionName: string;
  readonly entryPc: number | null;
  readonly fp: number;
  readonly sp: number;
  readonly savedFp: number | null;
  readonly returnAddr: number | null;
  readonly hasFramePointer: boolean;
  readonly args: readonly StackSlotView[];
  readonly locals: readonly StackSlotView[];
}

export interface CallTraceEntry {
  readonly entryPc: number;
  readonly returnAddr: number;
  readonly spAfterCall: number;
  readonly fpAtCall: number;
  readonly callerSpBoundary: number;
  frameFp: number | null;
  spAfterLocals: number | null;
  readonly functionName: string;
}

export interface MachineStats {
  callCount: number;
  retCount: number;
  maxCallDepth: number;
  memReads: number;
  memWrites: number;
  mmioWrites: number;
}

export type MachineProgramInput =
  | Pick<AssembleResult, 'instructions' | 'dataWrites' | 'labels'>
  | {
      readonly instructions: readonly AssembledInstruction[];
      readonly dataWrites?: readonly DataWrite[];
      readonly labels?: Readonly<Record<string, number>>;
    }
  | ArrayLike<number>;

export interface CreateMachineOptions {
  readonly inputs?: readonly number[];
  readonly initialMemory?: Readonly<Record<number, number>>;
  readonly initialRegs?: Readonly<Partial<Record<RegId, number>>>;
  readonly labels?: Readonly<Record<string, number>>;
}

export interface RunMachineOptions {
  readonly breakpoints?: ReadonlySet<number>;
}

export interface MachineState {
  /** Unified 4096-word memory (32-bit instruction words in Code; 16-bit data/stack/MMIO words elsewhere). */
  memory: Uint32Array;
  /** 11 architectural registers: R0..R7 (16-bit), SP/FP/PC (12-bit). */
  regs: Uint16Array;
  /** Mirror of regs[REG.PC] for ergonomic access. */
  pc: number;
  /** Mirror of regs[REG.SP] for ergonomic access. */
  sp: number;
  /** Mirror of regs[REG.FP] for ergonomic access. */
  fp: number;
  /** Address of the instruction currently loaded in IR. */
  fetchedPc: number | null;
  /** 32-bit Instruction Register. */
  ir: number;
  /** Decoded view of IR (populated during DECODE). */
  decodedIr: DecodedInstruction | null;
  /** Z, C, N, V architectural flags. */
  flags: FlagsState;
  /** Next micro-phase to execute on stepPhase(). */
  phase: MachinePhase;
  /** Most recently completed micro-phase (null right after reset). */
  lastPhase: MachinePhase | null;
  /** Total micro-phase cycles elapsed (3 per normal instruction). */
  cycle: number;
  /** Total instructions completed. */
  instructionCount: number;
  /** True after HLT or any runtime fault. */
  halted: boolean;
  /** True when runMachine stopped because PC hit a breakpoint. */
  pausedAtBreakpoint: boolean;
  /** Non-null if halted due to a runtime fault. */
  fault: MachineFault | null;
  /** MMIO OutNum (0xE00) stream (16-bit unsigned words). */
  outNum: number[];
  /** Last value written to OutNum (returned on reads of 0xE00). */
  lastOutNum: number;
  /** MMIO OutChar (0xE01) accumulated ASCII text. */
  outChar: string;
  /** Last value written to OutChar (returned on reads of 0xE01). */
  lastOutChar: number;
  /** MMIO In (0xE02) FIFO input buffer. */
  inputQueue: number[];
  /** Read cursor into inputQueue. */
  inputCursor: number;
  /** 16x16 MMIO framebuffer mirror (256 pixels, each 0..15). */
  framebuffer: Uint8Array;
  /** Latest committed store per pixel. Initial memory is not an executed write. */
  pixelStores: ({ pc: number; cycle: number; before: number; after: number } | undefined)[];
  /** Latest micro-phase datapath trace for UI visualization. */
  trace: MachineTrace;
  /** Symbol table for call-frame naming and disassembly. */
  labels: Readonly<Record<string, number>>;
  /** Live CALL/RET trace supporting both ABI frames and leaf subroutines. */
  callStackTrace: CallTraceEntry[];
  /** Reconstructed live call frames (updated after every EXECUTE). */
  callFrames: CallFrameSnapshot[];
  /** Execution telemetry counters. */
  stats: MachineStats;
}

function isArrayLikeWords(input: MachineProgramInput): input is ArrayLike<number> {
  return (
    Array.isArray(input) ||
    input instanceof Uint32Array ||
    (typeof (input as ArrayLike<number>).length === 'number' && !('instructions' in input))
  );
}

function writeReg(state: MachineState, reg: RegId, value: number): void {
  const masked = isAddressRegister(reg) ? toU12(value) : toU16(value);
  state.regs[reg] = masked;
  if (reg === REG.PC) state.pc = masked;
  else if (reg === REG.SP) state.sp = masked;
  else if (reg === REG.FP) state.fp = masked;
}

function setFault(state: MachineState, code: MachineFaultCode, message: string): void {
  state.fault = {
    code,
    message,
    pc: state.fetchedPc ?? state.pc,
    ir: state.ir >>> 0,
  };
  state.halted = true;
  state.trace = {
    phase: state.phase,
    activeBuses: ['control'],
    lastAccessAddr: null,
    lastAccessKind: null,
    lastWrittenReg: null,
    lastReadRegs: [],
    aluOperation: null,
    summary: `FAULT [${code}]: ${message}`,
  };
}

/**
 * Pure (side-effect-free) memory read for UI inspection.
 */
export function readMemoryWord(state: MachineState, addr: number): number {
  const a = toU12(addr);
  if (a === MEM_MAP.MMIO_OUT_NUM) return state.lastOutNum & 0xffff;
  if (a === MEM_MAP.MMIO_OUT_CHAR) return state.lastOutChar & 0xffff;
  if (a === MEM_MAP.MMIO_IN) {
    return state.inputCursor < state.inputQueue.length
      ? state.inputQueue[state.inputCursor] & 0xffff
      : 0;
  }
  if (a >= MEM_MAP.MMIO_RESERVED_START && a <= MEM_MAP.MMIO_RESERVED_END) {
    return 0;
  }
  if (a >= MEM_MAP.FB_START && a <= MEM_MAP.FB_END) {
    return state.framebuffer[a - MEM_MAP.FB_START] & 0xf;
  }
  return state.memory[a] & 0xffff;
}

function cpuReadMem(state: MachineState, addr: number): number {
  const a = toU12(addr);
  state.stats.memReads += 1;

  if (a === MEM_MAP.MMIO_OUT_NUM) {
    return state.lastOutNum & 0xffff;
  }
  if (a === MEM_MAP.MMIO_OUT_CHAR) {
    return state.lastOutChar & 0xffff;
  }
  if (a === MEM_MAP.MMIO_IN) {
    if (state.inputCursor < state.inputQueue.length) {
      const val = state.inputQueue[state.inputCursor] & 0xffff;
      state.inputCursor += 1;
      return val;
    }
    return 0;
  }
  if (a >= MEM_MAP.MMIO_RESERVED_START && a <= MEM_MAP.MMIO_RESERVED_END) {
    return 0;
  }
  if (a >= MEM_MAP.FB_START && a <= MEM_MAP.FB_END) {
    return state.framebuffer[a - MEM_MAP.FB_START] & 0xf;
  }
  return state.memory[a] & 0xffff;
}

function cpuWriteMem(state: MachineState, addr: number, value: number): void {
  const a = toU12(addr);
  const v = toU16(value);
  state.stats.memWrites += 1;

  if (a === MEM_MAP.MMIO_OUT_NUM) {
    state.outNum.push(v);
    state.lastOutNum = v;
    state.memory[a] = v;
    state.stats.mmioWrites += 1;
    return;
  }
  if (a === MEM_MAP.MMIO_OUT_CHAR) {
    state.outChar += String.fromCharCode(v & 0xff);
    state.lastOutChar = v;
    state.memory[a] = v;
    state.stats.mmioWrites += 1;
    return;
  }
  if (a === MEM_MAP.MMIO_IN) {
    // Writes to MMIO In are ignored per spec.
    return;
  }
  if (a >= MEM_MAP.MMIO_RESERVED_START && a <= MEM_MAP.MMIO_RESERVED_END) {
    // Writes to reserved MMIO are ignored per spec.
    return;
  }
  if (a >= MEM_MAP.FB_START && a <= MEM_MAP.FB_END) {
    const color = v & 0xf;
    state.memory[a] = color;
    const i = a - MEM_MAP.FB_START;
    state.pixelStores[i] = { pc: state.fetchedPc!, cycle: state.cycle, before: state.framebuffer[i], after: color };
    state.framebuffer[i] = color;
    state.stats.mmioWrites += 1;
    return;
  }
  state.memory[a] = v;
}

function resolveFunctionNameForAddr(
  addr: number | null,
  labels: Readonly<Record<string, number>>
): string {
  if (addr === null) return '<entry>';
  let bestName = formatHex12(addr);
  let bestAddr = -1;
  for (const [name, lblAddr] of Object.entries(labels)) {
    if (lblAddr >= MEM_MAP.CODE_START && lblAddr <= MEM_MAP.CODE_END && lblAddr <= addr && lblAddr > bestAddr) {
      bestAddr = lblAddr;
      bestName = name;
    }
  }
  return bestName;
}

/**
 * Reconstructs live call stack frames by walking the hardware FP/SP chain in memory
 * (falling back to CALL/RET trace for leaf subroutines that omit frame pointers).
 */
export function inspectCallFrames(state: MachineState): CallFrameSnapshot[] {
  const frames: CallFrameSnapshot[] = [];
  const visited = new Set<number>();

  let curFp = state.fp;
  let prevChildFp: number | null = null;
  let activePcForName: number | null = state.fetchedPc ?? state.pc;

  while (
    curFp >= MEM_MAP.STACK_START &&
    curFp < MEM_MAP.STACK_INIT_SP &&
    !visited.has(curFp) &&
    frames.length < 64
  ) {
    visited.add(curFp);

    const savedFp = state.memory[curFp] & 0xfff;
    const returnAddr =
      curFp + 1 < MEM_MAP.STACK_INIT_SP ? (state.memory[curFp + 1] & 0xfff) : null;

    const frameIndex = frames.length;
    const frameSp =
      frameIndex === 0
        ? state.sp
        : prevChildFp !== null
          ? Math.min(curFp, prevChildFp + 2)
          : curFp;

    // Match exact CallTraceEntry by frameFp first (handles recursion cleanly), then by returnAddr
    const matchingCall =
      [...state.callStackTrace].reverse().find((c) => c.frameFp === curFp) ??
      (returnAddr !== null
        ? [...state.callStackTrace].reverse().find((c) => c.returnAddr === returnAddr)
        : undefined);

    // Collect local slots below FP: [FP - 1], [FP - 2], ... bounded by prologue spAfterLocals
    const locals: StackSlotView[] = [];
    const localFloor =
      matchingCall?.spAfterLocals !== null && matchingCall?.spAfterLocals !== undefined
        ? Math.max(matchingCall.spAfterLocals, MEM_MAP.STACK_START)
        : frameIndex === 0
          ? Math.max(frameSp, MEM_MAP.STACK_START)
          : curFp;
    for (let addr = curFp - 1; addr >= localFloor && locals.length < 16; addr -= 1) {
      locals.push({
        addr,
        offsetFromFp: addr - curFp,
        value: state.memory[addr] & 0xffff,
      });
    }

    // Collect parameter slots above RA: [FP + 2], [FP + 3], ... bounded by caller's local frame floor
    const args: StackSlotView[] = [];
    const savedFpBound =
      savedFp > curFp && savedFp <= MEM_MAP.STACK_INIT_SP ? savedFp : MEM_MAP.STACK_INIT_SP;
    const upperBound = matchingCall
      ? Math.min(savedFpBound, matchingCall.callerSpBoundary)
      : savedFpBound;
    for (let addr = curFp + 2; addr < upperBound && args.length < 8; addr += 1) {
      args.push({
        addr,
        offsetFromFp: addr - curFp,
        value: state.memory[addr] & 0xffff,
      });
    }

    // Determine human-readable function name & entry PC
    let entryPc: number | null = null;
    let functionName: string;
    if (matchingCall) {
      entryPc = matchingCall.entryPc;
      functionName = matchingCall.functionName;
    } else {
      functionName = resolveFunctionNameForAddr(activePcForName, state.labels);
    }

    frames.push({
      index: frameIndex,
      functionName,
      entryPc,
      fp: curFp,
      sp: frameSp,
      savedFp,
      returnAddr,
      hasFramePointer: true,
      args,
      locals,
    });

    if (savedFp <= curFp || savedFp >= MEM_MAP.STACK_INIT_SP) {
      break;
    }
    prevChildFp = curFp;
    curFp = savedFp;
    activePcForName = returnAddr !== null && returnAddr > 0 ? returnAddr - 1 : null;
  }

  // Fallback for subroutines using CALL/RET without establishing FP (e.g. simple leaf helpers)
  if (frames.length === 0 && state.callStackTrace.length > 0) {
    const rev = [...state.callStackTrace].reverse();
    rev.forEach((entry, idx) => {
      frames.push({
        index: idx,
        functionName: entry.functionName,
        entryPc: entry.entryPc,
        fp: entry.fpAtCall,
        sp: idx === 0 ? state.sp : entry.spAfterCall,
        savedFp: null,
        returnAddr: entry.returnAddr,
        hasFramePointer: false,
        args: [],
        locals: [],
      });
    });
  }

  return frames;
}

export function createMachine(
  program: MachineProgramInput,
  options: CreateMachineOptions = {}
): MachineState {
  const memory = new Uint32Array(MEM_MAP.SIZE);
  const framebuffer = new Uint8Array(MEM_MAP.FB_PIXELS);
  const regs = new Uint16Array(11);

  regs[REG.SP] = MEM_MAP.STACK_INIT_SP;
  regs[REG.FP] = MEM_MAP.STACK_INIT_FP;
  regs[REG.PC] = MEM_MAP.CODE_START;

  let labels: Readonly<Record<string, number>> = options.labels ?? {};

  if (isArrayLikeWords(program)) {
    const count = Math.min(program.length, MEM_MAP.CODE_END + 1);
    for (let i = 0; i < count; i += 1) {
      memory[i] = program[i] >>> 0;
    }
  } else {
    for (const instr of program.instructions) {
      if (instr.addr >= MEM_MAP.CODE_START && instr.addr <= MEM_MAP.CODE_END) {
        memory[instr.addr] = instr.word >>> 0;
      }
    }
    if (program.dataWrites) {
      for (const dw of program.dataWrites) {
        const a = toU12(dw.addr);
        memory[a] = toU16(dw.value);
      }
    }
    if (!options.labels && program.labels) {
      labels = program.labels;
    }
  }

  if (options.initialMemory) {
    for (const [addrKey, val] of Object.entries(options.initialMemory)) {
      const a = toU12(Number(addrKey));
      if (a >= MEM_MAP.FB_START && a <= MEM_MAP.FB_END) {
        const c = val & 0xf;
        memory[a] = c;
        framebuffer[a - MEM_MAP.FB_START] = c;
      } else {
        memory[a] = toU16(val);
      }
    }
  }

  const state: MachineState = {
    memory,
    regs,
    pc: regs[REG.PC],
    sp: regs[REG.SP],
    fp: regs[REG.FP],
    fetchedPc: null,
    ir: 0,
    decodedIr: null,
    flags: { Z: false, C: false, N: false, V: false },
    phase: 'FETCH',
    lastPhase: null,
    cycle: 0,
    instructionCount: 0,
    halted: false,
    pausedAtBreakpoint: false,
    fault: null,
    outNum: [],
    lastOutNum: 0,
    outChar: '',
    lastOutChar: 0,
    inputQueue: options.inputs ? options.inputs.map((v) => toU16(v)) : [],
    inputCursor: 0,
    framebuffer, pixelStores: [],
    trace: {
      phase: 'IDLE',
      activeBuses: [],
      lastAccessAddr: null,
      lastAccessKind: null,
      lastWrittenReg: null,
      lastReadRegs: [],
      aluOperation: null,
      summary: '已复位，等待 FETCH 取指',
    },
    labels,
    callStackTrace: [],
    callFrames: [],
    stats: {
      callCount: 0,
      retCount: 0,
      maxCallDepth: 0,
      memReads: 0,
      memWrites: 0,
      mmioWrites: 0,
    },
  };

  if (options.initialRegs) {
    for (const [regKey, val] of Object.entries(options.initialRegs)) {
      if (val !== undefined) {
        writeReg(state, Number(regKey) as RegId, val);
      }
    }
  }

  return state;
}

export function cloneMachineState(state: MachineState): MachineState {
  return {
    ...state,
    memory: new Uint32Array(state.memory),
    regs: new Uint16Array(state.regs),
    flags: { ...state.flags },
    outNum: [...state.outNum],
    inputQueue: [...state.inputQueue],
    framebuffer: new Uint8Array(state.framebuffer), pixelStores: state.pixelStores.slice(),
    trace: {
      ...state.trace,
      activeBuses: [...state.trace.activeBuses],
      lastReadRegs: [...state.trace.lastReadRegs],
    },
    callStackTrace: state.callStackTrace.map((e) => ({ ...e })),
    callFrames: state.callFrames.map((f) => ({
      ...f,
      args: f.args.map((s) => ({ ...s })),
      locals: f.locals.map((s) => ({ ...s })),
    })),
    stats: { ...state.stats },
  };
}

function collectMemBuses(addr: number, includeAlu: boolean): BusName[] {
  const buses: BusName[] = ['control', 'address', 'data'];
  if (includeAlu) buses.push('alu');
  const a = toU12(addr);
  if (a >= MEM_MAP.STACK_START && a <= MEM_MAP.STACK_END) {
    buses.push('stack');
  } else if (a >= MEM_MAP.MMIO_START && a <= MEM_MAP.MMIO_END) {
    buses.push('mmio');
  }
  return buses;
}

function executeDecoded(state: MachineState, d: DecodedInstruction): void {
  const regs = state.regs;
  const rd = d.rd as RegId;
  const rs1 = d.rs1 as RegId;
  const rs2 = d.rs2 as RegId;

  switch (d.opcode) {
    case OPCODES.NOP: {
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: null,
        lastReadRegs: [],
        aluOperation: null,
        summary: 'EXECUTE: NOP（空操作）',
      };
      return;
    }

    case OPCODES.HLT: {
      state.halted = true;
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: null,
        lastReadRegs: [],
        aluOperation: null,
        summary: 'EXECUTE: HLT（正常停机）',
      };
      return;
    }

    case OPCODES.MOVI: {
      writeReg(state, rd, d.imm16);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [],
        aluOperation: null,
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.MOV: {
      const val = regs[rs1];
      writeReg(state, rd, val);
      if (rd === REG.FP && rs1 === REG.SP && state.callStackTrace.length > 0) {
        const top = state.callStackTrace[state.callStackTrace.length - 1];
        top.frameFp = state.fp;
        top.spAfterLocals = state.sp;
      }
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1],
        aluOperation: null,
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${REG_NAMES[rs1]} (${formatHex16(regs[rd])})`,
      };
      return;
    }

    case OPCODES.LD: {
      const addr = d.imm12;
      const val = cpuReadMem(state, addr);
      writeReg(state, rd, val);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: collectMemBuses(addr, false),
        lastAccessAddr: addr,
        lastAccessKind: 'read',
        lastWrittenReg: rd,
        lastReadRegs: [],
        aluOperation: null,
        summary: `EXECUTE: ${REG_NAMES[rd]} ← Mem[${formatHex12(addr)}] (${formatHex16(regs[rd])})`,
      };
      return;
    }

    case OPCODES.ST: {
      const addr = d.imm12;
      const val = regs[rs1];
      cpuWriteMem(state, addr, val);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: collectMemBuses(addr, false),
        lastAccessAddr: addr,
        lastAccessKind: 'write',
        lastWrittenReg: null,
        lastReadRegs: [rs1],
        aluOperation: null,
        summary: `EXECUTE: Mem[${formatHex12(addr)}] ← ${REG_NAMES[rs1]} (${formatHex16(val)})`,
      };
      return;
    }

    case OPCODES.LDR: {
      const addr = toU12(regs[rs1] + d.signedImm12);
      const val = cpuReadMem(state, addr);
      writeReg(state, rd, val);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: collectMemBuses(addr, true),
        lastAccessAddr: addr,
        lastAccessKind: 'read',
        lastWrittenReg: rd,
        lastReadRegs: [rs1],
        aluOperation: `${REG_NAMES[rs1]}+${d.signedImm12}`,
        summary: `EXECUTE: ${REG_NAMES[rd]} ← Mem[${formatHex12(addr)}] (${formatHex16(regs[rd])})`,
      };
      return;
    }

    case OPCODES.STR: {
      const addr = toU12(regs[rs1] + d.signedImm12);
      const val = regs[rs2];
      cpuWriteMem(state, addr, val);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: collectMemBuses(addr, true),
        lastAccessAddr: addr,
        lastAccessKind: 'write',
        lastWrittenReg: null,
        lastReadRegs: [rs1, rs2],
        aluOperation: `${REG_NAMES[rs1]}+${d.signedImm12}`,
        summary: `EXECUTE: Mem[${formatHex12(addr)}] ← ${REG_NAMES[rs2]} (${formatHex16(val)})`,
      };
      return;
    }

    case OPCODES.ADD: {
      const ua = regs[rs1] & 0xffff;
      const ub = regs[rs2] & 0xffff;
      const sum = ua + ub;
      const res = sum & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = sum > 0xffff;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = ((~(ua ^ ub) & (ua ^ res)) & 0x8000) !== 0;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'ADD',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${formatHex16(ua)} + ${formatHex16(ub)} = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.SUB: {
      const ua = regs[rs1] & 0xffff;
      const ub = regs[rs2] & 0xffff;
      const res = (ua - ub) & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = ua < ub;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = (((ua ^ ub) & (ua ^ res)) & 0x8000) !== 0;
      writeReg(state, rd, res);
      if (rd === REG.SP && state.callStackTrace.length > 0) {
        const top = state.callStackTrace[state.callStackTrace.length - 1];
        if (top.frameFp === state.fp && (top.spAfterLocals === null || state.sp < top.spAfterLocals)) {
          top.spAfterLocals = state.sp;
        }
      }
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'SUB',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${formatHex16(ua)} - ${formatHex16(ub)} = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.MUL: {
      const ua = regs[rs1] & 0xffff;
      const ub = regs[rs2] & 0xffff;
      const signedProd = toI16(ua) * toI16(ub);
      const unsignedProd = ua * ub;
      const res = signedProd & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = unsignedProd > 0xffff;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = signedProd < -32768 || signedProd > 32767;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'MUL',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${toI16(ua)} × ${toI16(ub)} = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.DIV: {
      const ua = regs[rs1] & 0xffff;
      const ub = regs[rs2] & 0xffff;
      if (ub === 0) {
        setFault(state, 'DIV_BY_ZERO', `除数寄存器 ${REG_NAMES[rs2]} 为 0`);
        return;
      }
      const sa = toI16(ua);
      const sb = toI16(ub);
      const overflow = sa === -32768 && sb === -1;
      const res = Math.trunc(sa / sb) & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = false;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = overflow;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'DIV',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${sa} ÷ ${sb} = ${toI16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.AND: {
      const res = (regs[rs1] & regs[rs2]) & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = false;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = false;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'AND',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${REG_NAMES[rs1]} & ${REG_NAMES[rs2]} = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.OR: {
      const res = (regs[rs1] | regs[rs2]) & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = false;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = false;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'OR',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${REG_NAMES[rs1]} | ${REG_NAMES[rs2]} = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.XOR: {
      const res = (regs[rs1] ^ regs[rs2]) & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = false;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = false;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'XOR',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${REG_NAMES[rs1]} ^ ${REG_NAMES[rs2]} = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.NOT: {
      const res = (~regs[rs1]) & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = false;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = false;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1],
        aluOperation: 'NOT',
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ~${REG_NAMES[rs1]} = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.SHIFT: {
      const ua = regs[rs1] & 0xffff;
      const n = d.imm12 & 0xf;
      let res = ua;
      let carry = false;

      if (n > 0) {
        if (d.mode === SHIFT_MODES.SHL) {
          carry = ((ua >>> (16 - n)) & 1) !== 0;
          res = (ua << n) & 0xffff;
        } else if (d.mode === SHIFT_MODES.SHR) {
          carry = ((ua >>> (n - 1)) & 1) !== 0;
          res = (ua >>> n) & 0xffff;
        } else if (d.mode === SHIFT_MODES.SAR) {
          carry = ((ua >>> (n - 1)) & 1) !== 0;
          res = (toI16(ua) >> n) & 0xffff;
        } else {
          // ROR (16-bit rotate right)
          carry = ((ua >>> (n - 1)) & 1) !== 0;
          res = ((ua >>> n) | (ua << (16 - n))) & 0xffff;
        }
      }

      state.flags.Z = res === 0;
      state.flags.C = carry;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = false;
      writeReg(state, rd, res);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu', 'data'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: rd,
        lastReadRegs: [rs1],
        aluOperation: `${d.mnemonic} ${n}`,
        summary: `EXECUTE: ${REG_NAMES[rd]} ← ${d.mnemonic}(${formatHex16(ua)}, ${n}) = ${formatHex16(regs[rd])}`,
      };
      return;
    }

    case OPCODES.CMP: {
      const ua = regs[rs1] & 0xffff;
      const ub = regs[rs2] & 0xffff;
      const res = (ua - ub) & 0xffff;
      state.flags.Z = res === 0;
      state.flags.C = ua < ub;
      state.flags.N = (res & 0x8000) !== 0;
      state.flags.V = (((ua ^ ub) & (ua ^ res)) & 0x8000) !== 0;
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'alu'],
        lastAccessAddr: null,
        lastAccessKind: null,
        lastWrittenReg: null,
        lastReadRegs: [rs1, rs2],
        aluOperation: 'CMP',
        summary: `EXECUTE: CMP ${toI16(ua)}, ${toI16(ub)} → Z=${+state.flags.Z} C=${+state.flags.C} N=${+state.flags.N} V=${+state.flags.V}`,
      };
      return;
    }

    case OPCODES.JMP: {
      writeReg(state, REG.PC, d.imm12);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'address'],
        lastAccessAddr: d.imm12,
        lastAccessKind: null,
        lastWrittenReg: REG.PC,
        lastReadRegs: [],
        aluOperation: null,
        summary: `EXECUTE: JMP → PC = ${formatHex12(d.imm12)}`,
      };
      return;
    }

    case OPCODES.JCC: {
      let taken = false;
      if (d.mode === JCC_MODES.JZ) taken = state.flags.Z;
      else if (d.mode === JCC_MODES.JNZ) taken = !state.flags.Z;
      else if (d.mode === JCC_MODES.JL) taken = state.flags.N !== state.flags.V;
      else if (d.mode === JCC_MODES.JGE) taken = state.flags.N === state.flags.V;

      if (taken) {
        writeReg(state, REG.PC, d.imm12);
      }
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: taken ? ['control', 'address'] : ['control'],
        lastAccessAddr: taken ? d.imm12 : null,
        lastAccessKind: null,
        lastWrittenReg: taken ? REG.PC : null,
        lastReadRegs: [],
        aluOperation: null,
        summary: `EXECUTE: ${d.mnemonic} ${formatHex12(d.imm12)} (${taken ? '跳转成立' : '未跳转'})`,
      };
      return;
    }

    case OPCODES.PUSH: {
      if (state.sp <= MEM_MAP.STACK_START || state.sp > MEM_MAP.STACK_END) {
        setFault(
          state,
          'STACK_OVERFLOW',
          `PUSH 时 SP=${formatHex12(state.sp)} 已触及栈底边界 (0xA00)`
        );
        return;
      }
      const nextSp = toU12(state.sp - 1);
      const val = regs[rs1];
      writeReg(state, REG.SP, nextSp);
      cpuWriteMem(state, nextSp, val);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'address', 'data', 'stack'],
        lastAccessAddr: nextSp,
        lastAccessKind: 'write',
        lastWrittenReg: REG.SP,
        lastReadRegs: [rs1, REG.SP],
        aluOperation: 'SP-1',
        summary: `EXECUTE: PUSH ${REG_NAMES[rs1]} (${formatHex16(val)}) → Mem[${formatHex12(nextSp)}]`,
      };
      return;
    }

    case OPCODES.POP: {
      if (state.sp >= MEM_MAP.STACK_INIT_SP || state.sp < MEM_MAP.STACK_START) {
        setFault(
          state,
          'STACK_UNDERFLOW',
          `POP 时 SP=${formatHex12(state.sp)} 栈已为空 (0xDFF)`
        );
        return;
      }
      const addr = state.sp;
      const val = cpuReadMem(state, addr);
      writeReg(state, rd, val);
      writeReg(state, REG.SP, addr + 1);
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'address', 'data', 'stack'],
        lastAccessAddr: addr,
        lastAccessKind: 'read',
        lastWrittenReg: rd,
        lastReadRegs: [REG.SP],
        aluOperation: 'SP+1',
        summary: `EXECUTE: POP ${REG_NAMES[rd]} ← Mem[${formatHex12(addr)}] (${formatHex16(regs[rd])}), SP=${formatHex12(state.sp)}`,
      };
      return;
    }

    case OPCODES.CALL: {
      if (state.sp <= MEM_MAP.STACK_START || state.sp > MEM_MAP.STACK_END) {
        setFault(
          state,
          'STACK_OVERFLOW',
          `CALL 时 SP=${formatHex12(state.sp)} 已触及栈底边界 (0xA00)`
        );
        return;
      }
      const returnAddr = state.pc; // FETCH already incremented PC to next instruction
      const nextSp = toU12(state.sp - 1);
      writeReg(state, REG.SP, nextSp);
      cpuWriteMem(state, nextSp, returnAddr);
      writeReg(state, REG.PC, d.imm12);

      state.stats.callCount += 1;
      const fnName = resolveFunctionNameForAddr(d.imm12, state.labels);
      const caller = state.callStackTrace[state.callStackTrace.length - 1];
      const callerSpBoundary = caller?.spAfterLocals ?? MEM_MAP.STACK_INIT_SP;
      state.callStackTrace.push({
        entryPc: d.imm12,
        returnAddr,
        spAfterCall: nextSp,
        fpAtCall: state.fp,
        callerSpBoundary,
        frameFp: null,
        spAfterLocals: null,
        functionName: fnName,
      });
      if (state.callStackTrace.length > state.stats.maxCallDepth) {
        state.stats.maxCallDepth = state.callStackTrace.length;
      }

      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'address', 'data', 'stack'],
        lastAccessAddr: nextSp,
        lastAccessKind: 'write',
        lastWrittenReg: REG.PC,
        lastReadRegs: [REG.SP, REG.PC],
        aluOperation: 'SP-1',
        summary: `EXECUTE: CALL ${fnName} (${formatHex12(d.imm12)}), 压入 RA=${formatHex12(returnAddr)}`,
      };
      return;
    }

    case OPCODES.RET: {
      if (state.sp >= MEM_MAP.STACK_INIT_SP || state.sp < MEM_MAP.STACK_START) {
        setFault(
          state,
          'STACK_UNDERFLOW',
          `RET 时 SP=${formatHex12(state.sp)} 栈已为空 (0xDFF)`
        );
        return;
      }
      const addr = state.sp;
      const returnAddr = cpuReadMem(state, addr) & 0xfff;
      writeReg(state, REG.SP, addr + 1);
      writeReg(state, REG.PC, returnAddr);
      state.stats.retCount += 1;
      if (state.callStackTrace.length > 0) {
        state.callStackTrace.pop();
      }
      state.trace = {
        phase: 'EXECUTE',
        activeBuses: ['control', 'address', 'data', 'stack'],
        lastAccessAddr: addr,
        lastAccessKind: 'read',
        lastWrittenReg: REG.PC,
        lastReadRegs: [REG.SP],
        aluOperation: 'SP+1',
        summary: `EXECUTE: RET → PC = ${formatHex12(returnAddr)}, SP=${formatHex12(state.sp)}`,
      };
      return;
    }

    default: {
      setFault(state, 'INVALID_OPCODE', `非法操作码 0x${d.opcode.toString(16).toUpperCase()}`);
    }
  }
}

/**
 * Advances the CPU by exactly one micro-architecture phase: FETCH -> DECODE -> EXECUTE.
 */
export function stepPhase(state: MachineState): MachineState {
  if (state.halted) {
    return state;
  }

  state.pausedAtBreakpoint = false;

  if (state.phase === 'FETCH') {
    const fetchAddr = state.pc;
    if (fetchAddr < MEM_MAP.CODE_START || fetchAddr > MEM_MAP.CODE_END) {
      state.fetchedPc = fetchAddr;
      setFault(
        state,
        'INVALID_PC',
        `PC=${formatHex12(fetchAddr)} 超出代码区范围 (0x000..0x5FF)`
      );
      return state;
    }

    const word = state.memory[fetchAddr] >>> 0;
    state.fetchedPc = fetchAddr;
    state.ir = word;
    state.decodedIr = null;
    writeReg(state, REG.PC, fetchAddr + 1);
    state.cycle += 1;
    state.lastPhase = 'FETCH';
    state.phase = 'DECODE';
    state.trace = {
      phase: 'FETCH',
      activeBuses: ['control', 'address', 'data'],
      lastAccessAddr: fetchAddr,
      lastAccessKind: 'read',
      lastWrittenReg: REG.PC,
      lastReadRegs: [REG.PC],
      aluOperation: 'PC+1',
      summary: `FETCH: IR ← Mem[${formatHex12(fetchAddr)}], PC ← ${formatHex12(state.pc)}`,
    };
    return state;
  }

  if (state.phase === 'DECODE') {
    const decoded = decodeInstruction(state.ir);
    state.decodedIr = decoded;
    state.cycle += 1;
    state.lastPhase = 'DECODE';

    if (!decoded.valid) {
      setFault(
        state,
        'INVALID_OPCODE',
        `非法指令字 0x${(state.ir >>> 0).toString(16).toUpperCase().padStart(8, '0')} (op=0x${decoded.opcode.toString(16).toUpperCase()})`
      );
      return state;
    }

    state.phase = 'EXECUTE';
    state.trace = {
      phase: 'DECODE',
      activeBuses: ['control'],
      lastAccessAddr: null,
      lastAccessKind: null,
      lastWrittenReg: null,
      lastReadRegs: [],
      aluOperation: null,
      summary: `DECODE: ${formatInstruction(decoded)}`,
    };
    return state;
  }

  // EXECUTE phase
  const decoded = state.decodedIr ?? decodeInstruction(state.ir);
  state.cycle += 1;
  state.lastPhase = 'EXECUTE';
  if (!decoded.valid) {
    setFault(state, 'INVALID_OPCODE', `非法操作码 0x${decoded.opcode.toString(16).toUpperCase()}`);
    return state;
  }

  executeDecoded(state, decoded);
  state.instructionCount += 1;
  state.phase = 'FETCH';
  state.callFrames = inspectCallFrames(state);
  return state;
}

/**
 * Completes the current instruction (from FETCH, DECODE, or EXECUTE through EXECUTE).
 */
export function stepInstruction(state: MachineState): MachineState {
  if (state.halted) return state;

  // Step until EXECUTE finishes (or a fault halts early)
  for (let guard = 0; guard < 3; guard += 1) {
    const wasExecute = state.phase === 'EXECUTE';
    stepPhase(state);
    if (state.halted || wasExecute) {
      break;
    }
  }
  return state;
}

/**
 * Runs the machine up to maxInstructions (default 50,000), halting with STEP_LIMIT_EXCEEDED
 * if the instruction budget is exhausted without HLT or breakpoint pause.
 */
export function runMachine(
  state: MachineState,
  maxInstructions = 50000,
  options?: RunMachineOptions
): MachineState {
  if (state.halted) return state;

  const limit = Math.max(1, Math.floor(maxInstructions));
  const breakpoints = options?.breakpoints;
  let executed = 0;

  while (!state.halted && executed < limit) {
    stepInstruction(state);
    executed += 1;
    if (
      !state.halted &&
      breakpoints &&
      breakpoints.size > 0 &&
      state.phase === 'FETCH' &&
      breakpoints.has(state.pc)
    ) {
      state.pausedAtBreakpoint = true;
      return state;
    }
  }

  if (!state.halted) {
    setFault(
      state,
      'STEP_LIMIT_EXCEEDED',
      `执行指令数达到上限 (${limit})，疑似存在死循环或缺少 HLT`
    );
  }
  return state;
}
