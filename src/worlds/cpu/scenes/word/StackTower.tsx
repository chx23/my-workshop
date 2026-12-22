import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { toI16 } from '../../engine/isa.ts';
import type { MachineState } from '../../engine/machine.ts';
import { PRINT } from '../hall/Hall.tsx';
import { stackSlabs, STACK_BASE, type StackSlab } from '../../levels/stackView.ts';

/**
 * The stack as a tower of slabs between two rails. A push drops a slab on top, a pop lifts it off
 * and carries it to the program. Every call has its own enamel colour, so its slabs read as one storey.
 */
const PITCH = 0.272;
const SLAB: V3 = [2.72, PITCH - 0.02, 0.5];
export const TOWER_SLABS = 15;
const TINTS = ['#e9b25c', '#7fb8ad', '#d98b6a', '#a9b871', '#8aa9cf', '#c99bb5', '#d8c27a', '#86b58f'] as const;
const ROLE = { arg: '参数', ret: '回到', fp: '旧 FP', value: '压入' } as const;
const hex = (v: number) => v.toString(16).toUpperCase().padStart(3, '0');
const textOf = (s: StackSlab) => `${ROLE[s.role]} ${s.role === 'ret' || s.role === 'fp' ? hex(s.value & 0xfff) : toI16(s.value)}`;

export function StackTower({ position, machine, name, aside = false }: { position: V3; /** Something stands in front of the right half of the foot. */ aside?: boolean; machine: MachineState | null; name: string }) {
  const slabs = useMemo(() => (machine ? stackSlabs(machine) : []), [machine]);
  const sunk = Math.max(0, slabs.length - TOWER_SLABS);
  const seen = useRef<readonly StackSlab[]>(slabs);
  const gone = useRef<{ id: number; slabs: readonly StackSlab[]; row: number }>({ id: 0, slabs: [], row: 0 });
  const fresh = useRef(0);
  if (seen.current !== slabs) {
    const was = seen.current;
    const lost = was.slice(slabs.length);
    if (lost.length > 0 && lost.length < 4 && !stageBridge.motionReduced()) gone.current = { id: gone.current.id + 1, slabs: lost, row: slabs.length - Math.max(0, was.length - TOWER_SLABS) };
    fresh.current = was.length;
    seen.current = slabs;
  }
  const y = (i: number) => (i - sunk + 0.5) * PITCH;
  const rowOf = (addr: number) => STACK_BASE - 1 - addr;
  const sp = machine ? rowOf(machine.sp) : -1;
  const fp = machine ? rowOf(machine.fp) : -1;
  const frames = useMemo(() => {
    const out: { frame: number; from: number; to: number; arg: number | null }[] = [];
    slabs.forEach((s, i) => {
      if (s.frame < 0) return;
      const last = out[out.length - 1];
      if (last?.frame === s.frame) last.to = i;
      else out.push({ frame: s.frame, from: i, to: i, arg: null });
      if (s.role === 'arg') out[out.length - 1].arg = toI16(s.value);
    });
    return out;
  }, [slabs]);
  return (
    <group position={[...position]}>
      <Block mat="iron" size={[3.3, 0.3, 0.6]} position={[0, -0.17, 0]} bevel={0.06} />
      <Engraving text={sunk ? `底下还压着 ${sunk} 格` : '栈底 DFF'} height={0.29} color="#f0e2bd" position={[aside ? -0.98 : 0, -0.17, 0.31]} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="steel" size={[0.08, TOWER_SLABS * PITCH + 0.06, 0.14]} position={[s * 1.46, (TOWER_SLABS * PITCH) / 2 - 0.07, -0.12]} bevel={0.03} />
      ))}
      {slabs.slice(sunk).map((s, k) => {
        const i = k + sunk;
        return <Slab key={s.addr} y={y(i)} slab={s} wait={Math.max(0, i - Math.max(fresh.current, sunk)) * 0.045} drop={i >= fresh.current} />;
      })}
      <Leaving key={gone.current.id} slabs={gone.current.slabs} y={(gone.current.row + 0.5) * PITCH} />
      {frames.map((f) => {
        const lo = Math.max(f.from, sunk);
        if (f.to < sunk) return null;
        return (
          <group key={f.frame} position={[1.62, (y(lo) + y(f.to)) / 2, 0.08]}>
            <Block mat="enamel" tint={TINTS[f.frame % TINTS.length]} size={[0.07, (f.to - lo + 1) * PITCH - 0.05, 0.1]} bevel={0.02} cast={false} />
            <Engraving text={f.arg === null ? name : `${name}(${f.arg})`} mono height={0.27} weight={700} color={PRINT} position={[0.16, 0, 0.02]} align="left" />
          </group>
        );
      })}
      <Arrow text="SP" tone="#e2542f" y={sp >= 0 ? y(sp) : -0.05} x={-1.62} />
      <Arrow text="FP" tone="#2f7fa8" y={fp >= sunk ? y(fp) : -0.05} x={-2.32} />
    </group>
  );
}

function Slab({ slab, y, drop, wait }: { slab: StackSlab; y: number; drop: boolean; wait: number }) {
  const ref = useRef<THREE.Group>(null);
  const still = !drop || stageBridge.motionReduced();
  const t = useRef(still ? 9 : -wait);
  const thud = useRef(still);
  useFrame((_, dt) => {
    const g = ref.current!;
    if (t.current < 2) t.current += Math.min(dt, 0.05);
    const fall = 0.24;
    const k = Math.max(0, t.current);
    // free fall, one knock, then rest
    const h = k < fall ? 1.5 * (1 - (k / fall) ** 2) : k < fall + 0.16 ? 0.1 * Math.sin(((k - fall) / 0.16) * Math.PI) : 0;
    g.visible = t.current >= 0;
    g.position.y += (y - g.position.y) * Math.min(1, dt * 16);
    if (k < 1) g.position.y = y + h;
    if (!thud.current && k >= fall) {
      thud.current = true;
      sfx('relay', { gain: 0.45, pitch: 0.75 });
    }
  });
  return (
    <group ref={ref} position={[0, y, 0]} visible={still}>
      <SlabBody slab={slab} />
    </group>
  );
}

function SlabBody({ slab }: { slab: StackSlab }) {
  const tint = slab.frame < 0 ? '#cfc5ab' : TINTS[slab.frame % TINTS.length];
  return (
    <group>
      <Block mat="enamel" tint={slab.role === 'ret' ? '#ffe9b8' : tint} size={SLAB} bevel={0.04} />
      {/* return addresses are capped in brass: they are what RET comes looking for */}
      {slab.role === 'ret' ? [-1, 1].map((s) => <Block key={s} mat="brass" size={[0.2, SLAB[1] + 0.012, SLAB[2] + 0.03]} position={[s * (SLAB[0] / 2 - 0.09), 0, 0]} bevel={0.03} cast={false} />) : null}
      <Engraving text={textOf(slab)} height={0.27} weight={700} color="#1b1206" position={[0, -0.005, SLAB[2] / 2 + 0.004]} />
    </group>
  );
}

/** Popped slabs rise off the tower and go left, to the program that asked for them. */
function Leaving({ slabs, y }: { slabs: readonly StackSlab[]; y: number }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    const g = ref.current!;
    t.current += Math.min(dt, 0.05);
    const k = Math.min(1, t.current / 0.6);
    g.visible = slabs.length > 0 && k < 1;
    const up = Math.min(1, k * 2.2);
    const over = THREE.MathUtils.smoothstep(k, 0.3, 1);
    g.position.set(-3.6 * over, y + 0.7 * up, 0.5 * up);
    g.scale.setScalar(1 - 0.55 * over);
  });
  return (
    <group ref={ref} visible={false}>
      {slabs.map((s, i) => (
        <group key={s.addr} position={[0, i * PITCH, 0]}>
          <SlabBody slab={s} />
        </group>
      ))}
    </group>
  );
}

function Arrow({ text, tone, y, x }: { text: string; tone: string; y: number; x: number }) {
  const ref = useRef<THREE.Group>(null);
  const at = useSpring(y, 260, 18);
  useFrame(() => {
    ref.current!.position.y = at.current;
  });
  return (
    <group ref={ref} position={[x, y, 0.14]}>
      <Block mat="enamel" tint={tone} size={[0.5, 0.25, 0.12]} position={[-0.2, 0, 0]} bevel={0.04} />
      <mesh position={[0.13, 0, 0]} material={material('enamel', tone)} rotation={[0, 0, -Math.PI / 2]} castShadow>
        <coneGeometry args={[0.13, 0.18, 4]} />
      </mesh>
      <Engraving text={text} mono height={0.28} weight={700} color="#fff6e2" position={[-0.2, 0, 0.065]} />
    </group>
  );
}
