import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay, type DisplayLine } from '../../../../platform/three/kit/displays.tsx';
import { Carry, type Dock } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { ADDRESS_CHOICES, type BootRun } from '../../engine/boot.ts';
import { along } from '../parts.tsx';
import { headPoint } from './Disk.tsx';
import { CPU_AT, ENTRY_DOCKS, FETCH_PATH, LOAD_DOCKS, POWER_AT, ROM_AT } from './layout.ts';
import { chipPoint } from './Memory.tsx';
import { chipAt, type BootMoment } from './pcMath.ts';

/** Leads round a square chip. */
function Leads({ size, per, y, tint }: { size: number; per: number; y: number; tint?: string }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < per * 4; i += 1) {
      const side = Math.floor(i / per);
      const o = ((i % per) - (per - 1) / 2) * ((size * 0.86) / per);
      const e = size / 2 + 0.05;
      const [x, z] = side === 0 ? [o, e] : side === 1 ? [o, -e] : side === 2 ? [e, o] : [-e, o];
      ref.current!.setMatrixAt(i, m.makeRotationY(side < 2 ? 0 : Math.PI / 2).setPosition(x, y, z));
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [per, size, y]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, per * 4]} material={material('steel', tint)}>
      <boxGeometry args={[0.07, 0.16, 0.12]} />
    </instancedMesh>
  );
}

/** The one chip that remembers without power. */
export function Rom({ printed, live, ask, chosen, lit, refuse, onPick }: { printed: boolean; live: boolean; ask: boolean; chosen: boolean; lit: boolean; refuse: boolean; onPick: () => void }) {
  const { hot, handlers } = useHot(live && ask);
  const glow = useSpring(lit ? 1 : 0, 60, 12);
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const [off, on, bad] = useMemo(() => ['#2b2417', '#ffd27a', '#ff7a68'].map((c) => new THREE.Color(c)), []);
  useFrame(() => {
    ring.current!.color.copy(off).lerp(refuse ? bad : on, Math.max(glow.current, hot ? 0.5 : 0));
  });
  return (
    <group position={[...ROM_AT]} {...handlers} onClick={live && ask ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onPick()) : undefined}>
      <Block mat="plastic" tint="#3a2c1e" size={[2.2, 0.26, 2.2]} position={[0, 0.13, 0]} bevel={0.05} />
      <Leads size={1.8} per={9} y={0.3} />
      <Block mat="plastic" tint="#101215" size={[1.78, 0.3, 1.78]} position={[0, 0.34, 0]} bevel={0.05} />
      <mesh position={[0, 0.268, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.28, 1.36, 4, 1, Math.PI / 4]} />
        <meshBasicMaterial ref={ring} toneMapped={false} />
      </mesh>
      <group position={[0, 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <Block mat="paper" tint="#ddd6c4" size={[1.5, 1.42, 0.02]} bevel={0.01} cast={false} />
        <Engraving text="ROM" mono weight={700} height={0.54} color="#171310" position={[0, 0.36, 0.014]} />
        {/* only the act that works on this chip prints the small lines */}
        {printed ? <Engraving text="引导程序" weight={700} height={0.37} color="#7a2c1e" position={[0, -0.06, 0.014]} /> : null}
        {printed ? <Engraving text="0x000" mono weight={600} height={0.37} color="#171310" position={[0, -0.44, 0.014]} /> : null}
      </group>
    </group>
  );
}

/** The processor in its socket. The small window says what it is doing right now. */
export function Cpu({ lines, busy, plain }: { lines: readonly DisplayLine[]; busy: boolean; plain: boolean }) {
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const k = useSpring(busy ? 1 : 0, 60, 12);
  const [off, on] = useMemo(() => [new THREE.Color('#2a2620'), new THREE.Color('#ffc46a')], []);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt * (busy ? 5 : 0);
    glow.current!.color.copy(off).lerp(on, k.current * (0.72 + 0.28 * Math.sin(t.current)));
  });
  return (
    <group position={[...CPU_AT]}>
      <Block mat="ceramic" tint="#d5cdb8" size={[2.5, 0.22, 2.5]} position={[0, 0.11, 0]} bevel={0.05} />
      <Leads size={2.16} per={14} y={0.2} tint="#b5995e" />
      <mesh position={[0, 0.228, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.54, 1.63, 4, 1, Math.PI / 4]} />
        <meshBasicMaterial ref={glow} toneMapped={false} />
      </mesh>
      <Block mat="aluminium" tint="#8d959d" size={[1.96, 0.24, 1.96]} position={[0, 0.34, 0]} bevel={0.07} />
      <Block mat="steel" size={[0.07, 0.07, 2.5]} position={[1.42, 0.3, 0]} bevel={0.03} />
      <group visible={plain}>
        <Engraving text="处理器" weight={700} height={0.66} color="#f4ecd9" position={[0, 0.465, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
      <GlassDisplay position={[0, 0.34, 1.62]} rotation={[-0.8, 0, 0]} width={2.3} height={0.5} lines={lines} />
    </group>
  );
}

const markDocks = (at: readonly V3[]): Dock[] => at.map((p, i) => ({ id: String(ADDRESS_CHOICES[i]), at: p, radius: 1.05 }));
const LOAD = markDocks(LOAD_DOCKS);
const ENTRY = markDocks(ENTRY_DOCKS);

/** A little signpost that is planted beside a block of memory. */
function Post({ text, tint, lit }: { text: string; tint: string; lit: boolean }) {
  return (
    <group>
      <mesh material={material('blackSteel')} position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.34, 0.12, 32]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.4, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.035, 0.7, 12]} />
      </mesh>
      <group position={[0, 0.78, 0.06]} rotation={[-0.5, 0, 0]}>
        <Block mat="enamel" tint={tint} size={[1.12, 0.5, 0.08]} bevel={0.05} />
        <Engraving text={text} weight={700} height={0.36} color={lit ? '#ffffff' : '#fdf3dc'} position={[0, 0, 0.045]} />
      </group>
      <mesh visible={false} position={[0, 0.55, 0.1]}>
        <boxGeometry args={[1.15, 1.2, 0.8]} />
      </mesh>
    </group>
  );
}

export function Marks({ load, entry, live, onLoad, onEntry }: { load: number; entry: number; live: boolean; onLoad: (a: number) => void; onEntry: (a: number) => void }) {
  const next = (a: number) => ADDRESS_CHOICES[(ADDRESS_CHOICES.indexOf(a) + 1) % ADDRESS_CHOICES.length];
  return (
    <group>
      <Carry at={LOAD_DOCKS[ADDRESS_CHOICES.indexOf(load)]} docks={LOAD} lift={0.4} disabled={!live} onDrop={(d) => d && onLoad(Number(d))} onTap={() => (sfx('relay', { gain: 0.7 }), onLoad(next(load)))}>
        {({ hot, held }) => <Post text="装到这" tint="#9b6a1f" lit={hot || held} />}
      </Carry>
      <Carry at={ENTRY_DOCKS[ADDRESS_CHOICES.indexOf(entry)]} docks={ENTRY} lift={0.4} disabled={!live} onDrop={(d) => d && onEntry(Number(d))} onTap={() => (sfx('relay', { gain: 0.7 }), onEntry(next(entry)))}>
        {({ hot, held }) => <Post text="跳到这" tint="#2c6b55" lit={hot || held} />}
      </Carry>
    </group>
  );
}

export function PowerButton({ on, disabled, text, onPress }: { on: boolean; disabled: boolean; text: string; onPress: () => void }) {
  return (
    <PushButton position={[...POWER_AT]} radius={0.5} color={on ? '#5fd38d' : '#f5c451'} lit={on} disabled={disabled} onPress={onPress}>
      <group position={[0, 0.04, 1.02]} rotation={[-0.85, 0, 0]}>
        <Block mat="brass" size={[1.7, 0.46, 0.05]} bevel={0.02} />
        <Engraving text={text} height={0.34} weight={700} color="#2a1a06" position={[0, 0, 0.03]} />
      </group>
      <group position={[0, 0.47, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh>
          <ringGeometry args={[0.17, 0.22, 32, 1, Math.PI * 0.64, Math.PI * 1.72]} />
          <meshBasicMaterial color="#1c1406" toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.17, 0]}>
          <planeGeometry args={[0.05, 0.18]} />
          <meshBasicMaterial color="#1c1406" toneMapped={false} />
        </mesh>
      </group>
    </PushButton>
  );
}

const pulseGeometry = new THREE.CapsuleGeometry(0.055, 0.2, 4, 10).rotateZ(Math.PI / 2);

/** Instructions leave ROM one behind the other and arrive at the processor. */
export function Fetch({ on, bad = false }: { on: boolean; bad?: boolean }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const t = useRef(0);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    t.current += dt * 0.55;
    refs.current.forEach((m, i) => {
      if (!m) return;
      m.visible = on;
      if (!on) return;
      along(FETCH_PATH, (t.current + i / 5) % 1, v);
      m.position.set(v.x, 0.09, v.z);
    });
  });
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} geometry={pulseGeometry} visible={false}>
          <meshBasicMaterial color={bad ? '#ff9a78' : '#ffe2a0'} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

/** One sector on its way from the read head to its chip: four words, side by side. */
export function Flight({ run, at }: { run: BootRun | null; at: () => BootMoment | null }) {
  const ref = useRef<THREE.Group>(null);
  const { a, b, tint } = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), tint: [new THREE.Color('#8dffc0'), new THREE.Color('#ff9d78')] }), []);
  const paint = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const g = ref.current!;
    const f = run ? at()?.flying : null;
    const copy = f && run!.copies[f.index];
    const to = copy && chipAt(copy.addr);
    g.visible = Boolean(to);
    if (!f || !copy || !to) return;
    headPoint(copy.sector, a);
    chipPoint(to.stick, to.chip, b);
    const u = f.u * f.u * (3 - 2 * f.u);
    g.position.lerpVectors(a, b, u);
    g.position.y += Math.sin(Math.PI * u) * 1.5;
    g.rotation.set(-0.5 * u, 0, Math.sin(Math.PI * u) * 0.5);
    g.scale.setScalar(0.8 + 0.5 * Math.sin(Math.PI * u));
    paint.current!.color.copy(tint[copy.kind === 'kernel' ? 0 : 1]);
  });
  return (
    <group ref={ref} visible={false}>
      <Block mat="plastic" tint="#0c0f11" size={[0.78, 0.62, 0.1]} bevel={0.03} />
      <mesh position={[0, 0, 0.056]}>
        <planeGeometry args={[0.66, 0.5]} />
        <meshBasicMaterial ref={paint} toneMapped={false} />
      </mesh>
      {[-1, 0, 1].map((i) => (
        <Block key={i} mat="plastic" tint="#0c0f11" size={[0.7, 0.04, 0.03]} position={[0, i * 0.125, 0.06]} bevel={0.01} cast={false} />
      ))}
    </group>
  );
}
