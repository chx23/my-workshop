import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PatchBay } from './PatchBay.tsx';
import type { CircuitAction } from '../levels/circuitRuntime.ts';
import type { ResolvedQuality } from '../../../platform/contracts.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { Circuit, CircuitNode, ComponentLibrary, Port, Signal } from '../engine/contracts.ts';
import { flattenGraph } from '../engine/netlist.ts';
import { getPorts } from '../engine/ports.ts';
import { nodeBox, PORT_GAP, showValue, signalTone } from '../ui/GateNode.tsx';
import { GATE_LABEL } from '../ui/GateGlyph.tsx';
import { pinLeads, polylineLength, powerSchedule, type PinSpec, type TraceSpec } from './chipLayout.ts';
import { ChipPackage, PinField, TRACE_STATE, TraceNet, type ShowClock, type Tone } from './chipParts.tsx';

/*
 * "立体芯片视图": the board from the 2D editor built as a populated circuit board. Signals flow
 * toward the camera: the editor's x axis (inputs → outputs) becomes depth, its y axis becomes
 * width, so the portrait stage frames the whole circuit. Every node is a packaged part with
 * leads on its port edges and an etched name; wires are metal traces that glow gold with a
 * running pulse while they carry a 1. Clicking a part selects it and pushes the camera in.
 * On a pass, power spreads from the inputs along the traces and each part lights as it arrives
 * (the L13 CPU lights module by module and stays powered).
 */

const LOGIC = COLORS.world.logic;
const FIT_W = 5.8;
const FIT_D = 11;
const MAX_SCALE = 0.012;
/** Width may stretch more than depth: editor columns are wide, rows are short. */
const MAX_WIDE = 0.015;
const HEAD = 26;
/** Port points sit on the trace top, where the leads land. */
const WIRE_Y = 0.026;
/** Packages stand on their leads, a little above the board. */
const STANDOFF = 0.05;
const MAX_LABELS = 38;
const BOARD_HALF = FIT_W / 2 + 0.7;

/** Through-hole fixtures, edge plating and the copper lands under each lead. */
function BoardHardware({ pins, hot }: { pins: readonly PinSpec[]; hot: readonly boolean[] }) {
  const contacts = useMemo<CellSpec[]>(() => pins.map(({ to }, i) => ({
    position: [to[0], 0.018, to[2]],
    scale: [0.085, 0.036, 0.105],
    color: hot[i] ? COLORS.gold : COLORS.ink2,
  })), [pins, hot]);
  const fingers = useMemo<CellSpec[]>(() => {
    const pads: CellSpec[] = [];
    for (const side of [-1, 1]) for (let i = 0; i < 28; i++) {
      pads.push({ position: [side * (BOARD_HALF - 0.15), 0.012, (i - 13.5) * 0.39], scale: [0.28, 0.035, 0.11], color: COLORS.gold });
    }
    return pads;
  }, []);
  return (
    <group>
      <InstancedCells cells={contacts} size={1} emissive={0.18} />
      <InstancedCells cells={fingers} size={1} emissive={0.05} />
      <mesh position={[0, -0.12, 0]}>
        <boxGeometry args={[2 * BOARD_HALF, 0.13, FIT_D + 1.4]} />
        <meshStandardMaterial metalness={0.75} roughness={0.38} color={COLORS.gold} />
      </mesh>
      {[-1, 1].flatMap((i) => [-1, 1].map((j) => (
        <group key={i + ':' + j} position={[i * (BOARD_HALF - 0.28), 0.035, j * (FIT_D / 2 + 0.4)]}>
          <mesh>
            <cylinderGeometry args={[0.13, 0.16, 0.09, 6]} />
            <meshStandardMaterial metalness={0.84} roughness={0.27} color={COLORS.ink} />
          </mesh>
          <mesh position={[0, 0.046, 0]} rotation={[0, Math.PI / 4, 0]}>
            <boxGeometry args={[0.21, 0.01, 0.032]} />
            <meshStandardMaterial color={COLORS.wafer} />
          </mesh>
        </group>
      )))}
    </group>
  );
}

/** Pass-show pacing: how fast power runs along a trace and how long a part takes to wake. */
const SHOW_PACE = {
  flow: { speed: 5, pause: 0.12, hold: false },
  cpu: { speed: 3, pause: 0.4, hold: true },
} as const;
export type PassShow = keyof typeof SHOW_PACE;

export interface ChipSceneProps {
  readonly circuit: Circuit;
  readonly library: ComponentLibrary;
  readonly ports: Readonly<Record<string, Signal>> | null;
  readonly selection: readonly string[];
  readonly patch?: (action: CircuitAction) => void;
  readonly onSelect?: (id: string) => void;
  readonly wrong: readonly string[];
  readonly expected?: Readonly<Record<string, number>>;
  readonly cone: ReadonlySet<string>;
  readonly chips: readonly { readonly name: string; readonly mine: boolean }[];
  readonly memory?: readonly Signal[] | null;
  readonly quality: ResolvedQuality;
  readonly tick: number;
  readonly status?: string;
  /** Plays the pass show while set ('cpu' = module-by-module power-up that stays on). */
  readonly passShow?: PassShow | null;
}

export interface Placed {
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
  if (n.type === 'INPUT') return 0.5;
  if (n.type === 'OUTPUT') return 0.3;
  return 0.22;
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
      const c = to3(n.position.x + box.width / 2, n.position.y + box.height / 2, STANDOFF + h / 2);
      const sx = Math.max(0.22, box.height * sw * 0.9);
      // shorter than the editor box so the leads show between the package and its ports
      const sz = Math.max(0.26, box.width * sd * 0.78);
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

/** Package body: black epoxy for gates, a teal-tinted can for chips, slate for memories and pins. */
function bodyColour(n: CircuitNode): string {
  if (n.type === 'INPUT' || n.type === 'OUTPUT') return '#171b3a';
  if (n.type === 'COMPONENT') return '#0b1626';
  if (n.type === 'DFF' || n.type === 'RAM' || n.type === 'ROM') return '#12142c';
  return '#0b0c1c';
}

function etchName(n: CircuitNode): string {
  if (n.type === 'INPUT' || n.type === 'OUTPUT') return n.alias ?? n.id;
  if (n.type === 'COMPONENT') return n.alias ?? n.label ?? '芯片';
  if (n.type === 'DFF' || n.type === 'RAM' || n.type === 'ROM') return n.alias ?? n.type;
  return n.alias ?? GATE_LABEL[n.type] ?? n.type;
}

const isMajor = (n: CircuitNode) => n.type === 'COMPONENT' || n.type === 'RAM' || n.type === 'ROM';

function MemoryGrid({ at, size, words, highlight, colour }: { at: V3; size: V3; words: readonly Signal[]; highlight: number | null; colour: string }) {
  const cells = useMemo<CellSpec[]>(() => {
    const cell = Math.min(size[0], size[2]) / 17;
    const out: CellSpec[] = [];
    for (let i = 0; i < 256; i += 1) {
      const w = words[i];
      const on = typeof w === 'number' && w !== 0;
      const hot = i === highlight;
      out.push({
        position: [at[0] + ((i % 16) - 7.5) * cell, at[1] + size[1] / 2 + (hot ? 0.06 : 0.012), at[2] + (Math.floor(i / 16) - 7.5) * cell],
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
  const base: V3 = [FIT_W / 2 - 0.1, 0, -FIT_D / 2 - 0.7];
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

/** The first sweep waits for the platform's pass burst to clear; later sweeps repeat after a rest. */
const SHOW_DELAY = 0.7;
const SHOW_REST = 3.2;

/**
 * Shared pass-show clock: idle (−1) until `passShow` is set, then a power sweep that repeats
 * calmly while the result is up, so it is still there after the payoff card is closed. With
 * reduced motion it parks at the end state (everything powered, no fronts).
 */
function useShowClock(passShow: PassShow | null | undefined, total: number): ShowClock {
  const clock = useRef<ShowClock>({ t: -1, cycle: 0, hold: false });
  const playing = useRef(false);
  clock.current.hold = passShow ? SHOW_PACE[passShow].hold : false;
  useFrame((_, dt) => {
    const c = clock.current;
    if (!passShow) {
      playing.current = false;
      c.t = -1;
      c.cycle = 0;
      return;
    }
    if (stageBridge.motionReduced()) {
      c.t = total + 30;
      return;
    }
    if (!playing.current) {
      playing.current = true;
      c.t = -SHOW_DELAY;
      c.cycle = 0;
    }
    c.t += Math.min(dt, 0.05);
    if (c.t > total + SHOW_REST) {
      c.t = -0.01;
      c.cycle += 1;
    }
  });
  return clock.current;
}

export function ChipScene(props: ChipSceneProps) {
  const { circuit, library, ports, selection, onSelect, wrong, cone, tick, passShow } = props;
  const { placed } = usePlacement(circuit, library);
  const aspect = useThree(({ size }) => size.width / Math.max(1, size.height));
  // Pull a narrow workbench back into frame, letting wider views fill out the board.
  const scale = Math.min(1.07, Math.max(0.42, aspect * 1.44));
  const io = useMemo(() => {
    const rows = new Map<string, number>();
    for (const type of ['INPUT', 'OUTPUT']) {
      const pins = placed.filter((p) => p.node.type === type).sort((a, b) => a.centre[0] - b.centre[0]);
      const stagger = pins.length > 4 || pins.some((p, i) => i > 0 && p.centre[0] - pins[i-1].centre[0] < 0.88);
      if (stagger) pins.forEach((p, i) => rows.set(p.node.id, i % 2));
    }
    return rows;
  }, [placed]);
  const byId = useMemo(() => new Map(placed.map((p) => [p.node.id, p])), [placed]);
  const value = (node: string, port: string): Signal | undefined => ports?.[`${node}:${port}`];
  const pace = SHOW_PACE[passShow ?? 'flow'];

  const wires = useMemo(
    () =>
      circuit.wires.flatMap((w) => {
        const a = byId.get(w.source)?.outAt[w.sourceHandle];
        const b = byId.get(w.target)?.inAt[w.targetHandle];
        if (!a || !b) return [];
        const bits = byId.get(w.source)!.ports.outputs.find((p) => p.id === w.sourceHandle)?.bits ?? 1;
        const points = wirePoints(a, b);
        return [{ id: w.id, points, bits, source: w.source, target: w.target, handle: w.sourceHandle, length: polylineLength(points) }];
      }),
    [circuit.wires, byId]
  );

  // Pass show timing: when each part lights, and when each trace's power pulse leaves its source.
  const schedule = useMemo(() => {
    const fed = new Set(wires.map((w) => w.target));
    const sources = placed.filter((p) => p.node.type === 'INPUT' || p.node.type === 'CONST' || !fed.has(p.node.id)).map((p) => p.node.id);
    const edges = wires.map((w) => ({ source: w.source, target: w.target, travel: w.length / pace.speed }));
    const at = powerSchedule(
      placed.map((p) => p.node.id),
      sources,
      edges,
      pace.pause
    );
    const total = Math.max(0, ...at.values(), ...wires.map((w) => (at.get(w.source) ?? 0) + w.length / pace.speed));
    return { at, total };
  }, [placed, wires, pace]);
  const show = useShowClock(passShow, schedule.total);

  const traces = useMemo<TraceSpec[]>(
    () => wires.map((w) => ({ points: w.points, width: w.bits > 1 ? 0.085 : 0.05, start: schedule.at.get(w.source) ?? 0 })),
    [wires, schedule]
  );
  const traceStates = useMemo(
    () =>
      wires.map((w) => {
        if (cone.has(w.id)) return TRACE_STATE.bad;
        const tone = signalTone(value(w.source, w.handle));
        return tone === 'hi' ? TRACE_STATE.hi : tone === 'x' ? TRACE_STATE.x : TRACE_STATE.lo;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wires, ports, cone]
  );

  const pinData = useMemo(() => {
    const pins: PinSpec[] = [];
    const hot: boolean[] = [];
    const lift = STANDOFF + 0.035;
    for (const p of placed) {
      const ins = p.ports.inputs.map((port) => p.inAt[port.id]);
      const outs = p.ports.outputs.map((port) => p.outAt[port.id]);
      pins.push(...pinLeads(p.centre, p.size[2], ins, outs, lift));
      for (const port of p.ports.inputs) {
        const w = circuit.wires.find((x) => x.target === p.node.id && x.targetHandle === port.id);
        hot.push(w ? signalTone(ports?.[`${w.source}:${w.sourceHandle}`]) === 'hi' : false);
      }
      for (const port of p.ports.outputs) hot.push(signalTone(ports?.[`${p.node.id}:${port.id}`]) === 'hi');
    }
    return { pins, hot };
  }, [placed, circuit.wires, ports]);

  // L13: tell the player what the light show means.
  const [powerText, setPowerText] = useState<string | null>(null);
  useEffect(() => {
    if (passShow !== 'cpu') {
      setPowerText(null);
      return;
    }
    if (stageBridge.motionReduced()) {
      setPowerText('CPU 已上电');
      return;
    }
    setPowerText('CPU 正在逐个模块上电…');
    const id = window.setTimeout(() => setPowerText('CPU 已上电'), (SHOW_DELAY + schedule.total + 0.3) * 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passShow]);
  const unconnected = placed.filter((p) => p.node.type === 'OUTPUT' && !circuit.wires.some((w) => w.target === p.node.id)).length;
  const status = powerText ? (props.status ? `${powerText} · ${props.status}` : powerText) : props.status;

  const pick = (p: Placed) => () => {
    onSelect?.(p.node.id);
    sfx('press', { gain: 0.6 });
    const reach = Math.max(p.size[0], p.size[2]);
    useStageCamera.getState().focusPoint([p.centre[0] * scale, p.centre[1] * scale, p.centre[2] * scale], Math.min(9, Math.max(4.2, 3.4 + reach * 2.6)));
  };

  const labelBudget = { left: MAX_LABELS };
  const labelled = (n: CircuitNode) => {
    // plain gates carry their name etched on the package; only parts with values or big names get a tag
    if (selection.includes(n.id) || wrong.includes(n.id)) return true;
    const always = n.type === 'INPUT' || n.type === 'OUTPUT' || n.type === 'ROM' || n.type === 'RAM' || n.type === 'DFF';
    if (always && labelBudget.left > 0) {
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
      <group scale={scale}>
      <mesh position={[0, -0.035, 0]} receiveShadow>
        <boxGeometry args={[2 * BOARD_HALF, 0.07, FIT_D + 1.4]} />
        <meshPhysicalMaterial color={COLORS.oxide2} roughness={0.48} metalness={0.38} clearcoat={0.45} clearcoatRoughness={0.36} />
      </mesh>
      <BoardHardware pins={pinData.pins} hot={pinData.hot} />
      <Label position={[-1.2, 0.05, -FIT_D / 2 - 0.45]} tone="dim" size="sm">
        {props.patch ? '拖动金色输出到青色输入' : '输入从这里进'}
      </Label>
      <Label position={[0, 0.05, FIT_D / 2 + 0.9]} tone={status ? 'accent' : 'dim'} size="sm">
        {status ?? '输出朝向你'}{unconnected > 0 ? '，' + unconnected + ' 个输出待接线' : ''}
      </Label>

      <TraceNet traces={traces} states={traceStates} show={show} speed={pace.speed} />
      {props.patch && <PatchBay placed={placed} scale={scale} circuit={circuit} ports={ports} dispatch={props.patch} />}
      <PinField pins={pinData.pins} hot={pinData.hot} />

      {placed.map((p) => {
        const n = p.node;
        const mainPort = n.type === 'OUTPUT' ? undefined : p.ports.outputs[0]?.id;
        const arriving = n.type === 'OUTPUT' ? circuit.wires.find((w) => w.target === n.id) : undefined;
        const v = arriving ? value(arriving.source, arriving.sourceHandle) : mainPort ? value(n.id, mainPort) : undefined;
        const tone = signalTone(v);
        const isWrong = wrong.includes(n.id);
        const isSel = selection.includes(n.id);
        // only a real X (conflict / floating bus) etches violet; "no value yet" stays neutral
        const pkgTone: Tone = isWrong ? 'bad' : isSel ? 'sel' : tone === 'hi' ? 'hi' : n.type === 'COMPONENT' ? 'sel' : typeof v === 'string' ? 'x' : 'lo';
        const glow = isWrong || isSel ? 1.6 : tone === 'hi' ? 0.75 : n.type === 'COMPONENT' ? 0.35 : 0.1;
        const bits = n.type === 'OUTPUT' ? p.ports.inputs[0]?.bits ?? 1 : p.ports.outputs[0]?.bits ?? 1;
        const row = io.get(n.id);
        const top: V3 = [p.centre[0], p.centre[1] + p.size[1] / 2 + 0.3 + (row ? 0.78 : 0), p.centre[2]];
        let text: string | null = null;
        if (n.type === 'OUTPUT' && !arriving) text = `${n.id} 还没接线`;
        else if (n.type === 'INPUT') text = `${n.id} = ${showValue(v, bits)}`;
        else if (n.type === 'OUTPUT') text = isWrong && props.expected?.[n.id] !== undefined ? `${n.id} = ${showValue(v, bits)}，应为 ${props.expected[n.id]}` : `${n.id} = ${showValue(v, bits)}`;
        else if (n.type === 'COMPONENT') text = null; // name and gate count are etched on the package
        else text = n.alias ?? GATE_LABEL[n.type] ?? n.type;
        const full = text;
        if (row !== undefined && !isSel && !isWrong) {
          text = n.type === 'OUTPUT' && !arriving ? n.id : n.id + ' ' + showValue(v, bits);
        }
        const grid = (n.type === 'RAM' && props.memory) || n.type === 'ROM';
        const pad = n.type === 'INPUT' || n.type === 'OUTPUT';
        let sub: string | undefined;
        if (n.type === 'COMPONENT') {
          const g = gateCount(n, library);
          const kind = n.alias && n.label && n.alias !== n.label ? n.label : '';
          sub = [kind, g ? `${g} 门` : ''].filter(Boolean).join(' · ') || undefined;
        }
        return (
          <group key={n.id}>
            <ChipPackage
              centre={p.centre}
              size={p.size}
              body={bodyColour(n)}
              tone={pkgTone}
              glow={glow}
              etch={etchName(n)}
              etchSub={sub}
              showEtch={!grid && !pad}
              powerAt={schedule.at.get(n.id) ?? 0}
              major={isMajor(n)}
              ring={pad || isMajor(n)}
              show={show}
              onPick={pick(p)}
            />
            {n.type === 'RAM' && props.memory ? <MemoryGrid at={p.centre} size={p.size} words={props.memory} highlight={null} colour={COLORS.gold} /> : null}
            {n.type === 'ROM' ? <MemoryGrid at={p.centre} size={p.size} words={n.words ?? []} highlight={romAddr} colour={COLORS.cyan} /> : null}
            {n.type === 'DFF' && dffCount <= 8 && tick > 0 ? <PulseRing position={[p.centre[0], 0.04, p.centre[2]]} color={LOGIC} radius={Math.max(p.size[0], p.size[2])} trigger={tick} /> : null}
            {row === 1 ? (
              <mesh position={[top[0], top[1] - 0.55, top[2]]}>
                <cylinderGeometry args={[0.012, 0.012, 0.9, 6]} />
                <meshBasicMaterial color={isWrong ? COLORS.coral : COLORS.ink3} />
              </mesh>
            ) : null}
            {text && labelled(n) ? (
              <Label position={top} tone={isWrong ? 'coral' : isSel ? 'cyan' : n.type === 'OUTPUT' && tone === 'hi' ? 'gold' : n.type === 'INPUT' || n.type === 'OUTPUT' ? 'default' : 'dim'} size="sm" onClick={onSelect ? () => onSelect(n.id) : undefined}>
                <span title={full ?? undefined}>{text}</span>
              </Label>
            ) : null}
          </group>
        );
      })}

      <ChipStack chips={props.chips} />
      </group>
    </group>
  );
}
