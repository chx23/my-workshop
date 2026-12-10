import type { ExecState, System } from './interleave.ts';

/**
 * Resource-allocation graph for single-instance resources (locks). With one unit per resource,
 * a cycle in the graph is exactly a deadlock: everyone on the cycle holds what the next one wants.
 */

export interface Rag {
  readonly processes: readonly string[];
  readonly resources: readonly string[];
  /** [resource, process]: the resource is held by the process. */
  readonly holds: readonly (readonly [string, string])[];
  /** [process, resource]: the process is waiting for the resource. */
  readonly requests: readonly (readonly [string, string])[];
}

export type RagNode = { readonly kind: 'process' | 'resource'; readonly id: string };

/** Builds the graph from an interleaving state: lock variables hold owner index + 1. */
export function ragFromState(sys: System, s: ExecState, resources: readonly string[]): Rag {
  const processes = sys.programs.map((p) => p.name);
  const holds: [string, string][] = [];
  const requests: [string, string][] = [];
  for (const r of resources) {
    const owner = s.vars[r] ?? 0;
    if (owner > 0 && owner <= processes.length) holds.push([r, processes[owner - 1]]);
  }
  sys.programs.forEach((p, i) => {
    const ins = p.code[s.pcs[i]];
    if (ins && ins.op === 'acquire' && resources.includes(ins.v) && (s.vars[ins.v] ?? 0) !== 0) requests.push([p.name, ins.v]);
  });
  return { processes, resources, holds, requests };
}

/** Returns one cycle as an alternating list process, resource, process, … (closed implicitly), or null. */
export function findCycle(g: Rag): RagNode[] | null {
  const next = new Map<string, string[]>();
  const add = (a: string, b: string) => next.set(a, [...(next.get(a) ?? []), b]);
  for (const [p, r] of g.requests) add(`p:${p}`, `r:${r}`);
  for (const [r, p] of g.holds) add(`r:${r}`, `p:${p}`);
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  let found: string[] | null = null;
  const dfs = (u: string): boolean => {
    color.set(u, 1);
    stack.push(u);
    for (const v of next.get(u) ?? []) {
      const cv = color.get(v) ?? 0;
      if (cv === 1) {
        found = stack.slice(stack.indexOf(v));
        return true;
      }
      if (cv === 0 && dfs(v)) return true;
    }
    stack.pop();
    color.set(u, 2);
    return false;
  };
  for (const p of g.processes) {
    if ((color.get(`p:${p}`) ?? 0) === 0 && dfs(`p:${p}`)) break;
  }
  if (!found) return null;
  return (found as string[]).map((k) => ({ kind: k.startsWith('p:') ? 'process' : 'resource', id: k.slice(2) }));
}
