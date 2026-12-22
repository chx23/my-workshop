import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { MpNeuronParams } from '../../levels/neuralLevels.ts';
import { PITCH } from './layout.ts';
import { paramsNear, poseOf, wrap, type PanePose } from './pose.ts';

/**
 * The dividing pane: a sheet of glass in a brass frame, standing on the board. Take the glass to
 * slide it, take a post to swing it. The side with the amber edge is where the neuron answers 1.
 */
const LENGTH = 5.9;
const TALL = 1.55;

export function Pane({ params, live = false, tint, tall = TALL, length = LENGTH, onChange }: { params: MpNeuronParams; live?: boolean; tint?: string; tall?: number; length?: number; onChange?: (p: MpNeuronParams) => void }) {
  const ref = useRef<THREE.Group>(null);
  const pose = poseOf(params);
  const last = useRef(pose ?? { turn: 0, off: 0 });
  if (pose) last.current = { turn: last.current.turn + wrap(pose.turn - last.current.turn), off: pose.off };
  const [held, setHeld] = useState(false);
  const turn = useSpring(last.current.turn, held ? 420 : 130, held ? 40 : 20);
  const off = useSpring(last.current.off, held ? 420 : 130, held ? 40 : 20);
  // both weights at zero: no line left, the pane sinks out of the way
  const sink = useSpring(pose ? 0 : 1, 90, 20);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  useFrame(() => {
    const g = ref.current!;
    const c = Math.cos(turn.current);
    const s = Math.sin(turn.current);
    g.position.set(-off.current * c * PITCH, 0.32 - sink.current * (tall + 0.4), off.current * s * PITCH);
    g.rotation.y = turn.current;
    g.visible = sink.current < 0.98;
  });
  const grab = (e: ThreeEvent<PointerEvent>, end: boolean) => {
    if (!onChange) return;
    const board = ref.current!.parent!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), e.point);
    const from = { ...last.current };
    const pivot = [-from.off * Math.cos(from.turn), -from.off * Math.sin(from.turn)] as const;
    const here = (p: THREE.Vector3) => {
      const q = board.worldToLocal(p.clone());
      return [q.x / PITCH, -q.z / PITCH] as const;
    };
    const p0 = here(e.point);
    const a0 = Math.atan2(p0[1] - pivot[1], p0[0] - pivot[0]);
    let sent = '';
    setHeld(true);
    sfx('press', { gain: 0.5 });
    start(e, {
      plane,
      move(p) {
        const q = here(p);
        let want: PanePose;
        if (end) {
          const a = from.turn + wrap(Math.atan2(q[1] - pivot[1], q[0] - pivot[0]) - a0);
          want = { turn: a, off: -(pivot[0] * Math.cos(a) + pivot[1] * Math.sin(a)) };
        } else want = { turn: from.turn, off: from.off - ((q[0] - p0[0]) * Math.cos(from.turn) + (q[1] - p0[1]) * Math.sin(from.turn)) };
        const next = paramsNear(want);
        const key = `${next.w1} ${next.w2} ${next.b}`;
        if (key === sent) return;
        if (sent) sfx('tick', { gain: 0.5 });
        sent = key;
        onChange(next);
      },
      finish: () => setHeld(false),
    });
  };
  const brass = hot || held ? '#f3cf8c' : undefined;
  return (
    // local x is the pane's normal, pointing to the side that answers 1
    <group ref={ref}>
      <mesh position={[0, tall / 2 + 0.1, 0]} material={material('glass', tint ?? '#cfe6f2')} renderOrder={3}>
        <boxGeometry args={[0.07, tall, length]} />
      </mesh>
      <Block mat="brass" tint={brass} size={[0.17, 0.1, length + 0.2]} position={[0, 0.06, 0]} bevel={0.03} />
      <Block mat="brass" tint={brass} size={[0.13, 0.08, length + 0.2]} position={[0, tall + 0.12, 0]} bevel={0.03} />
      <mesh position={[0.1, 0.07, 0]}>
        <boxGeometry args={[0.05, 0.08, length - 0.2]} />
        <meshBasicMaterial color="#ffc04a" toneMapped={false} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s} position={[0, 0, (s * (length + 0.2)) / 2]}>
          <mesh position={[0, tall / 2 + 0.1, 0]} material={material('brass', brass)} castShadow>
            <cylinderGeometry args={[0.07, 0.09, tall + 0.2, 20]} />
          </mesh>
          {live || onChange ? (
            <group {...handlers} onPointerDown={live ? (e) => grab(e, true) : undefined}>
              <mesh position={[0, tall + 0.36, 0]} castShadow material={material('enamel', hot || held ? '#f08a4a' : '#d9662b')}>
                <sphereGeometry args={[0.2, 28, 20]} />
              </mesh>
              <mesh visible={false} position={[0, tall * 0.7, 0]}>
                <boxGeometry args={[0.8, tall + 0.9, 0.8]} />
              </mesh>
            </group>
          ) : null}
        </group>
      ))}
      {onChange ? (
        <mesh visible={false} position={[0, tall / 2 + 0.2, 0]} {...handlers} onPointerDown={live ? (e) => grab(e, false) : undefined}>
          <boxGeometry args={[0.5, tall + 0.3, length - 0.9]} />
        </mesh>
      ) : null}
    </group>
  );
}
