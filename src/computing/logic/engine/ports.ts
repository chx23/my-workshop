import type { CircuitNode, ComponentLibrary, GateType, NodeType, Port } from './contracts.ts';

export const GATE_TYPES: readonly GateType[] = [
  'NAND',
  'NOT',
  'AND',
  'OR',
  'XOR',
  'XNOR',
  'CONST',
  'SPLIT',
  'JOIN',
  'DFF',
  'ROM',
  'RAM',
];

const makePort = (id: string, bits: number, label = id): Port => ({ id, label, bits });

export function getPorts(
  node: CircuitNode,
  library: ComponentLibrary = {}
): { inputs: Port[]; outputs: Port[] } {
  const bits = node.bits ?? 1;
  if (node.type === 'COMPONENT') {
    const definition = library[node.componentKey ?? ''];
    if (!definition) {
      throw new Error(`组件依赖缺失：${node.componentKey ?? node.label}`);
    }
    return { inputs: definition.inputs, outputs: definition.outputs };
  }
  if (node.type === 'INPUT' || node.type === 'CONST') {
    return { inputs: [], outputs: [makePort('out', bits)] };
  }
  if (node.type === 'OUTPUT') {
    return { inputs: [makePort('in', bits)], outputs: [] };
  }
  if (node.type === 'DFF') {
    return { inputs: [makePort('d', bits), makePort('rst', 1)], outputs: [makePort('q', bits)] };
  }
  if (node.type === 'ROM') {
    return { inputs: [makePort('addr', 8)], outputs: [makePort('q', 16)] };
  }
  if (node.type === 'RAM') {
    return {
      inputs: [makePort('addr', 8), makePort('d', 8), makePort('we', 1), makePort('rst', 1)],
      outputs: [makePort('q', 8)],
    };
  }
  if (node.type === 'SPLIT') {
    return {
      inputs: [makePort('in', bits)],
      outputs: Array.from({ length: bits }, (_, i) =>
        makePort(`out${i}`, 1, i === 0 ? 'b0 (LSB)' : `b${i}`)
      ),
    };
  }
  if (node.type === 'JOIN') {
    return {
      inputs: Array.from({ length: bits }, (_, i) =>
        makePort(`in${i}`, 1, i === 0 ? 'b0 (LSB)' : `b${i}`)
      ),
      outputs: [makePort('out', bits)],
    };
  }
  return {
    inputs: node.type === 'NOT' ? [makePort('a', bits)] : [makePort('a', bits), makePort('b', bits)],
    outputs: [makePort('out', bits)],
  };
}

export function portIds(type: NodeType, bits = 1): { inputs: string[]; outputs: string[] } {
  const typed = getPorts({ id: '', type, label: '', position: { x: 0, y: 0 }, bits });
  return {
    inputs: typed.inputs.map((port) => port.id),
    outputs: typed.outputs.map((port) => port.id),
  };
}

export function nodeDisplayName(node: CircuitNode): string {
  return node.alias?.trim() ? `${node.alias.trim()} (${node.label})` : node.label;
}
