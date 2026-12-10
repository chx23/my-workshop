import { collect, eventsOf, type StepEvent } from './steps.ts';

/**
 * A linked list living in a small simulated memory (slides Ch7 p.29–34). Every cell has a
 * hex address. A list entry occupies two consecutive cells: the name at address a and the
 * pointer to the next entry at a + 1. NIL is stored as null. The head pointer is a separate
 * cell outside the block, as in the slides.
 */

export type Cell = string | number | null;

export interface Memory {
  readonly base: number;
  readonly cells: readonly Cell[];
  readonly head: number | null;
}

export interface NodeSpec {
  readonly address: number;
  readonly name: string;
  readonly next: number | null;
}

export function hex(address: number | null): string {
  return address === null ? 'NIL' : `0x${address.toString(16).toUpperCase().padStart(2, '0')}`;
}

export function parseAddress(text: string): number | null | undefined {
  const t = text.trim().toUpperCase();
  if (t === 'NIL' || t === '') return null;
  const m = /^(0X)?([0-9A-F]+)$/.exec(t);
  if (!m) return undefined;
  return parseInt(m[2], 16);
}

export function buildMemory(base: number, size: number, nodes: readonly NodeSpec[], head: number | null): Memory {
  const cells: Cell[] = Array.from({ length: size }, () => null);
  for (const n of nodes) {
    const k = n.address - base;
    if (k < 0 || k + 1 >= size) throw new RangeError(`node at ${hex(n.address)} does not fit`);
    cells[k] = n.name;
    cells[k + 1] = n.next;
  }
  return { base, cells, head };
}

export function inMemory(mem: Memory, address: number): boolean {
  return Number.isInteger(address) && address >= mem.base && address < mem.base + mem.cells.length;
}

export function readCell(mem: Memory, address: number): Cell | undefined {
  return inMemory(mem, address) ? mem.cells[address - mem.base] : undefined;
}

/** A node starts at `address` when that cell holds a name and the next cell exists. */
export function readNode(mem: Memory, address: number): { name: string; next: Cell } | null {
  const name = readCell(mem, address);
  if (typeof name !== 'string' || !inMemory(mem, address + 1)) return null;
  return { name, next: mem.cells[address + 1 - mem.base] };
}

export function writeCell(mem: Memory, address: number, value: Cell): Memory {
  if (!inMemory(mem, address)) return mem;
  const cells = [...mem.cells];
  cells[address - mem.base] = value;
  return { ...mem, cells };
}

export function setHead(mem: Memory, head: number | null): Memory {
  return { ...mem, head };
}

/** Follows the head pointer until NIL, a bad pointer or a cycle. */
export function* traverse(mem: Memory): Generator<StepEvent, { names: string[]; ok: boolean }, void> {
  const names: string[] = [];
  const seen = new Set<number>();
  let at: number | null = mem.head;
  while (at !== null) {
    if (seen.has(at)) {
      yield { kind: 'broken', address: at, reason: 'cycle', note: `又回到了 ${hex(at)}：链表绕成了圈` };
      return { names, ok: false };
    }
    const node = readNode(mem, at);
    if (!node || (node.next !== null && typeof node.next !== 'number')) {
      yield { kind: 'broken', address: at, reason: 'bad-pointer', note: `${hex(at)} 处不是一个节点：指针指错了` };
      return { names, ok: false };
    }
    seen.add(at);
    names.push(node.name);
    const next = node.next as number | null;
    yield { kind: 'visit', address: at, name: node.name, next, note: next === null ? `${hex(at)}：${node.name}，指针是 NIL，到头了` : `${hex(at)}：${node.name}，顺着指针去 ${hex(next)}` };
    at = next;
  }
  return { names, ok: true };
}

export function traverseTrace(mem: Memory) {
  return collect(traverse(mem));
}

/** Addresses of the nodes in list order (the answer to "follow the pointers"). */
export function listAddresses(mem: Memory): number[] {
  return eventsOf(traverseTrace(mem).events, 'visit').map((v) => v.address);
}

/** Nodes in memory that the list no longer reaches (lost after a careless pointer write). */
export function unreachable(mem: Memory, candidates: readonly number[]): number[] {
  const reach = new Set(listAddresses(mem));
  return candidates.filter((a) => !reach.has(a) && readNode(mem, a) !== null);
}
