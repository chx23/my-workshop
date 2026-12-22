import { MEM_MAP } from '../engine/isa.ts';
import type { MachineState } from '../engine/machine.ts';

/** The live stack as slabs, bottom first. Roles come from the engine's own call trace. */
export interface StackSlab {
  readonly addr: number;
  readonly value: number;
  readonly role: 'arg' | 'ret' | 'fp' | 'value';
  /** Which call the slab belongs to, 0 for the first; −1 when no call has claimed it yet. */
  readonly frame: number;
}

export const STACK_BASE = MEM_MAP.STACK_INIT_SP;

export function stackSlabs(m: MachineState): StackSlab[] {
  const roles = new Map<number, { role: StackSlab['role']; frame: number }>();
  m.callStackTrace.forEach((c, frame) => {
    const ret = c.spAfterCall;
    roles.set(ret, { role: 'ret', frame });
    // what the caller pushed since its own frame ended is this call's argument
    const below = frame > 0 ? (m.callStackTrace[frame - 1].frameFp ?? m.callStackTrace[frame - 1].spAfterCall) : STACK_BASE;
    for (let a = ret + 1; a < below; a += 1) if (!roles.has(a)) roles.set(a, { role: 'arg', frame });
    if (ret - 1 >= m.sp) roles.set(ret - 1, { role: 'fp', frame });
  });
  const out: StackSlab[] = [];
  for (let addr = STACK_BASE - 1; addr >= m.sp && out.length < 1024; addr -= 1) {
    const r = roles.get(addr);
    out.push({ addr, value: m.memory[addr] & 0xffff, role: r?.role ?? 'value', frame: r?.frame ?? -1 });
  }
  return out;
}
