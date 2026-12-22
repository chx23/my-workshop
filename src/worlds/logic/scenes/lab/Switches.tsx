import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Label, type V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { Inputs } from '../../engine/contracts.ts';
import type { BoardPlan } from './boardPlan.ts';
import { PANEL_D, PANEL_TILT, panelAt } from './layout.ts';

const nut = new THREE.CylinderGeometry(0.3, 0.32, 0.1, 6);
const bush = new THREE.CylinderGeometry(0.17, 0.19, 0.2, 20);
const bat = new THREE.CylinderGeometry(0.115, 0.06, 0.78, 16);
const tip = new THREE.SphereGeometry(0.118, 18, 12);
const lens = new THREE.SphereGeometry(0.12, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
export const LED_ON = new THREE.MeshStandardMaterial({ color: '#ffc45e', emissive: '#ffae2b', emissiveIntensity: 2.4, roughness: 0.3 });
export const LED_OFF = new THREE.MeshStandardMaterial({ color: '#4b2a18', emissive: '#ff8c1a', emissiveIntensity: 0.04, roughness: 0.3 });
const nubOn = new THREE.MeshStandardMaterial({ color: '#fff6df', emissive: '#ffb547', emissiveIntensity: 0.35, roughness: 0.4 });
const nubOff = new THREE.MeshStandardMaterial({ color: '#cfd3d2', roughness: 0.5 });
const nubGeometry = new THREE.BoxGeometry(0.2, 0.14, 0.26);
const slot = new THREE.MeshStandardMaterial({ color: '#2a0d0b', roughness: 0.9 });

/** A panel toggle switch: up (away) is 1. Click it, or flick it with a drag. */
export function BatSwitch({ position, on, disabled, onSet }: { position: V3; on: boolean; disabled: boolean; onSet: (on: boolean) => void }) {
  const arm = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const start = useBenchDrag(!disabled);
  const tilt = useSpring(on ? -0.5 : 0.5, 620, 30);
  useFrame(() => {
    arm.current!.rotation.x = tilt.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const y = arm.current!.getWorldPosition(new THREE.Vector3()).y + 0.4;
    let z0: number | null = null;
    let sent = on;
    let moved = false;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -y),
      move(p) {
        z0 ??= p.z;
        const d = p.z - z0;
        if (Math.abs(d) < 0.16) return;
        moved = true;
        const next = d < 0;
        if (next !== sent) {
          sent = next;
          sfx('relay');
          onSet(next);
        }
      },
      finish(commit) {
        if (commit && !moved) {
          sfx('relay');
          onSet(!on);
        }
      },
    });
  };
  return (
    <group position={[...position]}>
      <mesh geometry={nut} material={material('steel')} position={[0, 0.05, 0]} castShadow receiveShadow />
      <mesh geometry={bush} material={material('brass')} position={[0, 0.14, 0]} castShadow />
      {/* low enough to leave the pin behind the switch free to be grabbed */}
      <mesh visible={false} position={[0, 0.38, 0.1]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <boxGeometry args={[0.95, 0.76, 1]} />
      </mesh>
      <group ref={arm} position={[0, 0.2, 0]}>
        <mesh geometry={bat} material={material('aluminium', hot ? '#fff2d0' : undefined)} position={[0, 0.38, 0]} castShadow />
        <mesh geometry={tip} material={material('aluminium', hot ? '#fff2d0' : undefined)} position={[0, 0.77, 0]} castShadow />
      </group>
      <mesh geometry={lens} material={on ? LED_ON : LED_OFF} position={[0, 0.01, -0.62]} />
    </group>
  );
}

function Nub({ x, on, weight }: { x: number; on: boolean; weight: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const z = useSpring(on ? -0.15 : 0.15, 700, 32);
  useFrame(() => {
    ref.current!.position.z = z.current;
  });
  return (
    <group position={[x, 0.3, 0]} userData={{ weight }}>
      <mesh material={slot}>
        <boxGeometry args={[0.24, 0.02, 0.62]} />
      </mesh>
      <mesh ref={ref} geometry={nubGeometry} material={on ? nubOn : nubOff} position={[0, 0.07, on ? -0.15 : 0.15]} castShadow />
    </group>
  );
}

/** A DIP switch block for a bus: one slider per bit, highest bit on the left. Click a slider, or sweep across several. */
export function DipSwitch({ position, bits, value, disabled, onSet }: { position: V3; bits: number; value: number; disabled: boolean; onSet: (value: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled);
  const start = useBenchDrag(!disabled);
  const pitch = 0.33;
  const w = bits * pitch + 0.2;
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, g.localToWorld(new THREE.Vector3(0, 0.38, 0)));
    let paint: number | null = null;
    let v = value;
    start(e, {
      plane,
      move(p) {
        const x = g.worldToLocal(p.clone()).x;
        const i = Math.floor(x / pitch + bits / 2);
        if (i < 0 || i >= bits) return;
        const mask = 2 ** (bits - 1 - i);
        const now = Math.floor(v / mask) % 2;
        paint ??= now ? 0 : 1;
        if (now === paint) return;
        v += paint ? mask : -mask;
        sfx('tick');
        onSet(v);
      },
      finish: () => undefined,
    });
  };
  return (
    <group ref={root} position={[...position]}>
      <Block mat="enamel" tint={hot ? '#c8402f' : '#a8332a'} size={[w, 0.3, 1.06]} position={[0, 0.15, 0]} bevel={0.04} />
      {Array.from({ length: bits }, (_, i) => {
        const weight = 2 ** (bits - 1 - i);
        return <Nub key={i} x={(i - (bits - 1) / 2) * pitch} on={Math.floor(value / weight) % 2 === 1} weight={weight} />;
      })}
      <mesh visible={false} position={[0, 0.3, 0.1]} {...handlers} onPointerDown={disabled ? undefined : down} userData={{ bits, pitch }}>
        <boxGeometry args={[bits * pitch + 0.06, 0.3, 1]} />
      </mesh>
    </group>
  );
}

/** The sloping switch panel along the front edge of the board. The board's own INPUT pins, by hand. */
export function SwitchPanel({ plan, z, values, disabled, tags, untagged, onSet }: { plan: BoardPlan; z: number; values: Inputs; disabled: boolean; tags: boolean; /** Places where something stands in front of the panel. */ untagged?: (x: number) => boolean; onSet: (port: string, value: number) => void }) {
  const w = plan.width + 0.7;
  return (
    <group position={panelAt(z)}>
      <group rotation={[PANEL_TILT, 0, 0]}>
        <Block mat="aluminium" tint="#b6bec4" size={[w, 0.3, PANEL_D]} position={[0, 0.05, 0]} bevel={0.05} />
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={rivet} material={material('blackSteel')} position={[s * (w / 2 - 0.2), 0.21, 0.82]} />
        ))}
        {plan.inputs.map((p) => {
          const bits = p.node.bits ?? 1;
          const v = values[p.node.id] ?? 0;
          return (
            <group key={p.node.id} position={[p.x, 0.2, 0]} userData={{ input: p.node.id }}>
              {bits === 1 ? (
                <BatSwitch position={[0, 0, -0.12]} on={v === 1} disabled={disabled} onSet={(on) => onSet(p.node.id, on ? 1 : 0)} />
              ) : (
                <DipSwitch position={[0, 0, -0.24]} bits={bits} value={v} disabled={disabled} onSet={(n) => onSet(p.node.id, n)} />
              )}
              {tags && !untagged?.(p.x) ? (
                <Label position={[0, 0.12, 0.72]} size="sm" tone={v ? 'gold' : 'default'}>
                  {`${p.node.alias ?? p.node.id} = ${bits === 16 ? `0x${v.toString(16).toUpperCase().padStart(4, '0')}` : v}`}
                </Label>
              ) : (
                <Engraving text={`${p.node.id}${bits > 1 ? ` ${bits === 16 ? `0x${v.toString(16).toUpperCase().padStart(4, '0')}` : v}` : ''}`} height={0.52} color="#14181b" weight={700} position={[0, 0.012, 0.66]} rotation={[-Math.PI / 2, 0, 0]} />
              )}
            </group>
          );
        })}
      </group>
      <Block mat="blackSteel" size={[w - 0.2, 0.3, PANEL_D - 0.7]} position={[0, -0.14, -0.2]} />
    </group>
  );
}
const rivet = new THREE.CylinderGeometry(0.08, 0.09, 0.05, 14);
