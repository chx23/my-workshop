import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, GlowLine, Label, type V3 } from '../../../platform/three/primitives.tsx';
import { edgeKey, evaluateMlpPoint } from '../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { N03_CANONICAL_EDGES } from '../levels/neuralLevels.ts';
import { ROLE_ZH, edgeMask, n03Params, type N03Action, type N03LevelState } from '../levels/N03.runtime.ts';
import { Surface3D, mixRgb, rgb } from './Surface3D.tsx';

const S = 5;
const OX = -1.2;
const toWorld = (x1: number, x2: number, y = 0): V3 => [OX + (x1 - 0.5) * S, y, (0.5 - x2) * S];
const fromWorld = (x: number, z: number): [number, number] => [(x - OX) / S + 0.5, 0.5 - z / S];
const H = 2.4;

const NODE: Readonly<Record<string, V3>> = {
  x0: [-10.5, 0.8, 1.4],
  x1: [-10.5, 0.8, -1.4],
  h0: [-8, 2.2, 1.4],
  h1: [-8, 2.2, -1.4],
  y0: [-5.6, 3.4, 0],
};
const NODE_ZH: Readonly<Record<string, string>> = { x0: 'x₁', x1: 'x₂', h0: 'h₁', h1: 'h₂', y0: 'y' };

export function N03Scene({ state, dispatch, autoPlaying, quality }: LevelViewProps<N03LevelState, N03Action>) {
  const params = n03Params(state);
  const mask = useMemo(() => edgeMask(state), [state]);
  const deps = `${state.hidden.join()}|${state.output}|${[...mask].sort().join()}`;
  const points = LOGIC_GATE_DATASETS.XOR.points;
  // where each hidden unit's pre-activation crosses 0 on the floor: its "cut"
  const cuts = [0, 1].map((h) => {
    const w = params.wIn[h].map((v, i) => (mask.has(edgeKey(`x${i}`, `h${h}`)) ? v : 0));
    const b = params.bHidden[h];
    const seg: V3[] = [];
    if (Math.abs(w[1]) > 1e-6) {
      for (const x1 of [-0.25, 1.25]) {
        const x2 = -(w[0] * x1 + b) / w[1];
        if (x2 >= -0.6 && x2 <= 1.6) seg.push(toWorld(x1, x2, 0.03));
      }
    }
    return seg;
  });
  const lo = rgb(COLORS.bit0);
  const hi = rgb(COLORS.world.ai);
  return (
    <group>
      <DieFloor size={44} y={-0.4} color={COLORS.world.ai} />
      <Surface3D
        deps={deps}
        res={quality === 'low' ? 22 : 40}
        x={[toWorld(-0.25, 0)[0], toWorld(1.25, 0)[0]]}
        z={[toWorld(0, 1.25)[2], toWorld(0, -0.25)[2]]}
        height={(x, z) => evaluateMlpPoint(params, fromWorld(x, z), 'sigmoid', mask).prediction * H}
        color={(y) => mixRgb(lo, hi, y / H)}
        opacity={0.78}
        wire
      />
      {cuts.map((seg, h) => (seg.length === 2 ? <GlowLine key={h} points={seg} color={h === 0 ? COLORS.cyan : COLORS.gold} width={2.5} dashed /> : null))}
      {points.map((p, i) => {
        const out = evaluateMlpPoint(params, p.input, 'sigmoid', mask).prediction;
        const ok = (out >= 0.5 ? 1 : 0) === p.target;
        const pos = toWorld(p.input[0], p.input[1], p.target * H + 0.25);
        return (
          <group key={i}>
            <mesh position={pos}>
              <sphereGeometry args={[0.26, 22, 22]} />
              <meshStandardMaterial color={p.target ? COLORS.gold : COLORS.bit0} emissive={p.target ? COLORS.gold : COLORS.ink3} emissiveIntensity={0.7} />
            </mesh>
            <Label position={[pos[0], pos[1] + 0.55, pos[2]]} size="sm" tone={ok ? 'green' : 'coral'}>
              <span className="mono">
                ({p.input[0]},{p.input[1]}) {out.toFixed(2)}
              </span>
            </Label>
          </group>
        );
      })}
      {/* the network */}
      {N03_CANONICAL_EDGES.map((e) => {
        const on = mask.has(edgeKey(e.source, e.target));
        const a = NODE[e.source];
        const b = NODE[e.target];
        const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        return (
          <group key={`${e.source}${e.target}`}>
            <GlowLine points={[a, b]} color={on ? COLORS.cyan : COLORS.ink3} width={on ? 3 : 1.5} dashed={!on} opacity={on ? 1 : 0.6} />
            <mesh
              position={mid}
              onClick={(ev) => {
                ev.stopPropagation();
                if (!autoPlaying) dispatch({ type: 'toggleEdge', source: e.source, target: e.target });
              }}
              onPointerOver={() => (document.body.style.cursor = 'pointer')}
              onPointerOut={() => (document.body.style.cursor = '')}
            >
              <sphereGeometry args={[0.14, 12, 12]} />
              <meshBasicMaterial color={on ? COLORS.cyan : COLORS.coral} transparent opacity={on ? 0.35 : 0.8} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      {Object.entries(NODE).map(([id, p]) => (
        <group key={id}>
          <mesh position={p}>
            <sphereGeometry args={[0.32, 24, 24]} />
            <meshStandardMaterial color={id[0] === 'h' ? (id === 'h0' ? COLORS.cyan : COLORS.gold) : id === 'y0' ? COLORS.world.ai : COLORS.ink3} emissive={id === 'y0' ? COLORS.world.ai : COLORS.ink3} emissiveIntensity={0.5} />
          </mesh>
          <Label position={[p[0], p[1] + 0.8, p[2]]} size="sm" tone={id === 'y0' ? 'accent' : 'default'}>
            {NODE_ZH[id]}
            {id === 'h0' ? `：${ROLE_ZH[state.hidden[0]]}` : id === 'h1' ? `：${ROLE_ZH[state.hidden[1]]}` : id === 'y0' ? `：${ROLE_ZH[state.output]}` : ''}
          </Label>
        </group>
      ))}
    </group>
  );
}
