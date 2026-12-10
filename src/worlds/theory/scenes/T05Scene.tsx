import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, GlowLine, InstancedCells, Label, Packet, PulseRing, glowColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { MOD, letter, ringBase, trueD, type T05Action, type T05State } from '../levels/T05.runtime.ts';

const R = 3.6;
const CENTER: V3 = [-0.6, 0, 0];

function tickPos(v: number, radius = R, y = 0.1): V3 {
  // 0 at twelve o'clock, increasing clockwise when seen from above.
  const a = (v / MOD) * Math.PI * 2;
  return [CENTER[0] + Math.sin(a) * radius, y, CENTER[2] - Math.cos(a) * radius];
}

/** Modular arithmetic as a clock with n = 91 positions: every product wraps around the dial. */
export function T05Scene({ state, quality }: LevelViewProps<T05State, T05Action>) {
  const r = state.ring;
  const base = state.tab === 'keys' ? null : ringBase(state);
  const hand = useRef<THREE.Group>(null);
  const instant = quality === 'low' || prefersReducedMotion();
  const target = (r.value / MOD) * Math.PI * 2;

  useFrame((_, dt) => {
    const g = hand.current;
    if (!g) return;
    const want = -target;
    let diff = want - g.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    g.rotation.y += instant ? diff : diff * (1 - Math.exp(-dt * 8));
  });

  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let v = 0; v < MOD; v += 1) {
      const major = v % 10 === 0;
      const on = v === r.value && state.tab !== 'keys';
      const was = v === r.prev && state.tab !== 'keys';
      const color = on ? COLORS.gold : was ? COLORS.cyan : major ? COLORS.ink2 : COLORS.bit0;
      out.push({ position: tickPos(v, R, on ? 0.2 : 0.06), scale: [0.13, on ? 0.4 : major ? 0.16 : 0.1, major || on ? 0.34 : 0.22], color });
    }
    return out;
  }, [r.value, r.prev, state.tab]);

  const exp = state.tab === 'enc' ? state.e : state.tab === 'dec' ? trueD(state.e) : null;
  const headline =
    state.tab === 'keys'
      ? `n = ${7} × ${13} = 91 格的表盘`
      : base === null
        ? '先在“生成密钥”里把 n 和 e 算对'
        : `${base}^${r.k} mod 91 = ${r.value}`;
  const wrap = r.raw !== null && r.raw >= MOD ? `${r.raw} = ${Math.floor(r.raw / MOD)} × 91 + ${r.value}：绕了 ${Math.floor(r.raw / MOD)} 圈` : r.raw !== null ? `${r.raw} 没满一圈` : null;
  const reached = exp !== null && r.k === exp;

  return (
    <group>
      <DieFloor size={36} color={COLORS.world.theory} />
      <InstancedCells cells={cells} size={1} emissive={0.6} />
      {Array.from({ length: 10 }, (_, i) => (
        <Label key={i} position={tickPos(i * 10, R + 0.6, 0.1)} size="sm" tone="dim">
          {i * 10}
        </Label>
      ))}
      <group ref={hand} position={CENTER}>
        <mesh position={[0, 0.16, -R * 0.45]}>
          <boxGeometry args={[0.07, 0.07, R * 0.9]} />
          <meshBasicMaterial color={glowColor(COLORS.gold, 1.6)} toneMapped={false} />
        </mesh>
      </group>
      <mesh position={[CENTER[0], 0.16, CENTER[2]]}>
        <cylinderGeometry args={[0.18, 0.18, 0.12, 24]} />
        <meshBasicMaterial color={glowColor(COLORS.gold, 1.4)} toneMapped={false} />
      </mesh>
      <GlowLine
        points={Array.from({ length: 65 }, (_, i) => {
          const a = (i / 64) * Math.PI * 2;
          return [CENTER[0] + Math.sin(a) * (R - 0.35), 0.03, CENTER[2] - Math.cos(a) * (R - 0.35)] as V3;
        })}
        color={COLORS.world.theory}
        width={1}
        intensity={0.2}
        opacity={0.5}
      />
      {state.tab !== 'keys' && r.prev !== null ? <Packet from={tickPos(r.prev, R, 0.3)} to={tickPos(r.value, R, 0.3)} trigger={state.tick} color={COLORS.cyan} duration={0.6} arc={1.2} /> : null}
      {reached ? <PulseRing position={tickPos(r.value, R, 0.05)} color={COLORS.green} radius={0.5} trigger={state.tick} /> : null}
      <Label position={[CENTER[0], 1.3, CENTER[2]]} tone={reached ? 'green' : 'gold'} size="lg">
        {headline}
      </Label>
      {state.tab !== 'keys' && base !== null ? (
        <Label position={[CENTER[0], 0.6, CENTER[2] + 0.9]} tone="dim" size="sm">
          {wrap ?? `从 1 出发；目标指数 ${exp ?? '?'}`}
          {state.tab === 'dec' && reached ? `，对应字母 ${letter(r.value)}` : ''}
        </Label>
      ) : null}
    </group>
  );
}
