import type {
  BitWidthRejection,
  Circuit,
  CircuitDiagnostics,
  ComponentLibrary,
  UnconnectedInputPort,
} from './contracts.ts';
import { createId } from './id.ts';
import { connect, validateCircuit } from './model.ts';
import { getPorts, nodeDisplayName } from './ports.ts';

export type ConnectionAttemptResult =
  | { readonly ok: true; readonly nextCircuit: Circuit }
  | {
      readonly ok: false;
      readonly error: string;
      readonly bitWidthRejection?: BitWidthRejection;
    };

/**
 * Attempts a wire connection and returns structured bit-width mismatch diagnostics
 * whenever sourceBits !== targetBits so the UI can persist them in the Diagnostics panel.
 */
export function attemptConnection(
  circuit: Circuit,
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string,
  library: ComponentLibrary = {}
): ConnectionAttemptResult {
  const sourceNode = circuit.nodes.find((n) => n.id === source);
  const targetNode = circuit.nodes.find((n) => n.id === target);

  if (sourceNode && targetNode) {
    try {
      const fromPort = getPorts(sourceNode, library).outputs.find((p) => p.id === sourceHandle);
      const toPort = getPorts(targetNode, library).inputs.find((p) => p.id === targetHandle);
      if (fromPort && toPort && fromPort.bits !== toPort.bits) {
        const reason = `位宽不匹配：${nodeDisplayName(sourceNode)}.${fromPort.label} (${fromPort.bits}-bit) → ${nodeDisplayName(targetNode)}.${toPort.label} (${toPort.bits}-bit)`;
        const bitWidthRejection: BitWidthRejection = {
          id: createId('bw'),
          timestamp: Date.now(),
          sourceNodeId: sourceNode.id,
          sourceLabel: nodeDisplayName(sourceNode),
          sourceHandle: fromPort.id,
          sourceBits: fromPort.bits,
          targetNodeId: targetNode.id,
          targetLabel: nodeDisplayName(targetNode),
          targetHandle: toPort.id,
          targetBits: toPort.bits,
          reason,
        };
        return { ok: false, error: reason, bitWidthRejection };
      }
    } catch {
      // Fall through to standard validation error below.
    }
  }

  try {
    const nextCircuit = connect(circuit, source, sourceHandle, target, targetHandle, library);
    return { ok: true, nextCircuit };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export function recordBitWidthRejection(
  history: readonly BitWidthRejection[],
  rejection: BitWidthRejection,
  maxEntries = 16
): BitWidthRejection[] {
  return [rejection, ...history].slice(0, maxEntries);
}

/**
 * Lists every unconnected input port on the active circuit so students can immediately
 * locate dangling pins (which produce unknown 'X' signals in 3-valued logic).
 */
export function findUnconnectedInputPorts(
  circuit: Circuit,
  library: ComponentLibrary = {}
): UnconnectedInputPort[] {
  const driven = new Set(circuit.wires.map((w) => `${w.target}:${w.targetHandle}`));
  const unconnected: UnconnectedInputPort[] = [];

  for (const node of circuit.nodes) {
    let inputs;
    try {
      inputs = getPorts(node, library).inputs;
    } catch {
      continue;
    }
    for (const port of inputs) {
      if (!driven.has(`${node.id}:${port.id}`)) {
        unconnected.push({
          nodeId: node.id,
          nodeLabel: nodeDisplayName(node),
          nodeType: node.type,
          portId: port.id,
          portLabel: port.label,
          bits: port.bits,
        });
      }
    }
  }
  return unconnected;
}

export function analyzeCircuitDiagnostics(
  circuit: Circuit,
  library: ComponentLibrary = {},
  rejectedConnections: readonly BitWidthRejection[] = []
): CircuitDiagnostics {
  return {
    unconnectedInputs: findUnconnectedInputPorts(circuit, library),
    rejectedConnections: [...rejectedConnections],
    validationErrors: validateCircuit(circuit, library),
  };
}
