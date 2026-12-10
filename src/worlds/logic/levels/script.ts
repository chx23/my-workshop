import type { TimedAction } from '../../../platform/contracts.ts';
import { layeredLayout, type Point } from '../engine/arrange.ts';
import type { GateType, Inputs, LogicLevelId } from '../engine/contracts.ts';
import { fullLibrary, partCount, reduceCircuit, starterState, type CircuitAction, type CircuitState, type NodeKind } from './circuitRuntime.ts';

/**
 * Auto-solve script builder. A solution is written once as "place this gate, wire these
 * pins"; the builder replays it through the real reducer, lays the finished board out, and
 * returns the same actions a player would dispatch (with final positions baked in).
 */

export interface Pin {
  readonly node: string;
  readonly port: string;
}

type Op =
  | { readonly kind: 'action'; readonly action: CircuitAction; readonly caption: string; readonly weight: number }
  | { readonly kind: 'pause'; readonly ms: number };

const DELAY = { place: 480, wire: 300, captionLead: 700, probe: 700, clock: 520 } as const;
const MIN_TOTAL = 16000;
const MAX_TOTAL = 38000;

export class Script {
  private readonly ops: Op[] = [];
  private caption = '';
  private fresh = true;
  private count = 0;

  constructor(readonly levelId: LogicLevelId) {}

  /** Starts a new narrated chunk; the caption shows on every action until the next `say`. */
  say(text: string): this {
    this.caption = text;
    this.fresh = true;
    return this;
  }

  pause(ms: number): this {
    this.ops.push({ kind: 'pause', ms });
    return this;
  }

  private push(action: CircuitAction, weight: number) {
    const lead = this.fresh ? DELAY.captionLead : 0;
    this.fresh = false;
    this.ops.push({ kind: 'action', action, caption: this.caption, weight: weight + lead });
  }

  pin(node: string, port = 'out'): Pin {
    return { node, port };
  }

  private nextId(prefix: string): string {
    this.count += 1;
    return `${prefix}${this.count}`;
  }

  place(kind: NodeKind, opts: { id?: string; bits?: number; componentKey?: string; value?: number; alias?: string } = {}): string {
    const id = opts.id ?? this.nextId(kind === 'COMPONENT' ? 'chip' : kind.toLowerCase());
    this.push(
      {
        type: 'addNode',
        id,
        kind,
        position: { x: 0, y: 0 },
        ...(opts.bits !== undefined ? { bits: opts.bits } : {}),
        ...(opts.componentKey ? { componentKey: opts.componentKey } : {}),
        ...(opts.value !== undefined ? { value: opts.value } : {}),
        ...(opts.alias ? { alias: opts.alias } : {}),
      },
      DELAY.place
    );
    return id;
  }

  wire(from: Pin, node: string, port: string): this {
    this.push({ type: 'connect', id: this.nextId('w'), source: from.node, sourceHandle: from.port, target: node, targetHandle: port }, DELAY.wire);
    return this;
  }

  /** Two-input (or NOT) gate with its inputs wired. */
  gate(type: GateType, a: Pin, b?: Pin, opts: { bits?: number; id?: string; alias?: string } = {}): Pin {
    const id = this.place(type, { bits: opts.bits ?? 1, id: opts.id, alias: opts.alias });
    this.wire(a, id, 'a');
    if (b) this.wire(b, id, 'b');
    return this.pin(id);
  }

  not(a: Pin, bits = 1, id?: string): Pin {
    return this.gate('NOT', a, undefined, { bits, id });
  }

  constant(value: number, bits = 1, alias?: string): Pin {
    return this.pin(this.place('CONST', { value, bits, alias }));
  }

  split(a: Pin, bits: number, alias?: string): Pin[] {
    const id = this.place('SPLIT', { bits, alias });
    this.wire(a, id, 'in');
    return Array.from({ length: bits }, (_, i) => this.pin(id, `out${i}`));
  }

  join(values: readonly Pin[], alias?: string): Pin {
    const id = this.place('JOIN', { bits: values.length, alias });
    values.forEach((v, i) => this.wire(v, id, `in${i}`));
    return this.pin(id);
  }

  chip(componentKey: string, inputs: Readonly<Record<string, Pin>>, opts: { id?: string; alias?: string } = {}): (port: string) => Pin {
    const id = this.place('COMPONENT', { componentKey, id: opts.id, alias: opts.alias });
    for (const [port, pin] of Object.entries(inputs)) this.wire(pin, id, port);
    return (port) => this.pin(id, port);
  }

  dff(bits: number, reset: Pin, opts: { id?: string; alias?: string } = {}): { id: string; q: Pin } {
    const id = this.place('DFF', { bits, id: opts.id, alias: opts.alias });
    this.wire(reset, id, 'rst');
    return { id, q: this.pin(id, 'q') };
  }

  output(a: Pin, port: string): this {
    return this.wire(a, port, 'in');
  }

  pack(nodeIds: readonly string[], name: string, key: string, instanceId: string, inputNames: readonly string[], outputNames: readonly string[]): (port: string) => Pin {
    this.push({ type: 'package', nodeIds, name, key, instanceId, inputNames, outputNames }, 1200);
    return (port) => this.pin(instanceId, port);
  }

  setInputs(inputs: Inputs): this {
    this.push({ type: 'setInputs', inputs }, DELAY.probe);
    return this;
  }

  clock(times = 1): this {
    for (let i = 0; i < times; i += 1) this.push({ type: 'clock' }, DELAY.clock);
    return this;
  }

  resetClock(): this {
    this.push({ type: 'resetClock' }, DELAY.probe);
    return this;
  }

  /** Replays the script, lays out the finished board and returns timed player actions. */
  build(): { actions: TimedAction<CircuitAction>[]; final: CircuitState; parts: number } {
    const raw = this.ops;
    let state = starterState(this.levelId);
    raw.forEach((op, i) => {
      if (op.kind !== 'action') return;
      state = reduceCircuit(state, op.action);
      if (state.error) throw new Error(`${this.levelId} 演示脚本第 ${i + 1} 步出错：${state.error}`);
    });
    const finalCircuit = state.circuit;
    const layout = layeredLayout(finalCircuit, fullLibrary(state));

    // Parts that were packaged away sit in a small grid where their chip ends up.
    const packs = raw.flatMap((op) => (op.kind === 'action' && op.action.type === 'package' ? [op.action] : []));
    const where = (id: string): Point => {
      if (layout[id]) return layout[id];
      const pack = packs.find((p) => p.nodeIds.includes(id));
      const anchor = pack ? layout[pack.instanceId] ?? { x: 400, y: 200 } : { x: 400, y: 200 };
      const k = pack ? pack.nodeIds.indexOf(id) : 0;
      return { x: anchor.x - 110 + (k % 2) * 220, y: anchor.y - 60 + Math.floor(k / 2) * 130 };
    };

    const fixed = starterState(this.levelId).circuit.nodes.map((n) => n.id);
    const prelude: { action: CircuitAction; caption: string; weight: number }[] = [
      { action: { type: 'reset' }, caption: '从空白电路板开始。', weight: 500 },
      { action: { type: 'arrange', positions: Object.fromEntries(fixed.map((id) => [id, where(id)])) }, caption: '先把输入、输出端摆到两侧，中间留出搭电路的空间。', weight: 900 },
    ];
    const body = raw.map((op) => {
      if (op.kind === 'pause') return op;
      const a = op.action;
      const action: CircuitAction = a.type === 'addNode' ? { ...a, position: where(a.id) } : a;
      return { ...op, action };
    });
    const tail: typeof prelude = packs.length
      ? [{ action: { type: 'arrange', positions: Object.fromEntries(finalCircuit.nodes.map((n) => [n.id, where(n.id)])) }, caption: '把芯片摆整齐，电路就搭完了。', weight: 900 }]
      : [];

    const items: { action: CircuitAction; caption: string; weight: number }[] = [];
    let carry = 0;
    for (const op of [...prelude, ...body, ...tail]) {
      if ('kind' in op && op.kind === 'pause') {
        carry += op.ms;
        continue;
      }
      const it = op as { action: CircuitAction; caption: string; weight: number };
      items.push({ ...it, weight: it.weight + carry });
      carry = 0;
    }
    const total = items.reduce((s, it) => s + it.weight, 0);
    const scale = total > MAX_TOTAL ? MAX_TOTAL / total : total < MIN_TOTAL ? MIN_TOTAL / total : 1;
    const actions = items.map((it) => ({ action: it.action, delayMs: Math.max(90, Math.round(it.weight * scale)), caption: it.caption }));
    return { actions, final: state, parts: partCount(finalCircuit) };
  }
}

export function totalDuration(actions: readonly TimedAction<unknown>[]): number {
  return actions.reduce((s, a) => s + a.delayMs, 0);
}
