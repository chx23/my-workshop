import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { joints, REACH } from '../engine/joints.ts';

const { shoulder: SY, upper: L1, fore: L2, tool: L3 } = REACH;
const ORANGE = '#d2601f';

export interface ArmOrder {
  /** World point the finger should be at. */
  readonly tip: THREE.Vector3;
  /** World x of the base. */
  base: number;
  /** 0…1: the camera's ring light and its cone. */
  light: number;
  /** How tightly the finger follows; higher is brisker. */
  pace: number;
}

function Joint({ r, w, tint }: { r: number; w: number; tint?: string }) {
  return (
    <group rotation={[0, 0, Math.PI / 2]}>
      <mesh material={material('blackSteel')} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, w, 36]} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s} position={[0, (s * w) / 2, 0]}>
          <mesh material={tint ? material('enamel', tint) : material('steel')} castShadow>
            <cylinderGeometry args={[r * 0.84, r * 0.92, 0.1, 36]} />
          </mesh>
          <mesh material={material('steel')} position={[0, s * 0.055, 0]}>
            <cylinderGeometry args={[r * 0.3, r * 0.3, 0.05, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * A six-part arm on a track. It is posed from the finger backwards: the joint angles come from
 * `engine/joints.ts`, so the finger is always exactly where the round says it is.
 */
export function RobotArm({ order, z = -3.3 }: { order: RefObject<ArmOrder>; z?: number }) {
  const root = useRef<THREE.Group>(null);
  const yaw = useRef<THREE.Group>(null);
  const upper = useRef<THREE.Group>(null);
  const fore = useRef<THREE.Group>(null);
  const tool = useRef<THREE.Group>(null);
  const cone = useRef<THREE.Mesh>(null);
  const tip = useRef(new THREE.Vector3(NaN, 0, 0));
  const x = useRef(NaN);
  const glow = useRef(0);
  const ring = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), []);
  const cable = useParts(() => {
    const line = (pts: [number, number, number][], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 32, r, 8);
    return {
      upper: line([[0.42, 0.1, -0.1], [0.62, 0.52, L1 * 0.3], [0.6, 0.46, L1 * 0.72], [0.34, 0.12, L1]], 0.055),
      fore: line([[-0.36, 0.1, 0], [-0.44, 0.44, L2 * 0.35], [-0.32, 0.36, L2 * 0.75], [-0.14, 0.12, L2]], 0.045),
    };
  });
  useFrame((_, raw) => {
    const o = order.current;
    const dt = Math.min(raw, 0.05);
    const still = stageBridge.motionReduced();
    if (Number.isNaN(x.current)) {
      x.current = o.base;
      tip.current.copy(o.tip);
    }
    x.current += (o.base - x.current) * (still ? 1 : 1 - Math.exp(-3.2 * dt));
    tip.current.lerp(o.tip, still ? 1 : 1 - Math.exp(-o.pace * dt));
    glow.current += (o.light - glow.current) * (1 - Math.exp(-9 * dt));
    root.current!.position.x = x.current;
    const j = joints(tip.current.x - x.current, tip.current.y, tip.current.z - z);
    yaw.current!.rotation.y = j.yaw;
    upper.current!.rotation.x = -j.shoulder;
    fore.current!.rotation.x = j.shoulder - j.elbow;
    tool.current!.rotation.x = Math.PI / 2 + j.elbow;
    ring.color.setRGB(0.35 + 2.2 * glow.current, 0.42 + 2.3 * glow.current, 0.5 + 2.4 * glow.current);
    const c = cone.current!;
    c.visible = glow.current > 0.02;
    (c.material as THREE.MeshBasicMaterial).opacity = 0.13 * glow.current;
  });
  return (
    <group ref={root} position={[0, 0, z]}>
      <Block mat="blackSteel" size={[2.3, 0.34, 1.9]} position={[0, 0.4, 0]} bevel={0.06} />
      <Block mat="enamel" tint="#e8e2d4" size={[2.0, 0.28, 1.6]} position={[0, 0.7, 0]} bevel={0.08} />
      <group ref={yaw}>
        <mesh material={material('blackSteel')} position={[0, 0.92, 0]} castShadow>
          <cylinderGeometry args={[0.78, 0.86, 0.2, 48]} />
        </mesh>
        <mesh material={material('enamel', ORANGE)} position={[0, 1.16, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.6, 0.74, 0.34, 48]} />
        </mesh>
        {[-1, 1].map((s) => (
          <Block key={s} mat="enamel" tint={ORANGE} size={[0.2, 1.1, 0.95]} position={[s * 0.56, 1.52, 0]} bevel={0.08} />
        ))}
        <group ref={upper} position={[0, SY, 0]}>
          <Joint r={0.46} w={0.9} />
          <Block mat="blackSteel" size={[0.34, 0.36, L1 - 0.3]} position={[0, 0, L1 / 2]} bevel={0.05} />
          {[-1, 1].map((s) => (
            <Block key={s} mat="enamel" tint={ORANGE} size={[0.16, 0.6, L1 - 0.55]} position={[s * 0.27, 0, L1 / 2]} bevel={0.12} />
          ))}
          <Block mat="enamel" tint="#e8e2d4" size={[0.02, 0.22, 1.1]} position={[0.36, 0, L1 / 2]} bevel={0.01} cast={false} />
          <mesh geometry={cable.upper} material={material('rubber')} castShadow />
          <group ref={fore} position={[0, 0, L1]}>
            <Joint r={0.38} w={0.76} tint={ORANGE} />
            <Block mat="enamel" tint={ORANGE} size={[0.5, 0.5, L2 * 0.56]} position={[0, 0, L2 * 0.34]} bevel={0.12} />
            <mesh material={material('steel')} position={[0, 0, L2 * 0.76]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.15, 0.19, L2 * 0.46, 28]} />
            </mesh>
            <mesh geometry={cable.fore} material={material('rubber')} castShadow />
            <group ref={tool} position={[0, 0, L2]}>
              <Joint r={0.23} w={0.46} tint="#e8e2d4" />
              <mesh material={material('blackSteel')} position={[0, 0, L3 * 0.36]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.24, 0.2, L3 * 0.36, 32]} />
              </mesh>
              {/* ring light around the lens */}
              <mesh position={[0, 0, L3 * 0.56]} material={ring}>
                <torusGeometry args={[0.24, 0.045, 12, 40]} />
              </mesh>
              <mesh position={[0, 0, L3 * 0.76]} rotation={[Math.PI / 2, 0, 0]} material={material('steel')} castShadow>
                <cylinderGeometry args={[0.055, 0.08, L3 * 0.4, 20]} />
              </mesh>
              <mesh position={[0, 0, L3 - 0.05]} material={material('rubber')} castShadow>
                <sphereGeometry args={[0.095, 20, 16]} />
              </mesh>
              <mesh ref={cone} position={[0, 0, L3 * 0.56 + 2.1]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
                <coneGeometry args={[2.5, 4.2, 48, 1, true]} />
                <meshBasicMaterial color="#cfe9ff" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
