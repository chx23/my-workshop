import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, ChipBlock, DieFloor, GlowLine, InstancedCells, Label, Packet, PulseRing, glowColor, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { DECIDERS } from '../engine/halting.ts';
import { diagonalFor, tableFor, verdictOf, type T03Action, type T03State } from '../levels/T03.runtime.ts';

const D_POS: [number, number, number] = [-4, 0, -0.4];
const Q_POS: [number, number, number] = [-0.8, 0, 0];
const MIRROR_Z = -2.4;
const R_POS: [number, number, number] = [2.3, 0, -0.4];
const CHART_POS: [number, number, number] = [5.3, 0.35, -1.2];
const STEP = 0.56;

/** A loop that never ends: a ring that keeps turning. */
function LoopRing({ spin }: { spin: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (spin && ref.current) ref.current.rotation.z -= dt * 2.4;
  });
  return (
    <mesh ref={ref} position={[0, 1.5, 0]}>
      <torusGeometry args={[0.75, 0.09, 12, 48, Math.PI * 1.7]} />
      <meshBasicMaterial color={glowColor(COLORS.coral, 1.8)} toneMapped={false} />
    </mesh>
  );
}

/** The textbook's diagonal: programs down the side, the encodings fed to them across the top. */
function DiagonalChart({ state }: { state: T03State }) {
  const d = DECIDERS[state.decider];
  const t = tableFor(d);
  const v = verdictOf(state);
  const n = t.programs.length;
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const isQ = i === n - 1 || j === n - 1;
        const hidden = (isQ && !v.built) || (i === n - 1 && j === n - 1 && !v.ran);
        const c = t.cells[i][j];
        const base = hidden ? COLORS.bit0 : c === 'halts' ? COLORS.green : c === 'loops' ? COLORS.coral : COLORS.ink3;
        const diag = i === j;
        out.push({
          position: [(j - (n - 1) / 2) * STEP, (n - 1 - i) * STEP + STEP / 2, diag ? 0.08 : 0],
          scale: [0.46, 0.46, diag ? 0.22 : 0.06],
          color: hidden ? base : lerpColor(base, COLORS.wafer, diag ? 0.15 : 0.55),
        });
        // D's prediction on the diagonal: a bead, green when right, coral when wrong.
        if (diag && !hidden) {
          const truth = c === 'halts' ? 1 : 0;
          out.push({
            position: [(j - (n - 1) / 2) * STEP, (n - 1 - i) * STEP + STEP / 2, 0.28],
            scale: [0.16, 0.16, 0.16],
            color: t.predictions[i] === truth ? COLORS.green : COLORS.coral,
          });
        }
      }
    }
    return out;
  }, [t, v.built, v.ran, n]);
  return (
    <group position={CHART_POS} rotation={[0, -0.42, 0]}>
      <InstancedCells cells={cells} size={1} emissive={0.55} />
      {t.programs.map((p, i) => (
        <Label key={p.id} position={[-((n - 1) / 2) * STEP - 0.62, (n - 1 - i) * STEP + STEP / 2, 0]} size="sm" tone={i === n - 1 ? 'gold' : 'dim'}>
          <span className="mono">{i === n - 1 ? 'new' : p.id}</span>
        </Label>
      ))}
      <Label position={[0, n * STEP + 0.3, 0]} size="sm" tone="dim">
        行：程序　列：喂给它的编码
      </Label>
    </group>
  );
}

export function T03Scene({ state, quality }: LevelViewProps<T03State, T03Action>) {
  const d = DECIDERS[state.decider];
  const v = verdictOf(state);
  const diag = diagonalFor(d);
  const really = diag.actual.verdict === 'halts';
  const spin = quality === 'high' && !prefersReducedMotion();

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.theory} />

      {/* the decider */}
      <group position={D_POS}>
        <ChipBlock position={[0, 0.8, 0]} size={[2.1, 1.6, 1.3]} color={COLORS.cyan} glow={v.ran ? 0.8 : 0.35} />
        <Label position={[0, 2.05, 0]} tone="cyan" size="md">
          halting = {d.name}
        </Label>
        <Label position={[0, 0.8, 0.75]} tone={v.ran ? 'gold' : 'dim'} size="lg">
          {v.ran ? `回答 ${diag.says}：${diag.says ? '会停' : '不停'}` : '回答 ?'}
        </Label>
      </group>

      {/* new_halting and its reflection: the program is fed its own encoding */}
      {v.built ? (
        <>
          <ChipBlock position={[Q_POS[0], 1.25, Q_POS[2]]} size={[1.7, 2.5, 0.45]} color={COLORS.gold} glow={0.55} />
          <Label position={[Q_POS[0], 2.85, 0.2]} tone="gold" size="md">
            new_halting
          </Label>
          <Label position={[Q_POS[0], 1.3, 0.35]} size="sm">
            <span className="mono">
              X = halting(Y);
              <br />
              while X not 0 do;
              <br />
              end;
            </span>
          </Label>
          <ChipBlock position={[Q_POS[0], 1.25, 2 * MIRROR_Z - Q_POS[2]]} size={[1.7, 2.5, 0.45]} color={COLORS.gold} glow={0.2} opacity={0.4} />
          <Label position={[Q_POS[0], 3.05, 2 * MIRROR_Z]} tone="dim" size="sm">
            输入 Y：它自己的编码
          </Label>
          <Packet from={[Q_POS[0], 1.8, 2 * MIRROR_Z]} to={[D_POS[0] + 0.6, 1.4, D_POS[2]]} trigger={state.tick} color={COLORS.gold} duration={1.1} />
        </>
      ) : (
        <Label position={[Q_POS[0], 1.4, 0]} tone="dim" size="md">
          先造出 new_halting
        </Label>
      )}

      {/* the mirror */}
      <mesh position={[Q_POS[0], 1.9, MIRROR_Z]}>
        <planeGeometry args={[3.2, 3.8]} />
        <meshStandardMaterial color={COLORS.oxide2} metalness={0.9} roughness={0.15} transparent opacity={0.28} />
      </mesh>
      <GlowLine
        points={[
          [Q_POS[0] - 1.6, 0, MIRROR_Z],
          [Q_POS[0] - 1.6, 3.8, MIRROR_Z],
          [Q_POS[0] + 1.6, 3.8, MIRROR_Z],
          [Q_POS[0] + 1.6, 0, MIRROR_Z],
        ]}
        color={COLORS.world.theory}
        width={1.5}
        intensity={0.4}
      />

      {/* what really happens */}
      <group position={R_POS}>
        {v.ran ? (
          really ? (
            <>
              <ChipBlock position={[0, 0.5, 0]} size={[1.4, 1, 1.2]} color={COLORS.green} glow={1} />
              <Label position={[0, 1.4, 0]} tone="green" size="md">
                停机了
              </Label>
            </>
          ) : (
            <>
              <LoopRing spin={spin} />
              <Label position={[0, 0.35, 0]} tone="coral" size="md">
                永远不停
              </Label>
            </>
          )
        ) : (
          <>
            <ChipBlock position={[0, 0.15, 0]} size={[1.4, 0.3, 1.2]} color={COLORS.ink3} glow={0.1} />
            <Label position={[0, 0.9, 0]} tone="dim" size="md">
              实际运行 ?
            </Label>
          </>
        )}
      </group>

      {v.ran && diag.contradiction ? (
        <>
          <Label position={[-0.8, 4.55, 0]} tone="coral" size="lg">
            矛盾：{d.name}说{diag.says ? '会停' : '不停'}，new_halting 却{really ? '停了' : '永远不停'}
          </Label>
          <PulseRing position={[Q_POS[0], 0.05, 0]} color={COLORS.coral} radius={2.2} trigger={state.tick} />
        </>
      ) : null}

      <DiagonalChart state={state} />
    </group>
  );
}
