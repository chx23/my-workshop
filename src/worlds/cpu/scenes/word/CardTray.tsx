import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { CodeCard } from '../../levels/riscPlay.ts';
import { FLAT } from '../hall/parts.tsx';
import { cardSpot } from './layout.ts';

/** Instruction cards lying on the desk. Drag one onto the rack, or press it to send it to the mark. */

const W = 2.6;
const D = 0.8;
export function CardTray({ cards, placed, beside, live, onPut, onTake, rowAt }: {
  cards: readonly CodeCard[];
  placed: readonly boolean[];
  beside?: boolean;
  live: boolean;
  onPut: (card: number, under?: number) => void;
  onTake: (card: number) => void;
  rowAt: { current: ((ray: THREE.Ray) => number | null) | null };
}) {
  return (
    <group>
      {cards.map((c, i) => (
        <Card key={i} card={c} at={cardSpot(i, cards.length, beside)} placed={placed[i]} live={live} onPut={(under) => onPut(i, under)} onTake={() => onTake(i)} rowAt={rowAt} />
      ))}
    </group>
  );
}

function Card({ card, at, placed, live, onPut, onTake, rowAt }: { card: CodeCard; at: V3; placed: boolean; live: boolean; onPut: (under?: number) => void; onTake: () => void; rowAt: { current: ((ray: THREE.Ray) => number | null) | null } }) {
  const root = useRef<THREE.Group>(null);
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const { hot, handlers } = useHot(live, placed ? 'pointer' : 'grab');
  const start = useBenchDrag(live && !placed);
  const [held, setHeld] = useState(false);
  const goal = useRef(new THREE.Vector3());
  const lift = useSpring(placed ? 0.02 : hot ? 0.2 : 0.1, 420, 24);
  useFrame((_, dt) => {
    const g = ref.current!;
    if (held) g.position.lerp(goal.current, 1 - Math.exp(-24 * Math.min(dt, 0.05)));
    else {
      g.position.x += (0 - g.position.x) * Math.min(1, dt * 14);
      g.position.z += (0 - g.position.z) * Math.min(1, dt * 14);
      g.position.y += (lift.current - g.position.y) * Math.min(1, dt * 18);
    }
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const face = camera.getWorldDirection(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(face, e.point);
    const from = e.point.clone();
    const local = g.worldToLocal(e.point.clone());
    const grip = new THREE.Vector3(local.x, 0, local.z);
    let moved = false;
    const at3 = new THREE.Vector3();
    start(e, {
      plane,
      move(p) {
        if (!moved && p.distanceTo(from) < 0.18) return;
        if (!moved) {
          moved = true;
          sfx('pluck', { gain: 0.6 });
          setHeld(true);
        }
        at3.copy(p);
        goal.current.copy(g.worldToLocal(p.clone())).sub(grip);
        goal.current.y = Math.max(0.2, goal.current.y + 0.1);
      },
      finish(commit) {
        setHeld(false);
        if (!commit) return;
        if (!moved) {
          sfx('press');
          return onPut();
        }
        const line = rowAt.current?.(new THREE.Ray(camera.position.clone(), at3.sub(camera.position).normalize())) ?? null;
        if (line === null) return sfx('whoosh', { gain: 0.4 });
        sfx('arrive', { gain: 0.6 });
        onPut(line);
      },
    });
  };
  const code = (card.code.length > 2 ? [card.code[0], `${card.code[1]} …`] : card.code).map((c) => c.replace(/, /g, ',').replace(/ \+ /g, '+'));
  return (
    <group ref={root} position={[...at]}>
      <Block mat="felt" tint="#51473a" size={[W + 0.06, 0.05, D + 0.06]} bevel={0.02} cast={false} />
      <group ref={ref} position={[0, 0.1, 0]} {...handlers} onPointerDown={live && !placed ? down : undefined} onClick={(e) => (e.stopPropagation(), placed && live && e.delta < 6 && (sfx('pluck', { gain: 0.5 }), onTake()))}>
        {placed ? (
          <group>
            <mesh visible={false}>
              <boxGeometry args={[W, 0.1, D]} />
            </mesh>
            <Engraving text="已放上，点这里取回" height={0.28} color="#d9caa4" position={[0, 0.03, 0]} rotation={FLAT} />
          </group>
        ) : (
          <group>
            <Block mat="enamel" tint={held || hot ? '#ffd08a' : '#f0b76c'} size={[W, 0.1, D]} bevel={0.04} />
            <Engraving text={card.note} height={0.312} weight={700} color="#1f1406" position={[-W / 2 + 0.05, 0.055, code.length > 1 ? -0.235 : -0.17]} rotation={FLAT} align="left" />
            {code.map((c, i) => (
              <Engraving key={i} mono text={c} height={Math.min(0.31, (W - 0.07) / (c.length * 0.6))} weight={600} color="#4a2c0a" position={[-W / 2 + 0.05, 0.055, code.length > 1 ? 0.02 + i * 0.245 : 0.16]} rotation={FLAT} align="left" />
            ))}
          </group>
        )}
      </group>
    </group>
  );
}
