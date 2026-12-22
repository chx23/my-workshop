import type { Circuit, Signal } from '../../engine/contracts.ts';
import type { BoardPlan } from './boardPlan.ts';

/*
 * When a change reaches each part of the board. Values come from the engine all at once; here they
 * are given the order in which the wiring would pass them on, so a carry is seen to ripple.
 */

export interface Travel {
  /** Seconds after the change when the new value shows on this node. */
  readonly node: ReadonlyMap<string, number>;
  /** Seconds after the change when the new value leaves the source end of each lead. */
  readonly lead: readonly number[];
  /** Units per second along a lead. */
  readonly speed: number;
  readonly total: number;
}

export const STILL: Travel = { node: new Map(), lead: [], speed: 1, total: 0 };

const SPEED = 13;
const GATE_DELAY = 0.12;

/** Longest path from the nodes that changed: a gate answers when its last input has settled. */
export function travelFrom(plan: BoardPlan, changed: readonly string[], budget: number, keeps: (id: string) => boolean): Travel {
  const node = new Map<string, number>();
  const start = new Set(changed);
  for (const id of changed) node.set(id, 0);
  const leads = plan.leads.map((l) => ({ ...l, run: l.length / SPEED }));
  // rows are few and loops always pass a register, which only answers to the clock
  for (let round = 0; round < 40; round += 1) {
    let moved = false;
    for (const l of leads) {
      const t0 = node.get(l.source);
      if (t0 === undefined || start.has(l.target) || keeps(l.target)) continue;
      const t = t0 + l.run + GATE_DELAY;
      if (t > (node.get(l.target) ?? -1) + 1e-6) {
        node.set(l.target, t);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const total = Math.max(0, ...node.values());
  const k = total > budget ? budget / total : 1;
  return {
    node: new Map([...node].map(([id, t]) => [id, t * k])),
    lead: leads.map((l) => (node.get(l.source) ?? 0) * k),
    speed: SPEED / k,
    total: total * k,
  };
}

/** Which nodes start a wave: switches that moved, registers that took a new value, freshly wired sources. */
export function changedSources(
  before: { circuit: Circuit; ports: Readonly<Record<string, Signal>> | null },
  now: { circuit: Circuit; ports: Readonly<Record<string, Signal>> | null },
  keeps: (id: string) => boolean
): string[] {
  const differs = (id: string) => Object.keys(now.ports ?? {}).some((k) => k.startsWith(`${id}:`) && before.ports?.[k] !== now.ports?.[k]);
  const out = new Set<string>();
  for (const n of now.circuit.nodes) if ((n.type === 'INPUT' || n.type === 'CONST' || keeps(n.id)) && differs(n.id)) out.add(n.id);
  if (before.circuit !== now.circuit) {
    const old = new Set(before.circuit.wires.map((w) => w.id));
    for (const w of now.circuit.wires) if (!old.has(w.id)) out.add(w.source);
    const left = new Set(now.circuit.wires.map((w) => w.id));
    const alive = new Set(now.circuit.nodes.map((n) => n.id));
    for (const w of before.circuit.wires) if (!left.has(w.id) && alive.has(w.target)) out.add(w.target);
  }
  return [...out];
}
