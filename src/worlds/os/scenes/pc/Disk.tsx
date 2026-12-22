import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { buildDisk, DISK_SECTORS } from '../../engine/boot.ts';
import { Screw } from '../parts.tsx';
import { DISK_AT, PLATTER } from './layout.ts';
import { sectorAngle, sectorName, sectorRange, sectorUnder } from './pcMath.ts';

const DISK = buildDisk();
const SLOPE = 0.5;
const R0 = 0.62;
const wedges = DISK.map((_, i) => new THREE.RingGeometry(R0, PLATTER, 14, 1, Math.PI / 2 - ((i + 1) / DISK_SECTORS) * Math.PI * 2 + 0.018, (Math.PI * 2) / DISK_SECTORS - 0.036));
const rims = DISK.map((_, i) => new THREE.RingGeometry(PLATTER + 0.04, PLATTER + 0.15, 14, 1, Math.PI / 2 - ((i + 1) / DISK_SECTORS) * Math.PI * 2, (Math.PI * 2) / DISK_SECTORS));
const ARM_AT: readonly [number, number] = [PLATTER + 0.02, PLATTER - 0.18];

/** Where the read head rests over a sector, in the frame of the room. */
export function headPoint(sector: number, out: THREE.Vector3): THREE.Vector3 {
  const a = sectorAngle(sector);
  const r = 1.32;
  const z = -Math.cos(a) * r;
  return out.set(DISK_AT[0] + Math.sin(a) * r, 1.55 - z * Math.sin(SLOPE), DISK_AT[2] + z * Math.cos(SLOPE));
}

/** The opened hard disk: eight sectors, what lies in them, and the arm that reads them. */
export function Disk({ start, count, shown, named, live, ask, wrong, reading, spin, onPick, onRange }: {
  start: number;
  count: number;
  /** The range is part of the question being worked on. */
  shown: boolean;
  /** Whether the sectors carry their labels. */
  named: boolean;
  live: boolean;
  ask: boolean;
  wrong: boolean;
  /** The sector under the head while the loader runs. */
  reading: number | null;
  /** Something is waiting for the disk. */
  spin: boolean;
  onPick: () => void;
  onRange: (r: { startSector: number; sectorCount: number }) => void;
}) {
  const plate = useRef<THREE.Group>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const { hot, handlers } = useHot(live, ask ? 'pointer' : 'grab');
  const begin = useBenchDrag(live && !ask);
  useEffect(() => {
    if (ask) setAnchor(null);
  }, [ask]);

  // the arm swings between the parked position and the sector being read
  const arm = useRef<THREE.Group>(null);
  const goal = reading === null ? null : sectorAngle(reading);
  const [hx, hz] = goal === null ? [PLATTER + 0.5, -0.9] : [Math.sin(goal) * 1.32, -Math.cos(goal) * 1.32];
  const dir = Math.atan2(hx - ARM_AT[0], hz - ARM_AT[1]);
  const reach = goal === null ? 1.7 : Math.hypot(hx - ARM_AT[0], hz - ARM_AT[1]);
  const turn = useSpring(dir > 0 ? dir - Math.PI * 2 : dir, 190, 19);
  const long = useSpring(reach, 190, 24);
  const head = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Mesh>(null);
  const ticks = useRef<THREE.Group>(null);
  const speed = useSpring(spin || reading !== null ? 1 : 0, 12, 7);
  useFrame((_, dt) => {
    arm.current!.rotation.y = turn.current;
    head.current!.position.z = long.current;
    beam.current!.scale.z = long.current;
    beam.current!.position.z = long.current / 2;
    ticks.current!.rotation.y -= speed.current * 7 * Math.min(dt, 0.05);
  });

  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = plate.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    let from = -1;
    let last = -1;
    const at = (p: THREE.Vector3) => {
      const q = g.worldToLocal(p.clone());
      return sectorUnder(q.x, q.z);
    };
    begin(e, {
      plane,
      move(p) {
        const i = at(p);
        if (from < 0) from = i;
        if (i === last) return;
        // a second click on another sector closes the range the first one opened
        if (last < 0 && anchor !== null && anchor !== i) onRange(sectorRange(anchor, i));
        else onRange(sectorRange(from, i));
        sfx('tick', { gain: 0.6, pitch: 1 + i * 0.04 });
        last = i;
      },
      finish() {
        setAnchor(anchor === null && last === from ? from : null);
      },
    });
  };
  const frame = PLATTER * 2 + 0.62;
  const lines = useMemo(() => [{ text: start + count > DISK_SECTORS ? '超出磁盘末尾' : `从 ${start} 号起，读 ${count} 个扇区`, size: 0.36, color: start + count > DISK_SECTORS ? '#ff8f7a' : '#ffc46a' }], [start, count]);
  return (
    <group position={[...DISK_AT]}>
      <group position={[0, 1.36, 0]} rotation={[SLOPE, 0, 0]}>
        <Block mat="iron" size={[1.4, 2.0, 2.4]} position={[0, -1.3, -0.8]} rotation={[-SLOPE, 0, 0]} bevel={0.05} />
        <Block mat="aluminium" tint={wrong ? '#b08a84' : '#9aa1a8'} size={[frame, 0.44, frame]} position={[0, -0.2, 0]} bevel={0.12} />
        <mesh material={material('blackSteel')} position={[0, 0.024, 0]} receiveShadow>
          <cylinderGeometry args={[PLATTER + 0.2, PLATTER + 0.2, 0.02, 64]} />
        </mesh>
        {[[-1, -1], [1, -1], [0.92, 1]].map(([x, z], i) => (
          <Screw key={i} at={[x * (frame / 2 - 0.22), 0.03, z * (frame / 2 - 0.22)]} turn={i * 1.3} scale={1.2} />
        ))}
        <group ref={plate} position={[0, 0.06, 0]} {...handlers} onPointerDown={live && !ask ? down : undefined} onClick={live && ask ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onPick()) : undefined}>
          <mesh material={material('steel', '#c2c9d0')} castShadow receiveShadow>
            <cylinderGeometry args={[PLATTER, PLATTER, 0.05, 72]} />
          </mesh>
          {DISK.map((s, i) => {
            const chosen = shown && i >= start && i < start + count;
            const a = sectorAngle(i);
            const kernel = s.kind === 'kernel';
            const [tx, tz] = [Math.sin(a) * 1.44, -Math.cos(a) * 1.44];
            return (
              <group key={i}>
                <mesh geometry={wedges[i]} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
                  <meshStandardMaterial
                    color={kernel ? '#2f6f57' : '#4b535c'}
                    metalness={0.35}
                    roughness={0.42}
                    emissive={reading === i ? '#ffffff' : chosen ? '#ffb347' : kernel ? '#4fd39a' : '#8fa0b4'}
                    emissiveIntensity={reading === i ? 0.5 : chosen ? 0.55 : hot ? 0.09 : 0.03}
                  />
                </mesh>
                <mesh geometry={rims[i]} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.034, 0]}>
                  <meshBasicMaterial color={chosen ? (reading === i ? '#fff3d6' : '#ffbe55') : '#171b20'} toneMapped={false} />
                </mesh>
                {named ? <group>
                <Engraving glow text={String(i)} mono weight={700} height={0.46} color={chosen ? '#1d1204' : '#e8edf2'} position={[tx, 0.045, tz - 0.17]} rotation={[-Math.PI / 2, 0, 0]} />
                <Engraving glow text={sectorName(i, s.kind)} weight={700} height={0.39} color={chosen ? '#1d1204' : '#cdd6de'} position={[tx, 0.045, tz + 0.2]} rotation={[-Math.PI / 2, 0, 0]} />
                </group> : null}
              </group>
            );
          })}
          <mesh material={material('brass')} position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.46, 0.52, 0.12, 40]} />
          </mesh>
          <group ref={ticks} position={[0, 0.13, 0]}>
            {[0, 1, 2].map((i) => (
              <mesh key={i} material={material('blackSteel')} position={[Math.sin((i * Math.PI * 2) / 3) * 0.28, 0, Math.cos((i * Math.PI * 2) / 3) * 0.28]}>
                <cylinderGeometry args={[0.06, 0.06, 0.03, 14]} />
              </mesh>
            ))}
          </group>
        </group>
        <group position={[ARM_AT[0], 0.16, ARM_AT[1]]}>
          <mesh material={material('blackSteel')} position={[0, -0.02, 0]} castShadow>
            <cylinderGeometry args={[0.36, 0.42, 0.24, 36]} />
          </mesh>
          <group ref={arm} position={[0, 0.12, 0]}>
            <mesh ref={beam} material={material('aluminium')} castShadow>
              <boxGeometry args={[0.14, 0.05, 1]} />
            </mesh>
            <mesh material={material('brass')} castShadow>
              <cylinderGeometry args={[0.2, 0.2, 0.14, 28]} />
            </mesh>
            <group ref={head}>
              <Block mat="steel" size={[0.26, 0.07, 0.3]} position={[0, -0.03, 0]} bevel={0.02} />
              <mesh position={[0, 0.012, 0]}>
                <boxGeometry args={[0.08, 0.02, 0.08]} />
                <meshBasicMaterial color={reading !== null ? '#ffdf9c' : '#4d5660'} toneMapped={false} />
              </mesh>
            </group>
          </group>
        </group>
        <group position={[-frame / 2 + 0.56, 0.05, frame / 2 - 0.36]} rotation={[-Math.PI / 2, 0, 0]}>
          <Block mat="enamel" tint={wrong ? '#7a2d24' : '#1b2a2a'} size={[0.98, 0.5, 0.05]} bevel={0.03} cast={false} />
          <Engraving text="磁盘" weight={700} height={0.42} color="#f3e6c8" position={[0, 0, 0.03]} />
        </group>
        <group visible={shown}>
          <GlassDisplay position={[-0.35, 0.02, frame / 2 + 0.24]} rotation={[-0.95, 0, 0]} width={3.7} height={0.42} lines={lines} />
        </group>
      </group>
    </group>
  );
}
