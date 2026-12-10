import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, GlowLine, Label, type V3 } from '../../../platform/three/primitives.tsx';
import { evaluateMpGate } from '../levels/neuralLevels.ts';
import { N01_GATE_ZH, type N01Action, type N01LevelState } from '../levels/N01.runtime.ts';
import { Surface3D, mixRgb, rgb } from './Surface3D.tsx';

/** Input (x₁, x₂) ∈ [0,1]² is laid out on the floor: x₁ to the right, x₂ away from the camera. */
const S = 4;
const toWorld = (x1: number, x2: number, y = 0): V3 => [(x1 - 0.5) * S - 2.2, y, (0.5 - x2) * S];

export function N01Scene({ state, quality }: LevelViewProps<N01LevelState, N01Action>) {
  const gate = state.activeGate;
  const p = state.params[gate];
  const res = evaluateMpGate(gate, p);
  const zMax = 2.4;
  // where the plane z = w·x + b crosses 0 inside the shown square
  const seg: V3[] = [];
  const lo = -0.25;
  const hi = 1.25;
  const edges: [number, number, number, number][] = [
    [lo, lo, hi, lo],
    [hi, lo, hi, hi],
    [hi, hi, lo, hi],
    [lo, hi, lo, lo],
  ];
  for (const [ax, ay, bx, by] of edges) {
    const za = p.w1 * ax + p.w2 * ay + p.b;
    const zb = p.w1 * bx + p.w2 * by + p.b;
    if ((za <= 0 && zb > 0) || (za > 0 && zb <= 0)) {
      const t = za / (za - zb);
      seg.push(toWorld(ax + (bx - ax) * t, ay + (by - ay) * t, 0.04));
    }
  }
  const on = rgb(COLORS.cyan);
  const off = rgb(COLORS.coral);
  const base = rgb(COLORS.bit0);
  return (
    <group>
      <DieFloor size={40} y={-2.8} color={COLORS.world.ai} />
      <Surface3D
        deps={`${p.w1},${p.w2},${p.b}`}
        res={quality === 'low' ? 12 : 24}
        x={[toWorld(lo, 0)[0], toWorld(hi, 0)[0]]}
        z={[toWorld(0, hi)[2], toWorld(0, lo)[2]]}
        height={(x, z) => {
          const x1 = (x + 2.2) / S + 0.5;
          const x2 = 0.5 - z / S;
          return Math.max(-zMax, Math.min(zMax, (p.w1 * x1 + p.w2 * x2 + p.b) * 0.9));
        }}
        color={(y) => (y >= 0 ? mixRgb(base, on, 0.4 + y / 4) : mixRgb(base, off, 0.4 - y / 4))}
        opacity={0.55}
        wire
      />
      {seg.length === 2 ? <GlowLine points={seg} color={COLORS.gold} width={3} /> : null}
      {res.rows.map((r, i) => {
        const pos = toWorld(r.x1, r.x2, 0.35);
        return (
          <group key={i}>
            <mesh position={pos}>
              <sphereGeometry args={[0.32, 24, 24]} />
              <meshStandardMaterial color={r.target ? COLORS.gold : COLORS.bit0} emissive={r.target ? COLORS.gold : COLORS.ink3} emissiveIntensity={r.target ? 0.8 : 0.3} />
            </mesh>
            <mesh position={[pos[0], 0.03, pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.45, 0.56, 36]} />
              <meshBasicMaterial color={r.correct ? COLORS.green : COLORS.coral} toneMapped={false} />
            </mesh>
            <Label position={[pos[0], 1.1, pos[2]]} size="sm" tone={r.correct ? 'green' : 'coral'}>
              <span className="mono">
                ({r.x1},{r.x2}) 要 {r.target}，出 {r.predicted}
              </span>
            </Label>
          </group>
        );
      })}
      <Label position={[toWorld(0.5, 1.4)[0], 2.0, toWorld(0.5, 1.4)[2]]} size="lg" tone={res.passed ? 'green' : gate === 'XOR' ? 'coral' : 'accent'}>
        {N01_GATE_ZH[gate]}：分对 {res.correctCount} / 4
      </Label>
      <Label position={[toWorld(1.35, 0)[0], 0.2, toWorld(1.35, 0)[2]]} size="sm" tone="dim">
        x₁
      </Label>
      <Label position={[toWorld(0, 1.35)[0], 0.2, toWorld(0, 1.35)[2]]} size="sm" tone="dim">
        x₂
      </Label>
    </group>
  );
}
