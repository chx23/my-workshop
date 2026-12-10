import type { Circuit, CircuitGraph, CircuitNode, ComponentDefinition, ComponentLibrary, Port, Wire } from './contracts.ts';
import { validateCircuit, validateLibrary } from './model.ts';
import { getPorts } from './ports.ts';

/**
 * Deterministic "package these gates into a chip" transform (same idea as
 * `encapsulateSelection`, but every id comes from the caller so a reducer stays pure and an
 * auto-solve script replays identically).
 *
 * Interface rules:
 * - one chip input per distinct outside source feeding the selection (in wire order);
 * - one chip output per selected output port that is wired outside, or not wired at all.
 */
export interface PackageRequest {
  readonly nodeIds: readonly string[];
  readonly name: string;
  /** Library key of the new definition, e.g. `mine-fa@1`. */
  readonly key: string;
  /** Node id of the chip instance that replaces the selection. */
  readonly instanceId: string;
  readonly inputNames?: readonly string[];
  readonly outputNames?: readonly string[];
}

export interface PackageResult {
  readonly circuit: Circuit;
  readonly definition: ComponentDefinition;
  readonly library: ComponentLibrary;
}

const PORT_ID = /^[A-Za-z_][A-Za-z0-9_]*$/;

function portName(requested: string | undefined, fallback: string, used: Set<string>): string {
  let id = requested && PORT_ID.test(requested) ? requested : fallback;
  while (used.has(id)) id = `${id}_`;
  used.add(id);
  return id;
}

export function packageSelection(circuit: Circuit, library: ComponentLibrary, req: PackageRequest): PackageResult {
  const name = req.name.trim();
  if (!name || name.length > 60) throw new Error('芯片名称需要 1 至 60 个字符。');
  if (library[req.key]) throw new Error('这个芯片名已经用过了，换一个名字。');
  if (circuit.nodes.some((n) => n.id === req.instanceId)) throw new Error('芯片实例 ID 重复。');
  const chosen = new Set(req.nodeIds);
  const selected = circuit.nodes.filter((n) => chosen.has(n.id));
  if (selected.length === 0) throw new Error('先选中要封装的元件。');
  if (selected.some((n) => n.type === 'INPUT' || n.type === 'OUTPUT' || n.id === 'program')) {
    throw new Error('输入、输出端和固定 ROM 不能封装进芯片。');
  }

  const incoming = circuit.wires.filter((w) => !chosen.has(w.source) && chosen.has(w.target));
  const outgoing = circuit.wires.filter((w) => chosen.has(w.source) && !chosen.has(w.target));
  const internal = circuit.wires.filter((w) => chosen.has(w.source) && chosen.has(w.target));
  const used = new Set(selected.map((n) => n.id));
  const byId = new Map(circuit.nodes.map((n) => [n.id, n]));

  const inputs: { port: Port; source: string }[] = [];
  for (const w of incoming) {
    const source = `${w.source}:${w.sourceHandle}`;
    if (inputs.some((i) => i.source === source)) continue;
    const port = getPorts(byId.get(w.source)!, library).outputs.find((p) => p.id === w.sourceHandle)!;
    const id = portName(req.inputNames?.[inputs.length], `in${inputs.length}`, used);
    inputs.push({ port: { id, label: id, bits: port.bits }, source });
  }

  const outputs: { port: Port; source: string; node: string; handle: string }[] = [];
  for (const node of selected) {
    for (const p of getPorts(node, library).outputs) {
      const source = `${node.id}:${p.id}`;
      const wiredOut = outgoing.some((w) => w.source === node.id && w.sourceHandle === p.id);
      const wiredIn = internal.some((w) => w.source === node.id && w.sourceHandle === p.id);
      if (!wiredOut && wiredIn) continue;
      const id = portName(req.outputNames?.[outputs.length], `out${outputs.length}`, used);
      outputs.push({ port: { id, label: id, bits: p.bits }, source, node: node.id, handle: p.id });
    }
  }
  if (outputs.length === 0) throw new Error('选中的元件没有任何输出可以引出。');

  const xs = selected.map((n) => n.position.x);
  const ys = selected.map((n) => n.position.y);
  const left = Math.min(...xs) - 220;
  const right = Math.max(...xs) + 220;
  const top = Math.min(...ys);
  const boundary: CircuitNode[] = [
    ...inputs.map((i, k) => ({ id: i.port.id, type: 'INPUT' as const, label: i.port.id, bits: i.port.bits, position: { x: left, y: top + k * 130 } })),
    ...outputs.map((o, k) => ({ id: o.port.id, type: 'OUTPUT' as const, label: o.port.id, bits: o.port.bits, position: { x: right, y: top + k * 130 } })),
  ];
  const inner: Wire[] = [
    ...internal,
    ...incoming.map((w, k) => ({
      id: `${req.instanceId}-in-${k}`,
      source: inputs.find((i) => i.source === `${w.source}:${w.sourceHandle}`)!.port.id,
      sourceHandle: 'out',
      target: w.target,
      targetHandle: w.targetHandle,
    })),
    ...outputs.map((o, k) => ({ id: `${req.instanceId}-out-${k}`, source: o.node, sourceHandle: o.handle, target: o.port.id, targetHandle: 'in' })),
  ];
  const graph: CircuitGraph = { nodes: [...selected.map((n) => ({ ...n })), ...boundary], wires: inner };
  const [id, versionText] = req.key.split('@');
  const definition: ComponentDefinition = {
    id,
    version: Number(versionText) || 1,
    name,
    inputs: inputs.map((i) => i.port),
    outputs: outputs.map((o) => o.port),
    graph,
    dependencies: [...new Set(selected.filter((n) => n.type === 'COMPONENT').map((n) => n.componentKey!))].sort(),
    sourceLevel: circuit.levelId,
  };
  const nextLibrary = { ...library, [req.key]: definition };
  const libError = validateLibrary(nextLibrary)[0];
  if (libError) throw new Error(libError);

  const instance: CircuitNode = {
    id: req.instanceId,
    type: 'COMPONENT',
    label: name,
    componentKey: req.key,
    position: { x: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), y: Math.round(ys.reduce((a, b) => a + b, 0) / ys.length) },
  };
  const next: Circuit = {
    ...circuit,
    revision: circuit.revision + 1,
    nodes: [...circuit.nodes.filter((n) => !chosen.has(n.id)), instance],
    wires: [
      ...circuit.wires.filter((w) => !chosen.has(w.source) && !chosen.has(w.target)),
      // One outside wire per distinct source; fan-out now happens inside the chip.
      ...incoming
        .filter((w, k) => incoming.findIndex((o) => o.source === w.source && o.sourceHandle === w.sourceHandle) === k)
        .map((w) => ({ ...w, target: req.instanceId, targetHandle: inputs.find((i) => i.source === `${w.source}:${w.sourceHandle}`)!.port.id })),
      ...outgoing.map((w) => ({ ...w, source: req.instanceId, sourceHandle: outputs.find((o) => o.source === `${w.source}:${w.sourceHandle}`)!.port.id })),
    ],
  };
  const error = validateCircuit(next, nextLibrary)[0];
  if (error) throw new Error(error);
  return { circuit: next, definition, library: nextLibrary };
}
