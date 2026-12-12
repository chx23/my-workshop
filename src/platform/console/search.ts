import type { Direction, loadMaze } from '../../worlds/registry.ts';
export type Machine = Awaited<ReturnType<typeof loadMaze>>;
export type Strategy = 'bfs' | 'greedy' | 'astar';
export const methods = { bfs: '广度优先', greedy: '作业启发式', astar: '标准 A*' };
export const coordinate = (cell: number) => '(' + ((cell >> 2) + 1) + ', ' + ((cell % 4) + 1) + ')';
export const distance = (i: number) => 6 - (i >> 2) - (i % 4);
export const arrows = { left: '←', down: '↓', right: '→', up: '↑' };
export type Node = { cell: number; path: Direction[]; via: number[]; serial: number };
export interface Snapshot {
  queue: Node[];
  discovered: number[];
  expanded: number[];
  active: Node;
  found: boolean;
}

// Set 8 prints a state at discovery. Its second algorithm orders by h alone,
// with the newest entry winning ties. Standard A* settles the goal on removal.
export function search(machine: Machine, start: number, method: Strategy): Snapshot[] {
  const first: Node = { cell: start, path: [], via: [start], serial: 0 };
  const open = [first],
    discovered = [start],
    expanded: number[] = [];
  const cost = Array(16).fill(Infinity);
  cost[start] = 0;
  const steps: Snapshot[] = [];
  let serial = 0;
  const score = (n: Node) => (method === 'bfs' ? 0 : distance(n.cell) + (method === 'astar' ? n.path.length : 0));
  function record(active: Node, found: boolean) {
    open.sort((a, b) => score(a) - score(b) || (method === 'greedy' ? b.serial - a.serial : a.serial - b.serial));
    steps.push({ queue: [...open], discovered: [...discovered], expanded: [...expanded], active, found });
  }
  record(first, start === 15);
  if (start === 15) return steps;
  while (open.length) {
    const next = open.shift()!;
    if (next.cell === 15) {
      record(next, true);
      break;
    }
    expanded.push(next.cell);
    for (const { cell, d } of machine.neighbors(next.cell)) {
      const g = next.path.length + 1;
      if (cost[cell] !== Infinity && (method !== 'astar' || cost[cell] <= g)) continue;
      if (cost[cell] === Infinity) discovered.push(cell);
      else
        open.splice(
          open.findIndex((n) => n.cell === cell),
          1
        );
      cost[cell] = g;
      const node = { cell, path: [...next.path, d], via: [...next.via, cell], serial: ++serial };
      if (cell === 15 && method !== 'astar') {
        record(node, true);
        return steps;
      }
      open.push(node);
    }
    record(next, false);
  }
  return steps;
}
