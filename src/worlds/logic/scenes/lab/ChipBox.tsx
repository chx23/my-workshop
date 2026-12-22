import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import type { Sealed } from '../../levels/keepsakes.ts';
import { Package } from './Chip.tsx';
import { FACE_TILT } from './Readout.tsx';

const ROW = 0.5;
const W = 3.5;

/** One sealed chip. Fresh from the board, it rises, turns over once and drops into its place in the box. */
function Slot({ y, chip, order, from }: { y: number; chip: Sealed | null; order: number; from: V3 }) {
  const body = useRef<THREE.Group>(null);
  const had = useRef(chip !== null);
  const t = useRef(1);
  if (chip && !had.current) {
    had.current = true;
    t.current = stageBridge.motionReduced() ? 1 : -1.15 - order * 0.28;
  }
  if (!chip) had.current = false;
  useFrame((_, dt) => {
    const g = body.current;
    if (!g || t.current >= 1) return;
    const was = t.current;
    t.current = Math.min(1, t.current + dt / (t.current < 0 ? 1 : 0.95));
    const k = Math.max(0, t.current);
    const e = k * k * (3 - 2 * k);
    g.visible = t.current > -0.35;
    // it closes over the circuit first, then travels
    const grow = Math.min(1, Math.max(0, (t.current + 0.35) / 0.35));
    g.position.set(from[0] * (1 - e), from[1] * (1 - e), from[2] * (1 - e) + Math.sin(e * Math.PI) * 1.6);
    g.rotation.set(Math.sin(e * Math.PI) * 0.4, 0, (1 - e) * 0.25 - Math.sin(e * Math.PI) * 0.6);
    g.scale.setScalar((1 + (1 - e) * 0.9) * (0.3 + 0.7 * grow));
    if (was < 0 && t.current >= 0) sfx('pluck');
    if (t.current >= 1) sfx('press');
  });
  return (
    <group position={[0, y, 0]}>
      <Block mat="felt" tint="#1d3a46" size={[W - 0.3, ROW - 0.08, 0.06]} position={[0, 0, 0.02]} cast={false} />
      {chip ? (
        <>
          <group ref={body}>
            <group position={[-0.55, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]}>
              <Package name={chip.name} w={1.9} d={0.42} h={0.18} casing="own" />
            </group>
          </group>
          <Engraving text={`${chip.nands} 个`} height={0.46} color="#e8dcc0" position={[1.02, 0, 0.06]} />
        </>
      ) : null}
    </group>
  );
}

/** The box the player fills in this chapter: every gate, and how many NAND gates it took. */
export function ChipBox({ position, chips, from }: { position: V3; chips: readonly (Sealed | null)[]; from: V3 }) {
  const h = chips.length * ROW + 0.62;
  return (
    <group position={[...position]}>
      <Block mat="walnut" tint="#b98d62" size={[W, 0.3, 1.5]} position={[0, 0.15, -0.55]} />
      <group position={[0, h * 0.41 + 0.24, -0.2]} rotation={[FACE_TILT, 0, 0]}>
        <Block mat="walnut" tint="#c9a077" size={[W + 0.2, h + 0.1, 0.28]} position={[0, 0, -0.14]} bevel={0.06} />
        <Engraving text="用掉的与非门" height={0.46} color="#f3e6cc" weight={700} position={[0, h / 2 - 0.29, 0.012]} />
        {chips.map((c, i) => (
          <Slot key={i} y={h / 2 - 0.54 - (i + 0.5) * ROW} chip={c} order={i} from={from} />
        ))}
      </group>
    </group>
  );
}
