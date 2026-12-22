import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Label } from '../../../../platform/three/primitives.tsx';
import { pct } from '../../levels/common.ts';
import { TUNE } from '../../levels/O03.runtime.ts';
import { BAD_LIGHT } from '../parts.tsx';
import { GAUGE_AT, TUBE } from './layout.ts';

const R = 0.42;
const FLOOR = 1.0;
/** Full scale of the waiting tube, in ms. */
const GAP_FULL = 240;

const work = new THREE.MeshPhysicalMaterial({ color: '#3f9d68', emissive: '#2f8f58', emissiveIntensity: 0.55, roughness: 0.3, clearcoat: 1 });
const lost = new THREE.MeshPhysicalMaterial({ color: '#c8442f', emissive: '#c03a26', emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 1 });
const wait = new THREE.MeshPhysicalMaterial({ color: '#d09a3c', emissive: '#b67d22', emissiveIntensity: 0.5, roughness: 0.3, clearcoat: 1 });
const rod = new THREE.CylinderGeometry(R - 0.08, R - 0.08, 1, 40);
const tube = new THREE.CylinderGeometry(R, R, TUBE, 40, 1, true);

function Tube({ x, title, limit, limitText, good, children }: { x: number; title: string; limit: number | null; limitText: string; good: boolean | null; children: React.ReactNode }) {
  const rise = useSpring(limit === null ? 0 : 1, 90, 15);
  const mark = useRef<THREE.Group>(null);
  useFrame(() => {
    mark.current!.scale.setScalar(Math.max(0.001, rise.current));
  });
  return (
    <group position={[x, 0, 0]}>
      <Block mat="iron" size={[1.16, 0.5, 1.16]} position={[0, 0.25, 0]} bevel={0.06} />
      <mesh material={material('brass')} position={[0, FLOOR - 0.1, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.52, 0.6, 0.22, 48]} />
      </mesh>
      <mesh material={material('blackSteel')} position={[0, 0.65, 0]}>
        <cylinderGeometry args={[0.36, 0.44, 0.4, 40]} />
      </mesh>
      {children}
      <mesh geometry={tube} material={material('glass')} position={[0, FLOOR + TUBE / 2, 0]} />
      <mesh material={material('brass')} position={[0, FLOOR + TUBE + 0.09, 0]} castShadow>
        <cylinderGeometry args={[0.5, 0.5, 0.2, 48]} />
      </mesh>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <mesh key={f} material={material('brass')} position={[0, FLOOR + f * TUBE, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[R + 0.005, 0.014, 8, 48]} />
        </mesh>
      ))}
      <Block mat="enamel" tint="#14201f" size={[1.5, 0.42, 0.07]} position={[0, FLOOR + TUBE + 0.44, 0.1]} bevel={0.03} />
      <Engraving text={title} height={0.4} color="#f3e6c8" position={[0, FLOOR + TUBE + 0.44, 0.145]} />
      {/* the line to stay above, or below */}
      <group ref={mark} position={[0, FLOOR + (limit ?? 0) * TUBE, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[R + 0.06, 0.035, 10, 56]} />
          <meshBasicMaterial color={good === false ? BAD_LIGHT : '#ffd27a'} toneMapped={false} />
        </mesh>
        <Block mat="ceramic" tint={good === false ? '#e2a08c' : '#efe2c2'} size={[1.08, 0.42, 0.06]} position={[0, 0, R + 0.12]} bevel={0.03} />
        {limit === null ? null : <Engraving text={limitText} height={0.36} weight={700} color="#1d1206" position={[0, 0, R + 0.155]} />}
      </group>
    </group>
  );
}

/** Two tubes that pull against each other: the share of time spent working, and the longest wait. */
export function Gauges({ share, gap, shown, asking, tuning }: { share: number; gap: number; shown: boolean; asking: boolean; tuning: boolean }) {
  const a = useSpring(shown ? share : 0, 70, 13);
  const whole = useSpring(shown ? 1 : 0, 70, 15);
  const g = useSpring(tuning ? Math.min(1, gap / GAP_FULL) : 0, 70, 13);
  const [ga, gb, gg, rider] = [useRef<THREE.Mesh>(null), useRef<THREE.Mesh>(null), useRef<THREE.Mesh>(null), useRef<THREE.Group>(null)];
  useFrame(() => {
    const h = Math.max(0.0001, a.current) * TUBE;
    ga.current!.scale.y = h;
    ga.current!.position.y = FLOOR + h / 2;
    const top = Math.max(h, Math.min(1, whole.current) * TUBE);
    gb.current!.scale.y = Math.max(0.0001, top - h);
    gb.current!.position.y = FLOOR + (h + top) / 2;
    const w = Math.max(0.0001, g.current) * TUBE;
    gg.current!.scale.y = w;
    gg.current!.position.y = FLOOR + w / 2;
    rider.current!.position.y = FLOOR + h;
  });
  const okShare = share >= TUNE.targetU - 1e-12;
  const okGap = gap <= TUNE.maxGap;
  const tones = useMemo(() => ({ share: !tuning ? 'gold' : okShare ? 'green' : 'coral', gap: okGap ? 'green' : 'coral' }) as const, [tuning, okShare, okGap]);
  return (
    <group position={[...GAUGE_AT]}>
      <Tube x={-0.2} title="CPU 利用率" limit={tuning ? TUNE.targetU : null} limitText={`≥ ${pct(TUNE.targetU, 0)}`} good={tuning ? okShare : null}>
        <mesh ref={ga} geometry={rod} material={work} />
        <mesh ref={gb} geometry={rod} material={lost} />
        <group ref={rider}>{shown ? <Label position={[-1.0, 0, 0.3]} tone={tones.share}>{pct(share, share > 0.999 ? 3 : 1)}</Label> : null}</group>
        {asking && !shown ? (
          <group position={[0, FLOOR + TUBE * 0.5, R + 0.1]}>
            <Block mat="ceramic" tint="#efe2c2" size={[1.16, 0.46, 0.06]} bevel={0.03} />
            <Engraving text="先猜再看" height={0.36} weight={700} color="#1d1206" position={[0, 0, 0.036]} />
          </group>
        ) : null}
      </Tube>
      <Tube x={1.75} title="最长要等" limit={tuning ? TUNE.maxGap / GAP_FULL : null} limitText={`≤ ${TUNE.maxGap}`} good={tuning ? okGap : null}>
        <mesh ref={gg} geometry={rod} material={wait} />
        {tuning ? <Label position={[0.1, TUBE + FLOOR + 1.0, 0.3]} tone={tones.gap}>{gap} ms</Label> : null}
      </Tube>
    </group>
  );
}
