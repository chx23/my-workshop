import { toU16 } from '../engine/isa.ts';
import { stepInstruction, type MachineState } from '../engine/machine.ts';

/** The last bit operation of a run, as the 16-lane board shows it. Values come from the engine. */
export interface BitOp {
  readonly name: 'AND' | 'OR' | 'XOR' | 'SHL' | 'SHR' | 'SAR' | 'ROR';
  readonly a: number;
  /** The mask, for the operations that have one. */
  readonly b: number | null;
  readonly by: number;
  readonly out: number;
  readonly at: number;
}

const SHIFTS = ['SHL', 'SHR', 'SAR', 'ROR'] as const;

/** Runs `start` for `count` instructions and reports the last bit operation on the way. */
export function lastBitOp(start: MachineState, count: number): BitOp | null {
  let last: BitOp | null = null;
  while (start.instructionCount < count && !start.halted) {
    const regs = Uint16Array.from(start.regs);
    stepInstruction(start);
    const d = start.decodedIr;
    if (!d) continue;
    const shift = (SHIFTS as readonly string[]).includes(d.mnemonic);
    if (!shift && d.mnemonic !== 'AND' && d.mnemonic !== 'OR' && d.mnemonic !== 'XOR') continue;
    last = { name: d.mnemonic as BitOp['name'], a: regs[d.rs1], b: shift ? null : regs[d.rs2], by: shift ? d.imm12 & 15 : 0, out: toU16(start.regs[d.rd]), at: start.instructionCount };
  }
  return last;
}

export interface Lane {
  /** Bit number the lane starts from, or null for a lane that is filled in. */
  readonly from: number | null;
  readonly to: number;
  readonly kind: 'move' | 'wrap' | 'sign' | 'zero';
}

/** Where every bit of the result comes from. */
export function lanesOf(op: Pick<BitOp, 'name' | 'by'>): Lane[] {
  return Array.from({ length: 16 }, (_, to): Lane => {
    if (op.name === 'SHL') return to < op.by ? { from: null, to, kind: 'zero' } : { from: to - op.by, to, kind: 'move' };
    if (op.name === 'SHR') return to + op.by > 15 ? { from: null, to, kind: 'zero' } : { from: to + op.by, to, kind: 'move' };
    if (op.name === 'SAR') return to + op.by > 15 ? { from: 15, to, kind: 'sign' } : { from: to + op.by, to, kind: 'move' };
    if (op.name === 'ROR') return { from: (to + op.by) % 16, to, kind: to + op.by > 15 ? 'wrap' : 'move' };
    return { from: to, to, kind: 'move' };
  });
}
