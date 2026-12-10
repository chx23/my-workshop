/**
 * Five-stage pipeline timing model (IF / ID / EX / MEM / WB) over the real dynamic instruction
 * stream of a CS-RISC-16 program. The stream comes from running the program on the real machine,
 * so branches, loops and calls appear exactly as executed.
 *
 * Model (classic textbook in-order pipeline, one instruction enters per clock):
 *  - Register file writes in the first half of WB and reads in the second half of ID.
 *  - RAW hazard, stall-only: the consumer's last ID cycle must be ≥ the producer's WB cycle.
 *  - RAW hazard, forwarding: EX→EX for ALU results (no stall); a load result is ready after MEM,
 *    so a consumer right behind a load still waits one cycle (load-use stall).
 *  - Stalls hold the instruction in ID and the one behind it in IF; a bubble goes down EX/MEM/WB.
 *  - A taken branch / jump / CALL / RET costs `branchPenalty` empty IF slots (default 0 = perfect prediction).
 *  - Flags are a pseudo register (`FLAGS`): CMP/ALU write it, JZ/JNZ/JL/JGE read it. SP is a register too.
 */

import type { AssembleResult } from './assembler.ts';
import { formatInstruction, OPCODES, REG_NAMES, type DecodedInstruction } from './isa.ts';
import { createMachine, stepInstruction, type CreateMachineOptions, type MachineState } from './machine.ts';

export const PIPE_STAGES = ['IF', 'ID', 'EX', 'MEM', 'WB'] as const;
export type PipeStage = (typeof PIPE_STAGES)[number];

export interface PipeInstr {
  /** Position in the dynamic stream. */
  readonly index: number;
  readonly pc: number;
  readonly text: string;
  readonly reads: readonly string[];
  readonly writes: readonly string[];
  /** Result only available after MEM (LD / LDR / POP). */
  readonly isLoad: boolean;
  /** Control transfer that actually changed the PC. */
  readonly taken: boolean;
}

export interface PipelineOptions {
  readonly forwarding: boolean;
  readonly branchPenalty?: number;
}

export interface PipeHazard {
  readonly producer: number;
  readonly loc: string;
  /** Cycles this hazard alone forces the consumer to wait in ID. */
  readonly stalls: number;
  /** How the value reaches the consumer: forwarded from EX/MEM output, or read from the register file. */
  readonly via: 'forward-ex' | 'forward-mem' | 'regfile';
}

export interface PipeRow {
  readonly instr: PipeInstr;
  readonly fetch: number;
  /** First cycle in ID. */
  readonly idStart: number;
  /** Last cycle in ID (operands read). EX = id + 1, MEM = id + 2, WB = id + 3. */
  readonly id: number;
  readonly ex: number;
  readonly mem: number;
  readonly wb: number;
  readonly stalls: number;
  readonly hazards: readonly PipeHazard[];
}

export interface PipelineResult {
  readonly rows: readonly PipeRow[];
  readonly totalCycles: number;
  readonly instructions: number;
  readonly stallCycles: number;
  /** totalCycles / instructions (the fill latency of 4 cycles included). */
  readonly cpi: number;
  /** Cycles if nothing ever stalled: N + 4. */
  readonly idealCycles: number;
}

const R = (n: number) => REG_NAMES[n] ?? `R${n}`;

/** Registers (and FLAGS) an instruction reads and writes. */
export function instrDeps(d: DecodedInstruction): { reads: string[]; writes: string[]; isLoad: boolean } {
  const op = d.opcode;
  switch (op) {
    case OPCODES.MOVI:
      return { reads: [], writes: [R(d.rd)], isLoad: false };
    case OPCODES.MOV:
    case OPCODES.NOT:
      return { reads: [R(d.rs1)], writes: op === OPCODES.NOT ? [R(d.rd), 'FLAGS'] : [R(d.rd)], isLoad: false };
    case OPCODES.LD:
      return { reads: [], writes: [R(d.rd)], isLoad: true };
    case OPCODES.ST:
      return { reads: [R(d.rs1)], writes: [], isLoad: false };
    case OPCODES.LDR:
      return { reads: [R(d.rs1)], writes: [R(d.rd)], isLoad: true };
    case OPCODES.STR:
      return { reads: [R(d.rs1), R(d.rs2)], writes: [], isLoad: false };
    case OPCODES.ADD:
    case OPCODES.SUB:
    case OPCODES.MUL:
    case OPCODES.DIV:
    case OPCODES.AND:
    case OPCODES.OR:
    case OPCODES.XOR:
      return { reads: [R(d.rs1), R(d.rs2)], writes: [R(d.rd), 'FLAGS'], isLoad: false };
    case OPCODES.SHIFT:
      return { reads: [R(d.rs1)], writes: [R(d.rd), 'FLAGS'], isLoad: false };
    case OPCODES.CMP:
      return { reads: [R(d.rs1), R(d.rs2)], writes: ['FLAGS'], isLoad: false };
    case OPCODES.JCC:
      return { reads: ['FLAGS'], writes: [], isLoad: false };
    case OPCODES.PUSH:
      return { reads: ['SP', R(d.rs1)], writes: ['SP'], isLoad: false };
    case OPCODES.POP:
      return { reads: ['SP'], writes: ['SP', R(d.rd)], isLoad: true };
    case OPCODES.CALL:
    case OPCODES.RET:
      return { reads: ['SP'], writes: ['SP'], isLoad: false };
    default:
      return { reads: [], writes: [], isLoad: false };
  }
}

export interface StreamResult {
  readonly stream: readonly PipeInstr[];
  /** Final machine state (halted, or stopped at the limit). */
  readonly machine: MachineState;
}

/** Runs the program on the real machine and records every executed instruction in order. */
export function traceInstructionStream(program: AssembleResult, opts: CreateMachineOptions = {}, limit = 2000): StreamResult {
  const machine = createMachine(program, opts);
  const stream: PipeInstr[] = [];
  const addrToLabel: Record<number, string> = {};
  for (const [name, addr] of Object.entries(program.labels)) addrToLabel[addr] = name;
  while (!machine.halted && stream.length < limit) {
    const pc = machine.pc;
    stepInstruction(machine);
    const d = machine.decodedIr;
    if (!d || machine.fault) break;
    const deps = instrDeps(d);
    const isControl = d.opcode === OPCODES.JMP || d.opcode === OPCODES.JCC || d.opcode === OPCODES.CALL || d.opcode === OPCODES.RET;
    stream.push({
      index: stream.length,
      pc,
      text: formatInstruction(d, addrToLabel),
      reads: deps.reads,
      writes: deps.writes,
      isLoad: deps.isLoad,
      taken: isControl && !machine.halted && machine.pc !== pc + 1,
    });
  }
  return { stream, machine };
}

/** Computes the cycle of every stage for every instruction. */
export function schedulePipeline(stream: readonly PipeInstr[], opts: PipelineOptions): PipelineResult {
  const rows: PipeRow[] = [];
  const lastWriter = new Map<string, number>();
  const penalty = Math.max(0, Math.floor(opts.branchPenalty ?? 0));
  let prevFetch = 0;
  let prevId = 1;
  let nextFetchFloor = 1;
  for (const instr of stream) {
    const fetch = rows.length === 0 ? 1 : Math.max(prevFetch + 1, nextFetchFloor);
    const idStart = rows.length === 0 ? 2 : Math.max(fetch + 1, prevId + 1);
    let id = idStart;
    const hazards: PipeHazard[] = [];
    for (const loc of new Set(instr.reads)) {
      const p = lastWriter.get(loc);
      if (p === undefined) continue;
      const prod = rows[p];
      let need: number;
      let via: PipeHazard['via'];
      if (!opts.forwarding) {
        need = prod.wb;
        via = 'regfile';
      } else if (prod.instr.isLoad) {
        need = prod.id + 2;
        via = 'forward-mem';
      } else {
        need = prod.id + 1;
        via = 'forward-ex';
      }
      if (need <= idStart && via !== 'regfile') {
        // Value already left the pipeline registers if the producer is far enough ahead.
        if (prod.wb <= idStart) via = 'regfile';
      }
      hazards.push({ producer: p, loc, stalls: Math.max(0, need - idStart), via });
      id = Math.max(id, need);
    }
    const row: PipeRow = { instr, fetch, idStart, id, ex: id + 1, mem: id + 2, wb: id + 3, stalls: id - idStart, hazards };
    rows.push(row);
    for (const w of instr.writes) lastWriter.set(w, rows.length - 1);
    prevFetch = fetch;
    prevId = id;
    nextFetchFloor = instr.taken && penalty > 0 ? id + penalty : 0;
  }
  const totalCycles = rows.length === 0 ? 0 : rows[rows.length - 1].wb;
  const stallCycles = rows.reduce((s, r) => s + r.stalls, 0);
  return {
    rows,
    totalCycles,
    instructions: rows.length,
    stallCycles,
    cpi: rows.length === 0 ? 0 : totalCycles / rows.length,
    idealCycles: rows.length === 0 ? 0 : rows.length + 4,
  };
}

/** What an instruction is doing in a given clock cycle (`stall` = held in ID or IF waiting). */
export function stageAt(row: PipeRow, cycle: number): PipeStage | 'stall' | null {
  if (cycle < row.fetch || cycle > row.wb) return null;
  if (cycle < row.idStart) return cycle === row.fetch ? 'IF' : 'stall';
  if (cycle <= row.id) return cycle === row.idStart ? 'ID' : 'stall';
  if (cycle === row.ex) return 'EX';
  if (cycle === row.mem) return 'MEM';
  return 'WB';
}

/** Cycles in which a bubble (no instruction) occupies EX. */
export function bubblesInEx(result: PipelineResult): number[] {
  const busy = new Set(result.rows.map((r) => r.ex));
  const out: number[] = [];
  const first = result.rows[0]?.ex ?? 0;
  const last = result.rows[result.rows.length - 1]?.ex ?? 0;
  for (let c = first; c <= last; c += 1) if (!busy.has(c)) out.push(c);
  return out;
}
