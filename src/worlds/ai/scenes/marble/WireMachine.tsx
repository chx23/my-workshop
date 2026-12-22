import type { ThreeEvent } from '@react-three/fiber';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Knob, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { usePatchCable } from '../../../../platform/three/useBenchDrag.ts';
import { edgeKey, evaluateMlp } from '../../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../../engine/datasets.ts';
import { HIDDEN_ROLES, OUTPUT_ROLES, ROLE_ZH, edgeMask, n03Params, type N03Action, type N03LevelState } from '../../levels/N03.runtime.ts';
import { N03_CANONICAL_EDGES } from '../../levels/neuralLevels.ts';
import { Tag, textWidth } from '../observatory/parts.tsx';
import { Cable } from '../observatory/Cable.tsx';
import { STATIONS } from './layout.ts';

/** Third act: two neurons side by side, a third that listens to both, and the leads between them. */
const X0 = STATIONS[2];
const NODE: Record<string, V3> = { x0: [-7.5, 0, -1.7], x1: [-7.5, 0, 2.5], h0: [-4.0, 0, -1.7], h1: [-4.0, 0, 2.5], y0: [-0.75, 0, 0.4] };
const TALL = 0.42;
const SOCKETS: Record<string, V3> = {
  'x0>': [-7.0, TALL, -1.7], 'x1>': [-7.0, TALL, 2.5],
  '>h0<x0': [-4.95, TALL, -2.0], '>h0<x1': [-4.95, TALL, -1.4],
  '>h1<x0': [-4.95, TALL, 2.2], '>h1<x1': [-4.95, TALL, 2.8],
  'h0>': [-3.05, TALL, -1.7], 'h1>': [-3.05, TALL, 2.5],
  '>y0<h0': [-1.55, TALL, 0.1], '>y0<h1': [-1.55, TALL, 0.7],
};
const inOf = (from: string, to: string) => SOCKETS[`>${to}<${from}`];
const world = (p: V3): V3 => [p[0] + X0, p[1], p[2]];

export function WireMachine({ state, live, dispatch }: { state: N03LevelState; live: boolean; dispatch: (a: N03Action) => void }) {
  const mask = edgeMask(state);
  const ev = evaluateMlp(n03Params(state), LOGIC_GATE_DATASETS.XOR.points, 'sigmoid', mask);
  const { plug, wire } = usePatchCable<{ point: V3; to: string }>(live);
  const pull = (from: string) => (e: ThreeEvent<PointerEvent>) => {
    const targets = N03_CANONICAL_EDGES.filter((x) => x.source === from && !mask.has(edgeKey(from, x.target))).map((x) => ({ point: world(inOf(from, x.target)), to: x.target }));
    plug(e, world(SOCKETS[`${from}>`]), targets, 1.3, (t) => dispatch({ type: 'toggleEdge', source: from, target: t.to }));
  };
  const toggle = (source: string, target: string) => {
    sfx('relay');
    dispatch({ type: 'toggleEdge', source, target });
  };
  const missing = N03_CANONICAL_EDGES.length - mask.size;
  return (
    <group>
      {(['x0', 'x1'] as const).map((id, i) => (
        <group key={id} position={[...NODE[id]]}>
          <mesh material={material('brass')} position={[0, 0.16, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.52, 0.6, 0.32, 40]} />
          </mesh>
          <mesh material={material('ceramic', '#efe4cf')} position={[0, 0.35, 0]}>
            <cylinderGeometry args={[0.42, 0.42, 0.08, 40]} />
          </mesh>
          <Engraving text={i ? 'x₂' : 'x₁'} height={0.5} weight={750} color="#20140a" position={[0, 0.4, 0]} rotation={[-Math.PI / 2, 0, 0]} />
        </group>
      ))}
      {([0, 1] as const).map((i) => (
        <Neuron key={i} at={NODE[`h${i}`]} name={i ? '第二刀' : '第一刀'} options={HIDDEN_ROLES.map((r) => ROLE_ZH[r])} value={HIDDEN_ROLES.indexOf(state.hidden[i])} live={live} sweep={[-2.36, 2.36]} onPick={(k) => dispatch({ type: 'setHidden', index: i, role: HIDDEN_ROLES[k] })} />
      ))}
      <Neuron at={NODE.y0} name="合起来" options={OUTPUT_ROLES.map((r) => ROLE_ZH[r])} value={OUTPUT_ROLES.indexOf(state.output)} live={live} sweep={[-0.85, 0.85]} onPick={(k) => dispatch({ type: 'setOutput', role: OUTPUT_ROLES[k] })} />
      {N03_CANONICAL_EDGES.map((e) => {
        const on = mask.has(edgeKey(e.source, e.target));
        return <Cable key={`${e.source}${e.target}`} from={SOCKETS[`${e.source}>`]} to={inOf(e.source, e.target)} tone={on ? 'plus' : 'ghost'} radius={on ? 0.07 : 0.03} sag={on ? 0.55 : 0.2} onPress={live ? () => toggle(e.source, e.target) : undefined} />;
      })}
      {Object.entries(SOCKETS).map(([k, p]) => (
        <Socket key={k} at={p} live={live && k.endsWith('>')} onPull={k.endsWith('>') ? pull(k.slice(0, -1)) : undefined} />
      ))}
      {wire ? <Cable from={[wire.source[0] - X0, wire.source[1], wire.source[2]]} to={[wire.tip[0] - X0, wire.tip[1], wire.tip[2]]} tone="plus" radius={0.07} /> : null}
      <GlassDisplay
        position={[-4.2, 1.35, -4.0]}
        rotation={[-0.2, 0.06, 0]}
        width={3.6}
        height={1.35}
        lines={[
          { text: '同一道异或', size: 0.33, color: '#cdb98c' },
          { text: `分对 ${ev.correctCount} / 4`, size: 0.5, color: ev.correctCount === 4 ? '#a9e08a' : '#ffc766' },
          { text: missing ? `还有 ${missing} 根线没接` : `误差 ${ev.loss.toFixed(3)}`, size: 0.33, color: missing ? '#ff8f77' : '#cdb98c' },
        ]}
      />
    </group>
  );
}

/** A neuron is a housing with a selector: which cut it makes. */
function Neuron({ at, name, options, value, live, sweep, onPick }: { at: V3; name: string; options: readonly string[]; value: number; live: boolean; sweep: readonly [number, number]; onPick: (i: number) => void }) {
  const n = options.length;
  return (
    <group position={[...at]}>
      <mesh material={material('walnut', '#8d6d51')} position={[0, 0.17, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.08, 1.16, 0.34, 56]} />
      </mesh>
      <mesh material={material('blackSteel')} position={[0, 0.35, 0]}>
        <cylinderGeometry args={[1.0, 1.0, 0.04, 56]} />
      </mesh>
      <Knob position={[0, 0.36, 0]} radius={0.32} reach={0.92} steps={n} sweep={sweep} value={n > 1 ? value / (n - 1) : 0} disabled={!live} onChange={(v) => onPick(Math.round(v * (n - 1)))}>
        {options.map((o, i) => {
          const a = sweep[0] + ((sweep[1] - sweep[0]) * i) / (n - 1);
          return (
            <group key={o} position={[Math.sin(a) * 0.82, 0.2, -Math.cos(a) * 0.74]} rotation={[-0.8, 0, 0]}>
              <RoleTag text={o} on={i === value} live={live} onPick={() => onPick(i)} />
            </group>
          );
        })}
      </Knob>
      <Tag position={[0, 0.2, 1.3]} text={name} height={0.31} />
    </group>
  );
}

/** The words stand up past the edge of the dial, where the knob itself does not hear a click. */
function RoleTag({ text, on, live, onPick }: { text: string; on: boolean; live: boolean; onPick: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group
      {...handlers}
      onPointerDown={live ? (e: ThreeEvent<PointerEvent>) => e.stopPropagation() : undefined}
      onClick={
        live
          ? (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.delta > 6 || on) return;
              sfx('tick', { gain: 0.6 });
              onPick();
            }
          : undefined
      }
    >
      <Block mat="rubber" tint={on ? '#6b4a14' : hot ? '#2c3b4a' : '#17212b'} size={[textWidth(text, 0.33) + 0.12, 0.4, 0.05]} bevel={0.03} cast={false} />
      <Engraving text={text} height={0.33} weight={700} color={on ? '#ffe2a8' : hot ? '#e6d8b4' : '#b9ab8a'} glow={on} position={[0, 0, 0.03]} />
    </group>
  );
}

function Socket({ at, live, onPull }: { at: V3; live: boolean; onPull?: (e: ThreeEvent<PointerEvent>) => void }) {
  const { hot, handlers } = useHot(live, 'grab');
  return (
    <group position={[...at]}>
      <mesh material={material('brass', hot ? '#ffe0a0' : undefined)} castShadow>
        <sphereGeometry args={[0.15, 24, 16]} />
      </mesh>
      {onPull ? (
        <mesh visible={false} {...handlers} onPointerDown={live ? onPull : undefined}>
          <sphereGeometry args={[0.36, 12, 8]} />
        </mesh>
      ) : null}
    </group>
  );
}
