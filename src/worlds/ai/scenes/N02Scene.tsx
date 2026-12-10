import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, Label } from '../../../platform/three/primitives.tsx';
import { applyActivation, applyActivationDeriv, type ActivationName } from '../engine/tensor.ts';
import { fmt } from '../levels/common.ts';
import type { N02State } from '../levels/neuralLevels.ts';
import { ACTIVATIONS, ACT_ZH, PROBE_RANGE, SATURATION_X, type N02Action } from '../levels/N02.runtime.ts';
import { Ribbon } from './Ribbon.tsx';

/** Four activation panels in a 2×2 wall; each panel: the function as a thick ribbon, its derivative as a thin coral ribbon behind. */
const SX = 0.36;
const SY = 1.05;
const DZ = -0.55;
const panelAt = (i: number): [number, number, number] => [(i % 2) * 5.6 - 5.4, (i < 2 ? 1 : 0) * 3.5 + 0.7, 0];
const LANE_COLOR: Readonly<Record<ActivationName, string>> = { step: COLORS.gold, sigmoid: COLORS.world.ai, tanh: COLORS.cyan, relu: COLORS.green };

function samples(fn: ActivationName, deriv: boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let x = PROBE_RANGE[0]; x <= PROBE_RANGE[1] + 1e-9; x += 0.1) {
    let y = deriv ? applyActivationDeriv(fn, x) : applyActivation(fn, x);
    if (fn === 'relu' && !deriv) y = Math.min(y, 1.6);
    out.push([x * SX, y * SY]);
    if (fn === 'step' && Math.abs(x) < 0.05) out.push([x * SX + 0.001, (deriv ? 0 : 1) * SY]);
  }
  return out;
}

function Axis({ y = 0 }: { y?: number }) {
  return (
    <mesh position={[0, y, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.012, 0.012, (PROBE_RANGE[1] - PROBE_RANGE[0]) * SX, 6]} />
      <meshBasicMaterial color={COLORS.ink3} />
    </mesh>
  );
}

export function N02Scene({ state }: LevelViewProps<N02State, N02Action>) {
  const curves = useMemo(() => Object.fromEntries(ACTIVATIONS.map((fn) => [fn, { f: samples(fn, false), d: samples(fn, true) }])) as Record<ActivationName, { f: [number, number][]; d: [number, number][] }>, []);
  const px = state.probeX * SX;
  const sat = Math.abs(state.probeX) >= SATURATION_X;
  const half = (PROBE_RANGE[1] - PROBE_RANGE[0]) * SX * 0.5;
  return (
    <group>
      {ACTIVATIONS.map((fn, i) => {
        const visible = state.visibleActivations[fn];
        const f = applyActivation(fn, state.probeX);
        const d = applyActivationDeriv(fn, state.probeX);
        return (
          <group key={fn} position={panelAt(i)}>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * (half - (half - SATURATION_X * SX) / 2), 0.3, DZ - 0.1]}>
                <planeGeometry args={[half - SATURATION_X * SX, 2.8]} />
                <meshBasicMaterial color={COLORS.coral} transparent opacity={0.1} toneMapped={false} />
              </mesh>
            ))}
            <Axis />
            <Label position={[-half - 0.2, 1.75, 0]} size="md" tone={visible ? 'default' : 'dim'}>
              {ACT_ZH[fn]}
            </Label>
            {visible ? (
              <>
                <Ribbon points={curves[fn].f} z={0} width={0.4} color={LANE_COLOR[fn]} deps={fn} />
                <Ribbon points={curves[fn].d} z={DZ} width={0.16} color={COLORS.coral} opacity={0.8} glow={0.4} deps={`${fn}d`} />
                <mesh position={[px, Math.min(f, 1.6) * SY, 0.25]}>
                  <sphereGeometry args={[0.12, 16, 16]} />
                  <meshBasicMaterial color={COLORS.ink} toneMapped={false} />
                </mesh>
                <mesh position={[px, d * SY, DZ]}>
                  <sphereGeometry args={[0.09, 12, 12]} />
                  <meshBasicMaterial color={COLORS.coral} toneMapped={false} />
                </mesh>
                <mesh position={[px, 0.3, -0.15]}>
                  <boxGeometry args={[0.025, 2.9, 0.9]} />
                  <meshBasicMaterial color={sat ? COLORS.coral : COLORS.ink} transparent opacity={0.3} toneMapped={false} />
                </mesh>
                <Label position={[half - 0.6, 1.75, 0]} size="sm" tone={Math.abs(d) < 0.02 ? 'coral' : 'dim'}>
                  <span className="mono">
                    {fmt(f, 2)}，导数 {fmt(d, 3)}
                  </span>
                </Label>
              </>
            ) : null}
          </group>
        );
      })}
      <Label position={[-2.6, 6.8, 0]} size="lg" tone={sat ? 'coral' : 'accent'}>
        探针 x = {fmt(state.probeX, 2)}
        {sat ? '，在饱和区' : ''}
      </Label>
    </group>
  );
}
