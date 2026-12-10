import type { ThreeEvent } from '@react-three/fiber';
import { useMemo } from 'react';
import type { ResolvedQuality } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, FlowPath, InstancedCells, Label, PulseRing, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import type { Circuit, CircuitNode, ComponentLibrary, Port, Signal } from '../engine/contracts.ts';
import { flattenGraph } from '../engine/netlist.ts';
import { getPorts } from '../engine/ports.ts';
import { nodeBox, PORT_GAP, showValue, signalTone } from '../ui/GateNode.tsx';
import { GATE_LABEL } from '../ui/GateGlyph.tsx';

/*
 * "立体芯片视图": the board from the 2D editor extruded onto a die. Signals flow toward the
 * camera: the editor's x axis (inputs → outputs) becomes depth, its y axis becomes width,
 * so the portrait stage frames the whole circuit. Wires glow gold while they carry a 1.
 */

const LOGIC = COLORS.world.logic;
const FIT_W = 5.8;
const FIT_D = 11;
const MAX_SCALE = 0.012;
/** Width may stretch more than depth: editor columns are wide, rows are short. */
const MAX_WIDE = 0.015;
const HEAD = 26;
const WIRE_Y = 0.05;
const MAX_LABELS = 38;

export interface ChipSceneProps {
  readonly circuit: Circuit;
  readonly library: ComponentLibrary;
  readonly ports: Readonly<Record<string, Signal>> | null;
  readonly selection: readonly string[];
  readonly onSelect?: (id: string) => void;
  readonly wrong: readonly string[];
  readonly expected?: Readonly<Record<string, number>>;
  readonly cone: ReadonlySet<string>;
  readonly chips: readonly { readonly name: string; readonly mine: boolean }[];
  readonly memory?: readonly Signal[] | null;
  readonly quality: ResolvedQuality;
  readonly tick: number;
  readonly status?: string;
}

interface Placed {
  readonly node: CircuitNode;
  readonly ports: { inputs: Port[]; outputs: Port[] };
  readonly centre: V3;
  readonly size: V3;
  readonly inAt: Record<string, V3>;
  readonly outAt: Record<string, V3>;
}

function chipHeight(n: CircuitNode): number {
  if (n.type === 'COMPONENT') return 0.5;
  if (n.type === 'DFF' || n.type === 'RAM' || n.type === 'ROM') return 0.42;
  if (n.type === 'INPUT') return 0.7;
  if (n.type === 'OUTPUT') return 0.34;
  return 0.26;
}

function usePlacement(circuit: Circuit, library: ComponentLibrary) {
  return useMemo(() => {
    const boxes = circuit.nodes.map((n) => {
      let ports: { inputs: Port[]; outputs: Port[] };
      try {
        ports = getPorts(n, library);
      } catch {
        ports = { inputs: [], outputs: [] };
      }
      return { n, ports, box: nodeBox(n, ports) };
    });
    if (boxes.length === 0) return { placed: [] as Placed[] };
    const minX = Math.min(...boxes.map((b) => b.n.position.x));
    const maxX = Math.max(...boxes.map((b) => b.n.position.x + b.box.width));
    const minY = Math.min(...boxes.map((b) => b.n.position.y));
    const maxY = Math.max(...boxes.map((b) => b.n.position.y + b.box.height));
    const sd = Math.min(MAX_SCALE, FIT_D / Math.max(1, maxX - minX));
    const sw = Math.min(MAX_WIDE, FIT_W / Math.max(1, maxY - minY));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const to3 = (x: number, y: number, h: number): V3 => [(y - cy) * sw, h, (x - cx) * sd];
    const placed: Placed[] = boxes.map(({ n, ports, box }) => {
      const h = chipHeight(n);
      const inAt: Record<string, V3> = {};
      const outAt: Record<string, V3> = {};
      ports.inputs.forEach((p, i) => (inAt[p.id] = to3(n.position.x, n.position.y + HEAD + 10 + i * PORT_GAP, WIRE_Y)));
      ports.outputs.forEach((p, i) => (outAt[p.id] = to3(n.position.x + box.width, n.position.y + HEAD + 10 + i * PORT_GAP, WIRE_Y)));
      const c = to3(n.position.x + box.width / 2, n.position.y + box.height / 2, h / 2);
      const sx = Math.max(0.22, box.height * sw * 0.9);
      const sz = Math.max(0.3, box.width * sd * 0.92);
      return { node: n, ports, centre: c, size: [sx, h, sz] as V3, inAt, outAt };
    });
    return { placed };
  }, [circuit, library]);
}

function wirePoints(a: V3, b: V3): V3[] {
  const zm = b[2] > a[2] ? (a[2] + b[2]) / 2 : a[2] + 0.18;
  const pts: V3[] = [a, [a[0], WIRE_Y, zm], [b[0], WIRE_Y, zm]];
  if (b[2] <= a[2]) pts.push([b[0], WIRE_Y, b[2] - 0.18]);
  pts.push(b);
  // Drop zero-length segments so the tube geometry stays clean.
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]) > 1e-4);
}

function gateCount(node: CircuitNode, library: ComponentLibrary): number {
  const def = node.componentKey ? library[node.componentKey] : undefined;
  if (!def) return 0;
  try {
    return flattenGraph(def.graph, library).nodes.filter((f) => !['INPUT', 'OUTPUT', 'SPLIT', 'JOIN', 'CONST'].includes(f.node.type)).length;
  } catch {
    return 0;
  }
}

function chipColour(n: CircuitNode, tone: 'hi' | 'lo' | 'x'): string {
  if (n.type === 'INPUT' || n.type === 'OUTPUT') return tone === 'hi' ? COLORS.gold : lerpColor(COLORS.bit0, LOGIC, 0.25);
  if (n.type === 'COMPONENT') return LOGIC;
  if (n.type === 'DFF' || n.type === 'RAM' || n.type === 'ROM') return lerpColor(LOGIC, COLORS.ink, 0.35);
  return tone === 'hi' ? lerpColor(COLORS.ink2, COLORS.gold, 0.55) : COLORS.ink3;
}

function MemoryGrid({ at, size, words, highlight, colour }: { at: V3; size: V3; words: readonly Signal[]; highlight: number | null; colour: string }) {
  const cells = useMemo<CellSpec[]>(() => {
    const cell = Math.min(size[0], size[2]) / 17;
    const out: CellSpec[] = [];
    for (let i = 0; i < 256; i += 1) {
      const w = words[i];
      const on = typeof w === 'number' && w !== 0;
      const hot = i === highlight;
      out.push({
        position: [at[0] + ((i % 16) - 7.5) * cell, at[1] + size[1] / 2 + (hot ? 0.08 : 0.02), at[2] + (Math.floor(i / 16) - 7.5) * cell],
        scale: [1, hot ? 3 : on ? 1.6 : 0.5, 1],
        color: hot ? COLORS.gold : on ? colour : '#151a3e',
      });
    }
    return out;
  }, [at, size, words, highlight, colour]);
  return <InstancedCells cells={cells} size={Math.min(size[0], size[2]) / 19} emissive={0.9} />;
}

function ChipStack({ chips }: { chips: ChipSceneProps['chips'] }) {
  if (chips.length === 0) return null;
  const base: V3 = [FIT_W / 2 - 0.2, 0, -FIT_D / 2 - 1.3];
  const shown = chips.slice(-7);
  return (
    <group>
      {shown.map((c, i) => (
        <ChipBlock key={c.name + i} position={[base[0], 0.09 + i * 0.2, base[2]]} size={[1.1, 0.16, 0.8]} color={c.mine ? LOGIC : COLORS.ink3} glow={c.mine ? 0.45 : 0.15} />
      ))}
      <Label position={[base[0], 0.35 + shown.length * 0.2, base[2]]} tone="accent" size="sm">
        你的芯片 {chips.length}
      </Label>
      <Label position={[base[0] - 1.6, 0.05, base[2]]} tone="dim" size="sm">
        {shown[shown.length - 1].name}
      </Label>
    </group>
  );
}

export function ChipScene(props: ChipSceneProps) {
  const { circuit, library, ports, selection, onSelect, wrong, cone, quality, tick } = props;
  const { placed } = usePlacement(circuit, library);
  const byId = useMemo(() => new Map(placed.map((p) => [p.node.id, p])), [placed]);
  const value = (node: string, port: string): Signal | undefined => ports?.[`${node}:${port}`];

  const wires = useMemo(
    () =>
      circuit.wires.flatMap((w) => {
        const a = byId.get(w.source)?.outAt[w.sourceHandle];
        const b = byId.get(w.target)?.inAt[w.targetHandle];
        if (!a || !b) return [];
        const bits = byId.get(w.source)!.ports.outputs.find((p) => p.id === w.sourceHandle)?.bits ?? 1;
        return [{ id: w.id, points: wirePoints(a, b), bits, source: w.source, handle: w.sourceHandle }];
      }),
    [circuit.wires, byId]
  );

  const labelBudget = { left: MAX_LABELS };
  const labelled = (n: CircuitNode) => {
    const always = n.type === 'INPUT' || n.type === 'OUTPUT' || n.type === 'COMPONENT' || n.type === 'ROM' || n.type === 'RAM' || n.type === 'DFF';
    const ok = always || placed.length <= 24;
    if (ok && labelBudget.left > 0) {
      labelBudget.left -= 1;
      return true;
    }
    return false;
  };
  const romAddr = (() => {
    const w = circuit.wires.find((x) => x.target === 'program' && x.targetHandle === 'addr');
    const v = w ? value(w.source, w.sourceHandle) : undefined;
    return typeof v === 'number' ? v : null;
  })();
  const dffCount = placed.filter((p) => p.node.type === 'DFF').length;

  return (
    <group>
      <DieFloor size={34} color={LOGIC} />
      <ChipBlock position={[0, -0.03, 0]} size={[FIT_W + 1.4, 0.06, FIT_D + 1.4]} color={COLORS.oxide2} opacity={0.9} />
      <Label position={[-1.2, 0.05, -FIT_D / 2 - 0.9]} tone="dim" size="sm">
        输入从这里进
      </Label>
      <Label position={[0, 0.05, FIT_D / 2 + 0.9]} tone="dim" size="sm">
        输出朝向你
      </Label>

      {wires.map((w) => {
        const v = value(w.source, w.handle);
        const bad = cone.has(w.id);
        const tone = signalTone(v);
        const colour = bad ? COLORS.coral : tone === 'hi' ? COLORS.gold : tone === 'x' ? COLORS.violet : COLORS.ink3;
        const active = bad || tone === 'hi';
        return (
          <FlowPath
            key={w.id}
            points={w.points}
            color={colour}
            active={active}
            radius={w.bits > 1 ? 0.05 : 0.03}
            speed={1.3}
            packets={active && quality === 'high' ? 2 : active ? 1 : 0}
          />
        );
      })}

      {placed.map((p) => {
        const n = p.node;
        const mainPort = n.type === 'OUTPUT' ? undefined : p.ports.outputs[0]?.id;
        const arriving = n.type === 'OUTPUT' ? circuit.wires.find((w) => w.target === n.id) : undefined;
        const v = arriving ? value(arriving.source, arriving.sourceHandle) : mainPort ? value(n.id, mainPort) : undefined;
        const tone = signalTone(v);
        const isWrong = wrong.includes(n.id);
        const isSel = selection.includes(n.id);
        const colour = isWrong ? COLORS.coral : isSel ? COLORS.cyan : chipColour(n, tone);
        const glow = isWrong || isSel ? 1 : tone === 'hi' ? 0.7 : n.type === 'COMPONENT' ? 0.35 : 0.12;
        const bits = n.type === 'OUTPUT' ? p.ports.inputs[0]?.bits ?? 1 : p.ports.outputs[0]?.bits ?? 1;
        const click = onSelect
          ? (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onSelect(n.id);
            }
          : undefined;
        const top: V3 = [p.centre[0], p.size[1] + 0.32, p.centre[2]];
        let text: string | null = null;
        if (n.type === 'OUTPUT' && !arriving) text = `${n.id} 还没接线`;
        else if (n.type === 'INPUT') text = `${n.id} = ${showValue(v, bits)}`;
        else if (n.type === 'OUTPUT') text = isWrong && props.expected?.[n.id] !== undefined ? `${n.id} = ${showValue(v, bits)}，应为 ${props.expected[n.id]}` : `${n.id} = ${showValue(v, bits)}`;
        else if (n.type === 'COMPONENT') {
          const g = gateCount(n, library);
          text = `${n.alias ?? n.label}${g ? `（${g} 门）` : ''}`;
        } else text = n.alias ?? GATE_LABEL[n.type] ?? n.type;
        return (
          <group key={n.id}>
            <ChipBlock position={p.centre} size={p.size} color={colour} glow={glow} onClick={click} />
            {n.type === 'RAM' && props.memory ? <MemoryGrid at={p.centre} size={p.size} words={props.memory} highlight={null} colour={COLORS.gold} /> : null}
            {n.type === 'ROM' ? <MemoryGrid at={p.centre} size={p.size} words={n.words ?? []} highlight={romAddr} colour={COLORS.cyan} /> : null}
            {n.type === 'DFF' && dffCount <= 8 && tick > 0 ? <PulseRing position={[p.centre[0], 0.04, p.centre[2]]} color={LOGIC} radius={Math.max(p.size[0], p.size[2])} trigger={tick} /> : null}
            {text && labelled(n) ? (
              <Label position={top} tone={isWrong ? 'coral' : isSel ? 'cyan' : n.type === 'OUTPUT' && tone === 'hi' ? 'gold' : n.type === 'INPUT' || n.type === 'OUTPUT' ? 'default' : 'dim'} size="sm" onClick={onSelect ? () => onSelect(n.id) : undefined}>
                {text}
              </Label>
            ) : null}
          </group>
        );
      })}

      <ChipStack chips={props.chips} />
      {props.status ? (
        <Label position={[FIT_W / 2 + 0.6, 0.05, FIT_D / 2 + 0.4]} tone="accent" size="md">
          {props.status}
        </Label>
      ) : null}
    </group>
  );
}
