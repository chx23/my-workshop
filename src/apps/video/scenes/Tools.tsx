import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import type { Kind } from '../engine/codec.ts';
import type { Tool } from '../model.ts';
import { filmHeight, pictureAt, placeOn, poseAt, STRIP_Y, type Track } from './layout.ts';
import { TONE } from './Marks.tsx';
import { sightPlane, useSight } from './Strip.tsx';

const NAME: Readonly<Record<Tool, string>> = { I: 'I 帧', P: 'P 帧', B: 'B 帧', BBP: '一次夹三张', cut: '剪刀' };
/** How far from the eye a carried thing floats: in front of everything else. */
const NEAR = 10.5;

/** A spring clip. Its letter is cast into the back. */
function ClipModel({ kind, at = 0 }: { kind: Kind; at?: number }) {
  return (
    <group position={[at, 0, 0]}>
      <Block mat="enamel" tint={TONE[kind]} size={[0.46, 0.56, 0.16]} bevel={0.06} />
      <Block mat="steel" size={[0.3, 0.12, 0.24]} position={[0, 0.3, 0]} bevel={0.04} />
      <Engraving text={kind} mono height={0.46} weight={700} color="#0b0d11" position={[0, -0.05, 0.085]} />
    </group>
  );
}
/** `shut` 1 closes the blades. */
function ScissorsModel({ shut }: { shut: { readonly current: number } }) {
  const a = useRef<THREE.Group>(null), b = useRef<THREE.Group>(null);
  useFrame(() => {
    const open = 0.36 * (1 - shut.current);
    a.current!.rotation.z = open;
    b.current!.rotation.z = -open;
  });
  return (
    <group>
      {[a, b].map((r, i) => (
        <group key={i} ref={r} position={[0, 0, i * 0.05]}>
          <Block mat="steel" size={[0.1, 0.72, 0.04]} position={[(i ? -1 : 1) * 0.02, 0.36, 0]} bevel={0.018} />
          <Block mat="enamel" tint="#c9452c" size={[0.09, 0.34, 0.07]} position={[(i ? -1 : 1) * 0.04, -0.18, 0]} rotation={[0, 0, (i ? -1 : 1) * 0.22]} bevel={0.03} />
          <mesh material={material('enamel', '#c9452c')} position={[(i ? -1 : 1) * 0.13, -0.46, 0]}>
            <torusGeometry args={[0.14, 0.045, 12, 28]} />
          </mesh>
        </group>
      ))}
      <mesh material={material('brass')} position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.06, 16]} />
      </mesh>
    </group>
  );
}
export const ToolModel = ({ tool, shut }: { tool: Tool; shut: { readonly current: number } }): ReactNode =>
  tool === 'cut' ? <ScissorsModel shut={shut} /> : tool === 'BBP' ? [...tool].map((k, i) => <ClipModel key={i} kind={k as Kind} at={(i - 1) * 0.52} />) : <ClipModel kind={tool} />;

export interface Carry {
  readonly tool: Tool;
  /** The picture under the hand. */
  readonly at: number | null;
}

/** One hand for all tools: press one, carry it to a picture, let go. A plain press only takes it up. */
export function useCarry({ track, tools, live, root, onDrop, onTake }: { track: Track; tools: readonly Tool[]; live: boolean; root: RefObject<THREE.Group | null>; onDrop: (tool: Tool, at: number) => void; onTake: (tool: Tool) => void }) {
  const { camera } = useThree();
  const [carry, setCarry] = useState<Carry | null>(null);
  const ghost = useRef<THREE.Group>(null), place = useRef(new THREE.Vector3());
  const start = useBenchDrag(live), sight = useSight();
  const down = (tool: Tool) => (e: ThreeEvent<PointerEvent>) => {
    const r = root.current!, first = new THREE.Vector3();
    let at: number | null = null, asked = false, moved = false;
    start(e, {
      plane: sightPlane(r),
      move(p) {
        if (!asked) (asked = true), first.copy(p);
        const q = sight(r, p), over = Math.abs(q.y - STRIP_Y + 0.35) < 1.45 ? pictureAt(track, q.s) : null;
        if (!moved && first.distanceTo(p) < 0.14) return;
        if (!moved || over !== at) {
          if (over !== null) sfx('tick', { gain: 0.4 });
          setCarry({ tool, at: over });
        }
        moved = true;
        at = over;
        place.current.copy(p).sub(camera.position).setLength(NEAR).add(camera.position);
      },
      finish(commit) {
        setCarry(null);
        if (!moved) onTake(tool);
        else if (commit && at !== null) onDrop(tool, at);
      },
    });
  };
  useFrame(() => {
    const g = ghost.current, r = root.current;
    if (!g || !r) return;
    g.position.copy(r.worldToLocal(place.current.clone()));
    g.quaternion.copy(camera.quaternion);
  });
  const shut = useSpring(carry?.at === null || carry === null ? 0.15 : 0.55, 200, 18);
  // every tool hangs ready from the start: nothing new has to be built while the hand moves
  const hand = (
    <group ref={ghost} scale={0.62} visible={carry !== null}>
      {tools.map((tool) => (
        // above the finger, the first clip of three over the picture it will go to
        <group key={tool} visible={carry?.tool === tool} position={[tool === 'BBP' ? 0.52 : 0, tool === 'cut' ? 0.3 : 0.62, 0]}>
          <ToolModel tool={tool} shut={shut} />
        </group>
      ))}
    </group>
  );
  return { carry, down, hand };
}

/** A tray on the desk with one tool in it. */
export function ToolBox({ position, tool, taken, away, disabled, hidden = false, onDown, width = 1.2 }: { position: V3; tool: Tool; /** In the hand of the player. */ taken: boolean; away: boolean; disabled: boolean; hidden?: boolean; onDown: (e: ThreeEvent<PointerEvent>) => void; width?: number }) {
  const { hot, handlers } = useHot(!disabled, 'grab');
  const lift = useSpring(taken ? 0.34 : hot ? 0.12 : 0, 260, 20), g = useRef<THREE.Group>(null), shut = useRef(0.2);
  useFrame(() => {
    g.current!.position.y = 0.42 + lift.current;
  });
  return (
    <group position={[...position]} visible={!hidden}>
      <Block mat="blackSteel" size={[width, 0.1, 1.5]} position={[0, 0.03, 0]} bevel={0.05} />
      <mesh position={[0, 0.085, 0.72]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width * 0.86, 0.05]} />
        <meshBasicMaterial color={taken ? '#ffc466' : '#2c373b'} toneMapped={false} />
      </mesh>
      <Engraving text={NAME[tool]} height={0.34} weight={600} color={disabled ? '#6b7a7f' : '#cfd8da'} position={[0, 0.09, 0.47]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh visible={false} position={[0, 0.4, 0]} {...handlers} onPointerDown={disabled ? undefined : onDown}>
        <boxGeometry args={[width, 0.9, 1.5]} />
      </mesh>
      <group ref={g} position={[0, 0.42, -0.24]} rotation={[-0.75, 0, tool === 'cut' ? -0.5 : 0]} visible={!away}>
        <ToolModel tool={tool} shut={shut} />
      </group>
    </group>
  );
}

/** The place a carried or chosen tool would take: a frame of light around one picture, or three. */
export function Aim({ track, at, span = 1, most = 1, color }: { track: Track; at: number | null; span?: number; most?: number; color: string }) {
  const h = filmHeight(track) / 2 + 0.03, w = track.pitch / 2 - 0.02;
  return (
    <group>
      {Array.from({ length: most }, (_, k) => {
        const i = Math.min(track.length - 1, (at ?? 0) + k), p = poseAt(placeOn(track, i));
        return (
          <group key={k} visible={at !== null && k < span && at + k < track.length} position={[p.x, STRIP_Y, p.z + 0.06]} rotation={[0, p.yaw, 0]}>
            {([[0, h, w * 2, 0.045], [0, -h, w * 2, 0.045], [-w, 0, 0.045, h * 2], [w, 0, 0.045, h * 2]] as const).map(([x, y, a, b]) => (
              <mesh key={`${x},${y}`} position={[x, y, 0]} raycast={() => undefined}>
                <planeGeometry args={[a, b]} />
                <meshBasicMaterial color={color} toneMapped={false} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

/** A little flag on the picture somebody bets on. */
export function Flag({ track, at }: { track: Track; at: number | null }) {
  const x = useSpring(placeOn(track, at ?? 0), 200, 22), g = useRef<THREE.Group>(null);
  useFrame(() => {
    const p = poseAt(x.current);
    g.current!.position.set(p.x, STRIP_Y + filmHeight(track) / 2, p.z + 0.1);
    g.current!.rotation.y = p.yaw;
  });
  return (
    <group ref={g} visible={at !== null}>
      <mesh material={material('steel')} position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.9, 10]} />
      </mesh>
      <Block mat="enamel" tint="#d8a33c" size={[0.62, 0.5, 0.05]} position={[0.31, 0.68, 0]} bevel={0.03} />
      <Engraving text="？" height={0.46} weight={700} color="#120c02" position={[0.31, 0.68, 0.03]} />
    </group>
  );
}
