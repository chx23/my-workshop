import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { ComponentLibrary } from '../../engine/contracts.ts';
import type { TrayPart } from '../../levels/kit.ts';
import { chipName, textWidth } from './boardPlan.ts';
import { Package } from './Chip.tsx';
import { TRAY, wells } from './layout.ts';

export function partName(p: TrayPart, library: ComponentLibrary): string {
  const label = p.componentKey ? (library[p.componentKey]?.name ?? '芯片') : p.kind;
  const base = chipName({ id: p.id, type: p.kind, label, componentKey: p.componentKey, value: p.value, position: { x: 0, y: 0 } });
  if (p.kind === 'CONST') return `常量 ${p.value ?? 1}`;
  return p.bits && p.bits > 1 && p.kind !== 'RAM' && p.kind !== 'ROM' ? `${base} ${p.bits} 位` : base;
}

/** One part in its well. Click it to have it placed, or carry it over the board and let go. */
function Well({ part, name, x, z, w, d, disabled, onPlace, onCarry }: { part: TrayPart; name: string; x: number; z: number; w: number; d: number; disabled: boolean; onPlace: (at: THREE.Vector3 | null) => void; onCarry: (at: THREE.Vector3 | null) => void }) {
  const body = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const start = useBenchDrag(!disabled);
  const hand = useRef(new THREE.Vector3());
  const [held, setHeld] = useState(false);
  const at = useRef(new THREE.Vector3());
  useFrame((_, dt) => {
    const g = body.current!;
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-(held ? 30 : 13) * Math.min(dt, 0.05));
    at.current.lerp(held ? hand.current : hot ? LIFT : REST, k);
    g.position.copy(at.current);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const parent = body.current!.parent!;
    const world = parent.getWorldPosition(new THREE.Vector3());
    let first: THREE.Vector3 | null = null;
    let moved = false;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -(world.y + 0.9)),
      move(p) {
        first ??= p.clone();
        if (!moved && p.distanceTo(first) < 0.3) return;
        if (!moved) {
          moved = true;
          setHeld(true);
          sfx('pluck', { gain: 0.5 });
        }
        hand.current.set(p.x - world.x, 0.9, p.z - world.z);
        onCarry(p);
      },
      finish(commit) {
        setHeld(false);
        onCarry(null);
        if (!commit) return;
        if (moved) onPlace(hand.current.clone().add(world));
        else {
          sfx('press', { gain: 0.6 });
          onPlace(null);
        }
      },
    });
  };
  const cw = Math.min(w - 0.16, Math.max(1.1, textWidth(name) * 0.54 + 0.34));
  return (
    <group position={[x, 0, z]}>
      <Block mat="rubber" tint="#1b2326" size={[w - 0.12, 0.05, d - 0.12]} position={[0, 0.16, 0]} cast={false} />
      <group position={[0, 0.2, 0]}>
        <group ref={body} {...handlers} onPointerDown={disabled ? undefined : down} userData={{ tray: part.id }}>
          <Package name={name} w={cw} d={Math.min(0.92, d - 0.36)} h={0.32} casing={part.own ? 'own' : part.kind === 'COMPONENT' ? 'given' : 'gate'} legs={Math.max(3, Math.round(cw / 0.42))} />
          <mesh visible={false} position={[0, 0.2, 0]}>
            <boxGeometry args={[w - 0.14, 0.5, d - 0.1]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
const REST = new THREE.Vector3(0, 0, 0);
const LIFT = new THREE.Vector3(0, 0.14, 0);

/** The tray of parts for this board. Chips the player sealed lie here in ceramic with a gilded lid. */
export function PartsTray({ parts, library, disabled, onPlace, onCarry }: { parts: readonly TrayPart[]; library: ComponentLibrary; disabled: boolean; onPlace: (part: TrayPart, at: THREE.Vector3 | null) => void; onCarry: (at: THREE.Vector3 | null) => void }) {
  const { rows, cols, w, d, at } = wells(parts.length);
  return (
    <group>
      <Block mat="walnut" tint="#c9a077" size={[TRAY.width, 0.14, TRAY.depth]} position={[0, 0.07, 0]} bevel={0.03} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="walnut" tint="#c9a077" size={[TRAY.width, 0.34, 0.12]} position={[0, 0.17, s * (TRAY.depth / 2 - 0.06)]} bevel={0.03} />
          <Block mat="walnut" tint="#c9a077" size={[0.12, 0.34, TRAY.depth]} position={[s * (TRAY.width / 2 - 0.06), 0.17, 0]} bevel={0.03} />
        </group>
      ))}
      {parts.map((p, i) => (
        <Well
          key={p.id}
          part={p}
          name={partName(p, library)}
          x={at(i)[0]}
          z={at(i)[1]}
          w={w}
          d={d}
          disabled={disabled}
          onPlace={(spot) => onPlace(p, spot)}
          onCarry={onCarry}
        />
      ))}
      {rows === 1
        ? Array.from({ length: cols - parts.length }, (_, k) => {
            const i = parts.length + k;
            return <Block key={i} mat="rubber" tint="#1b2326" size={[w - 0.12, 0.05, d - 0.12]} position={[at(i)[0], 0.16, 0]} cast={false} />;
          })
        : null}
    </group>
  );
}
