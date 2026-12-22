import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Halo, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { CARRIAGE_Z, LEVER_GAP, STATIONS, leverX } from './layout.ts';

/** How a machine reads the eight positions: one plate per lever, plus the brackets that group them. */
export interface Faceplate {
  /** Leftmost lever first; an empty string shuts that lever away. */
  readonly plates: readonly string[];
  readonly groups?: readonly { readonly from: number; readonly to: number; readonly name: string; readonly color: string }[];
}

const THROW = 0.52;

/** A plate that turns over when its text changes, like a departure board. */
function FlipPlate({ text }: { text: string }) {
  const turner = useRef<THREE.Group>(null);
  const [faces, setFaces] = useState<{ a: string; b: string; half: number }>({ a: text, b: '', half: 0 });
  const current = faces.half % 2 === 0 ? faces.a : faces.b;
  useEffect(() => {
    if (current === text) return;
    setFaces((f) => (f.half % 2 === 0 ? { ...f, b: text, half: f.half + 1 } : { ...f, a: text, half: f.half + 1 }));
  }, [text, current]);
  const turn = useSpring(faces.half * Math.PI, 120, 17);
  useFrame(() => {
    turner.current!.rotation.x = turn.current;
  });
  const size = (t: string) => (t.length > 3 ? 0.27 : 0.36);
  return (
    <group ref={turner}>
      <Block mat={current === '' ? 'blackSteel' : 'paper'} tint={current === '' ? undefined : '#bfb294'} size={[0.86, 0.44, 0.06]} bevel={0.03} />
      <Engraving text={faces.a} height={size(faces.a)} mono position={[0, 0, 0.034]} color="#0d0703" weight={700} />
      <Engraving text={faces.b} height={size(faces.b)} mono position={[0, 0, -0.034]} rotation={[Math.PI, 0, 0]} color="#0d0703" weight={700} />
    </group>
  );
}

function Lever({ bit, on, plate, tint, locked, onToggle }: { bit: number; on: boolean; plate: string; tint: string; locked: boolean; onToggle: (bit: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const cover = useRef<THREE.Group>(null);
  const shut = plate === '';
  const active = !locked && !shut;
  const [held, setHeld] = useState<number | null>(null);
  const { hot, handlers } = useHot(active, 'grab');
  const start = useBenchDrag(active);
  const angle = useSpring(held ?? (shut ? -1.5 : on ? -THROW : THROW), shut ? 90 : 520, shut ? 16 : 27);
  const lid = useSpring(shut ? 1 : 0, 70, 15);
  useFrame(() => {
    arm.current!.rotation.x = angle.current;
    arm.current!.visible = lid.current < 0.9;
    cover.current!.position.y = 0.06 + 1.3 * (1 - lid.current);
    cover.current!.visible = lid.current > 0.02;
    cover.current!.scale.setScalar(0.2 + 0.8 * lid.current);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const y = root.current!.getWorldPosition(new THREE.Vector3()).y + 1;
    let from: number | null = null;
    let a = on ? -THROW : THROW;
    let moved = false;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -y),
      move(p) {
        from ??= p.z;
        const dz = p.z - from;
        if (Math.abs(dz) > 0.09) moved = true;
        if (moved) setHeld((a = THREE.MathUtils.clamp((on ? -THROW : THROW) + dz * 0.95, -THROW, THROW)));
      },
      finish(commit) {
        setHeld(null);
        const next = moved ? a < 0 : !on;
        if ((commit || moved) && next !== on) {
          sfx('toggle', { pitch: (next ? 1.08 : 0.84) * (1 + (3.5 - bit) * 0.025), pan: (3.5 - bit) / 6 });
          onToggle(bit);
        }
      },
    });
  };
  return (
    <group ref={root} position={[leverX(bit), 0.62, 0]} {...handlers} onPointerDown={active ? down : undefined}>
      <Block mat="blackSteel" size={[0.88, 0.1, 1.24]} position={[0, 0, -0.1]} bevel={0.04} />
      <Block mat="rubber" size={[0.18, 0.02, 0.9]} position={[0, 0.055, -0.12]} cast={false} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.05, 0.06, 1]} position={[s * 0.15, 0.07, -0.12]} bevel={0.015} />
      ))}
      <group position={[0, 0.02, -0.12]}>
        <Halo on={hot} radius={0.36} y={0.09} />
      </group>
      <group ref={arm} position={[0, -0.02, -0.12]}>
        <mesh material={material('steel')} position={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.075, 0.96, 18]} />
        </mesh>
        <mesh material={material('brass')} position={[0, 0.83, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.075, 0.09, 24]} />
        </mesh>
        <mesh position={[0, 1.08, 0]} castShadow>
          <capsuleGeometry args={[0.145, 0.2, 6, 24]} />
          <meshPhysicalMaterial color={on ? tint : '#d8cfbd'} emissive={on ? tint : '#000000'} emissiveIntensity={on ? 0.32 : 0} roughness={0.28} clearcoat={1} clearcoatRoughness={0.12} />
        </mesh>
        {/* the hand is bigger than the handle */}
        <mesh position={[0, 0.85, 0]} visible={false}>
          <boxGeometry args={[0.8, 1.4, 0.7]} />
        </mesh>
      </group>
      <group position={[0, 0.02, 0.74]} rotation={[-0.62, 0, 0]}>
        <Block mat="blackSteel" size={[0.88, 0.5, 0.12]} position={[0, 0, -0.07]} bevel={0.03} />
        <mesh position={[0, 0, 0]}>
          <planeGeometry args={[0.72, 0.4]} />
          <meshStandardMaterial color="#0b0705" roughness={0.3} />
        </mesh>
        <group visible={on && !shut}>
          <Engraving glow mono text="1" height={0.42} color={tint} position={[0, 0, 0.01]} />
        </group>
        <group visible={!on && !shut}>
          <Engraving glow mono text="0" height={0.42} color="#6d5a48" position={[0, 0, 0.01]} />
        </group>
      </group>
      <group position={[0, -0.2, 1.24]} rotation={[-0.62, 0, 0]}>
        <FlipPlate text={plate} />
      </group>
      <group ref={cover}>
        <Block mat="iron" size={[1.0, 0.34, 1.9]} position={[0, 0.17, 0.12]} bevel={0.08} />
        <Block mat="brass" size={[0.4, 0.06, 0.1]} position={[0, 0.36, 0.5]} />
      </group>
    </group>
  );
}

/** Four brass-rimmed wheels that really turn with the distance travelled. */
function Wheels({ x }: { x: { readonly current: number } }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    for (const w of refs.current) if (w) w.rotation.z = -x.current / 0.22;
  });
  return (
    <>
      {[-3.6, 3.6].flatMap((wx) =>
        [-0.8, 0.8].map((wz, k) => (
          <group key={`${wx}${wz}`} ref={(g) => void (refs.current[(wx > 0 ? 2 : 0) + k] = g)} position={[wx, 0.24, wz]}>
            <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.22, 0.22, 0.12, 28]} />
            </mesh>
            {[0, 1, 2].map((s) => (
              <mesh key={s} material={material('blackSteel')} rotation={[0, 0, (s * Math.PI) / 3]} position={[0, 0, wz > 0 ? 0.064 : -0.064]}>
                <boxGeometry args={[0.36, 0.035, 0.01]} />
              </mesh>
            ))}
          </group>
        ))
      )}
    </>
  );
}

/** Eight heavy levers on a rail car. It is the same car in front of every machine. */
export function Carriage({ station, pattern, face, tints, locked, onToggle }: { station: number; pattern: number; face: Faceplate; tints: readonly string[]; locked: boolean; onToggle: (bit: number) => void }) {
  const car = useRef<THREE.Group>(null);
  const x = useSpring(STATIONS[station], 9, 5.6);
  const lean = useRef(0);
  const last = useRef(x.current);
  useFrame((_, dt) => {
    const speed = (x.current - last.current) / Math.max(dt, 1 / 240);
    last.current = x.current;
    lean.current += (THREE.MathUtils.clamp(-speed * 0.0016, -0.03, 0.03) - lean.current) * Math.min(1, dt * 9);
    car.current!.position.x = x.current;
    car.current!.rotation.z = lean.current;
  });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else sfx('whoosh', { pitch: 0.7, gain: 0.8 });
  }, [station]);
  const w = LEVER_GAP * 8 + 0.5;
  return (
    <group ref={car} position={[x.current, 0, CARRIAGE_Z]}>
      <Wheels x={x} />
      <Block mat="walnut" size={[w, 0.24, 2.02]} position={[0, 0.42, 0.0]} bevel={0.06} />
      <Block mat="brass" size={[w + 0.03, 0.045, 2.05]} position={[0, 0.555, 0.0]} bevel={0.02} />
      <Block mat="blackSteel" size={[w - 0.2, 0.1, 1.72]} position={[0, 0.3, 0]} />
      {Array.from({ length: 8 }, (_, pos) => {
        const bit = 7 - pos;
        return <Lever key={bit} bit={bit} on={((pattern >> bit) & 1) === 1} plate={face.plates[pos]} tint={tints[pos]} locked={locked} onToggle={onToggle} />;
      })}
      {face.groups?.map((g) => {
        const x0 = leverX(7 - g.from) - 0.42;
        const x1 = leverX(7 - g.to) + 0.42;
        return (
          <group key={g.name} position={[(x0 + x1) / 2, 0.2, 1.6]} rotation={[-0.62, 0, 0]}>
            <mesh position={[0, 0.12, 0]}>
              <boxGeometry args={[x1 - x0, 0.045, 0.03]} />
              <meshBasicMaterial color={g.color} toneMapped={false} />
            </mesh>
            <Engraving glow text={g.name} height={0.27} color={g.color} position={[0, -0.06, 0.02]} />
          </group>
        );
      })}
    </group>
  );
}
