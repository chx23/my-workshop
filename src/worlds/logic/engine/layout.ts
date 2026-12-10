import ELK from 'elkjs/lib/elk.bundled.js';
import type { Circuit, ComponentLibrary, NodeType, Port } from './contracts.ts';
import { getPorts } from './ports.ts';

const elk = new ELK();

export function estimateNodeSize(kind: NodeType, ports: { inputs: Port[]; outputs: Port[] }) {
  const width = ['COMPONENT', 'DFF', 'ROM', 'RAM'].includes(kind) ? 186 : 136;
  const maxPorts = Math.max(ports.inputs.length, ports.outputs.length);
  const height = Math.max(108, 48 + maxPorts * 26);
  return { width, height };
}

/**
 * Runs ELK layered left-to-right auto-layout on a Circuit without mutating topology.
 * Pins INPUT nodes on the first layer and OUTPUT nodes on the last layer.
 */
export async function autoLayoutCircuit(
  circuit: Circuit,
  library: ComponentLibrary = {}
): Promise<Circuit> {
  if (circuit.nodes.length === 0) return circuit;

  const children = circuit.nodes.map((node) => {
    let ports = { inputs: [] as Port[], outputs: [] as Port[] };
    try {
      ports = getPorts(node, library);
    } catch {
      // keep default estimate if dependency missing
    }
    const { width, height } = estimateNodeSize(node.type, ports);
    const layerConstraint =
      node.type === 'INPUT' ? 'FIRST' : node.type === 'OUTPUT' ? 'LAST' : undefined;
    return {
      id: node.id,
      width,
      height,
      ...(layerConstraint
        ? { layoutOptions: { 'elk.layered.layering.layerConstraint': layerConstraint } }
        : {}),
    };
  });

  const edges = circuit.wires.map((w) => ({
    id: w.id,
    sources: [w.source],
    targets: [w.target],
  }));

  const laidOut = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '42',
      'elk.layered.spacing.nodeNodeBetweenLayers': '88',
      'elk.edgeRouting': 'ORTHOGONAL',
    },
    children,
    edges,
  });

  const positions = new Map<string, { x: number; y: number }>();
  for (const child of laidOut.children ?? []) {
    if (typeof child.x === 'number' && typeof child.y === 'number') {
      positions.set(child.id, { x: Math.round(child.x) + 40, y: Math.round(child.y) + 40 });
    }
  }

  return {
    ...circuit,
    nodes: circuit.nodes.map((node) => ({
      ...node,
      position: positions.get(node.id) ?? node.position,
    })),
  };
}
