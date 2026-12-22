import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import type { loadAdder, MazeFrame, PixelWrite, Direction } from '../../worlds/registry.ts';
import type { Snapshot } from './search.ts';
import { Display, Motherboard, Housing, Plate, Ink } from './ConsoleBody.tsx';
import { pixelAt } from './pixels.ts';
import { COLORS, FlowPath, InstancedCells, Label, type V3 } from '../three/primitives.tsx';
import { Parts, GOLD, STEEL } from '../map/Hardware.tsx';
import { stageBridge } from '../three/stageBridge.ts';

export type Probe = ReturnType<Awaited<ReturnType<typeof loadAdder>>['probe']>;
export const hex = (n: number) => '0x' + n.toString(16).toUpperCase().padStart(3, '0');
const height = (d: number) => -d * 2.45;
/** Taken apart in the hall: the boards rise out of the case, the innermost lowest. */
const LIFTED = 1.5;

/** `depth` −1 is the hall: the boards below the case are inside it until it is taken apart. */
function Layer({ index, depth, open, children }: { index: number; depth: number; open: boolean; children: ReactNode }) {
  const ref = useRef<T.Group>(null);
  const hall = depth < 0;
  const x = depth > index ? 19 : 0;
  const y = hall ? (open ? (5 - index) * LIFTED : index ? -0.3 : 0) : height(index);
  const initial = useRef<V3>([x, y, 0]);
  useFrame((_, dt) => {
    const g = ref.current!;
    const rate = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-Math.min(0.06, dt) * 10);
    g.position.y += (y - g.position.y) * rate;
    g.position.x += (x - g.position.x) * rate;
    g.rotation.z = -0.23 * Math.sin((g.position.x * Math.PI) / 19);
    g.visible = hall ? index === 0 || open || g.position.y > 0.12 : g.position.x < 18.97 && g.position.y >= height(depth) - 5.8;
  });
  return (
    <group ref={ref} position={initial.current}>
      {children}
    </group>
  );
}
function Pins({ width }: { width: number }) {
  const pads = useMemo(() => {
    const out: Parameters<typeof Parts>[0]['parts'] = [];
    for (let i = 0; i < 16; i++)
      for (const s of [-1, 1]) out.push([[((i - 7.5) * width) / 17, 0.215, s * 1.22], [width / 29, 0.09, 0.55], i % 4 === 0 ? GOLD : STEEL]);
    return out;
  }, [width]);
  return <Parts parts={pads} />;
}
function RegisterBank({ write, phase, next }: { write: PixelWrite; phase: number; next: () => void }) {
  const current = write.phases[phase];
  const regs = current.regs.slice(0, 8);
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta < 5) next();
      }}
    >
      {regs.map((register, i) => {
        const x = ((i % 4) - 1.5) * 2.72,
          z = i < 4 ? -1.69 : 1.69;
        return (
          <group key={i} position={[x, 0, z]}>
            <Pins width={2.35} />
            <Plate size={[2.44, 0.45, 2.16]} p={[0, 0.34, 0]} color={i < 2 ? '#216878' : '#252f41'} />
            <InstancedCells
              size={1}
              emissive={3}
              cells={Array.from({ length: 16 }, (_, bit) => ({
                position: [((bit % 8) - 3.5) * 0.252, 0.606, bit < 8 ? -0.43 : -0.13] as V3,
                scale: [0.19, 0.088, 0.19] as V3,
                color: register & (1 << (15 - bit)) ? COLORS.cyan : COLORS.bit0,
              }))}
            />
            <Label position={[0, 0.65, 0.56]} tone={i < 2 ? 'gold' : 'default'}>
              <span className="mono">
                R{i}　{hex(register)}
              </span>
            </Label>
          </group>
        );
      })}
      <FlowPath
        points={[
          [-5.4, 0.2, 0],
          [5.4, 0.2, 0],
        ]}
        radius={0.05}
        active={phase === 2}
        color={COLORS.gold}
      />
      <Label position={[0, 0.66, 3.39]} tone="cyan">
        {['取指', '译码', '执行'][phase]}　PC {hex(current.pc)}
      </Label>
    </group>
  );
}
function Tree({ write, into }: { write: PixelWrite; into: () => void }) {
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta < 5) into();
      }}
    >
      <Plate size={[4.7, 0.6, 1.58]} p={[0, 1.33, -2]} color="#306079" />
      <Label position={[0, 1.66, -2]} tone="gold" size="lg">
        {write.ast[0]} ( )
      </Label>
      {write.ast.slice(1).map((arg, i) => {
        const x = (i - 1) * 3.61;
        return (
          <group key={i}>
            <Plate size={[3.12, 0.48, 1.7]} p={[x, 0.5, 1.1]} color="#2b445d" />
            <Label position={[x, 0.87, 1.1]} tone="cyan">
              {arg} = {[write.x, write.y, write.after][i]}
            </Label>
            <FlowPath
              points={[
                [x, 0.55, 1.1],
                [x, 0.77, -0.31],
                [0, 1.33, -2],
              ]}
              active
              color={COLORS.gold}
            />
            <FlowPath
              points={[
                [x, 0.5, 1.1],
                [x, 0.18, 2.7],
                [0, 0.26, 3.11],
              ]}
              active
              color={COLORS.cyan}
            />
          </group>
        );
      })}
      <Label position={[0, 0.36, 3.11]}>
        {hex(write.pc)}　{write.asm}
      </Label>
    </group>
  );
}
function Gates({ probe, toggle }: { probe: Probe; toggle: () => void }) {
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta < 5) toggle();
      }}
    >
      {probe.stages.map((stage, i) => {
        const x = (1.5 - i) * 3.06;
        return (
          <group position={[x, 0, 0]} key={i}>
            <Pins width={2.46} />
            <Plate size={[2.5, 0.56, 2.29]} p={[0, 0.38, 0]} color="#394a60" />
            <Ink p={[0, 0.674, -0.53]} text={'ADD   ' + (i * 4 + 3) + '–' + 4 * i} w={2.16} />
            <Label position={[0, 0.94, -1.97]}>
              {stage.a} + {stage.b} + {stage.cin}
            </Label>
            <Label position={[0, 0.78, 0.08]} tone="gold">
              Sum {stage.sum}
            </Label>
            <InstancedCells
              size={1}
              cells={Array.from({ length: 4 }, (_, b) => ({
                position: [(b - 1.5) * 0.48, 0.73, 0.72] as V3,
                scale: [0.34, 0.11, 0.23] as V3,
                color: stage.sum & (8 >> b) ? COLORS.cyan : COLORS.bit0,
              }))}
              emissive={3}
            />
            <FlowPath
              points={[
                [0, 0.45, 1],
                [0, 0.27, 2.29],
                [i === 3 ? -1.5 : -3.06, 0.27, 2.29],
                [i === 3 ? -1.5 : -3.06, 0.43, 1],
              ]}
              color={stage.cout ? COLORS.gold : COLORS.ink3}
              active={!!stage.cout}
              radius={0.036}
            />
            <Label position={[-0.83, 0.38, 2.7]} tone={stage.cout ? 'gold' : 'dim'}>
              Cout {stage.cout}
            </Label>
          </group>
        );
      })}
    </group>
  );
}
/** The working view of one layer. The hall has its own camera (exhibits/Rig.tsx). */
export function viewFor(depth: number, focus: number) {
  const level = Math.max(0, depth);
  const [px, , pz] = pixelAt(focus, 0);
  const target: V3 = [
    depth === 1 ? px * 0.38 : depth === 2 ? px * 0.17 : 0,
    height(level) + (level < 2 ? 0.69 : 0.56),
    depth === 1 ? pz * 0.38 : depth === 2 ? pz * 0.17 : 0,
  ];
  const offset: V3 =
    depth === 0
      ? [0.42, 16, 5.5]
      : depth === 1
        ? [0, 10.88, 1.1]
        : depth === 2
          ? [-1.55, 11.28, 5.72]
          : depth === 3
            ? [1.2, 13, 7.1]
            : depth === 4
              ? [-1.8, 11, 8.1]
              : [0, 12, 10];
  const position: V3 = [target[0] + offset[0], target[1] + offset[1], target[2] + offset[2]];
  return { target, position };
}
export interface InteriorProps {
  frame: MazeFrame;
  focus: number;
  colors: readonly string[];
  depth: number;
  open: boolean;
  /** Turned away from the visitor: nothing on it can be worked. */
  away?: boolean;
  phase: number;
  probe?: Probe;
  search?: Snapshot;
  pick: (i: number) => void;
  move: (d: Direction) => void;
  take: () => void;
  dir: Direction | null;
  inspect: () => void;
  back: () => void;
  step: () => void;
  toggle: () => void;
}
export function Interior(props: InteriorProps) {
  const { depth, frame, focus, colors, search, probe, phase, open, away = false } = props;
  const write = frame.last[focus];
  const level = Math.max(depth, 0);
  const signal = useMemo(() => {
    const [x, , z] = pixelAt(focus, 0);
    const top = height(Math.max(1, level)) + 0.25;
    return [
      [x, top, z],
      [x, top, 3.52],
      [3.86, top, 3.52],
      [3.86, top - 2.38, 3.52],
      [1.65, top - 2.38, 3.52],
    ] as V3[];
  }, [level, focus]);
  return (
    <group onDoubleClick={(e) => e.stopPropagation()}>
      {level >= 1 && level < 5 && write && <FlowPath points={signal} active speed={1.25} radius={0.024} color={COLORS.gold} />}
      <Layer index={0} depth={depth} open={open}>
        <Housing active={level === 0 && !away} move={props.move} dir={props.dir} take={props.take} inspect={props.inspect} reset={props.back} />
        <group position={[0, 0.94, 0]}>
          <Display frame={frame} colors={colors} focus={focus} memory={false} pick={level === 0 && !away ? props.pick : undefined} search={search} />
        </group>
      </Layer>
      <Layer index={1} depth={depth} open={open}>
        <Motherboard />
        <Plate p={[0, 0.22, 0]} size={[7.18, 0.33, 7.18]} color={COLORS.oxide} />
        <group position={[0, 0.4, 0]}>
          <Display frame={frame} colors={colors} focus={focus} memory={false} pick={level === 1 ? props.pick : undefined} />
        </group>
        {depth === 1 && (
          <Label position={pixelAt(focus + (focus > 31 ? -32 : 32), 0.89)} tone="gold">
            ({focus % 16}, {focus >> 4})
          </Label>
        )}
      </Layer>
      <Layer index={2} depth={depth} open={open}>
        <Motherboard />
        <group position={[0, 0.19, 0]}>
          <Display frame={frame} colors={colors} focus={focus} memory pick={level === 2 ? props.pick : undefined} />
        </group>
        {depth === 2 && (
          <Label position={pixelAt(focus + (focus > 31 ? -32 : 32), 1.58)} tone="cyan">
            {hex(0xf00 + focus)}
          </Label>
        )}
      </Layer>
      {[3, 4, 5].map((i) => (
        <Layer key={i} index={i} depth={depth} open={open}>
          {(level >= i - 1 || open) && <Motherboard />}
          {write &&
            depth === i &&
            (i === 3 ? (
              <RegisterBank phase={phase} write={write} next={props.step} />
            ) : i === 4 ? (
              <Tree write={write} into={props.inspect} />
            ) : probe ? (
              <Gates probe={probe} toggle={props.toggle} />
            ) : null)}
        </Layer>
      ))}
    </group>
  );
}
