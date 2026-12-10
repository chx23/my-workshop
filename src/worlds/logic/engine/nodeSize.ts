import type { NodeType, Port } from './contracts.ts';

/** Board footprint of a node, shared by the ELK layout and the lightweight arranger. */
export function estimateNodeSize(kind: NodeType, ports: { inputs: Port[]; outputs: Port[] }) {
  const width = ['COMPONENT', 'DFF', 'ROM', 'RAM'].includes(kind) ? 186 : 136;
  const maxPorts = Math.max(ports.inputs.length, ports.outputs.length);
  const height = Math.max(108, 48 + maxPorts * 26);
  return { width, height };
}
