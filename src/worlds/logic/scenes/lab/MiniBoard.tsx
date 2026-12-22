import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { Package, type Casing } from './Chip.tsx';
import { FACE_TILT } from './Readout.tsx';

export interface Socket {
  readonly name: string;
  readonly filled: boolean;
  readonly casing: Casing;
}

const W = 3.4;
const ROW = 0.72;

/** A module goes from the bench into its socket, or is there from the start. */
function Plug({ socket, y, from }: { socket: Socket; y: number; from: V3 }) {
  const body = useRef<THREE.Group>(null);
  const had = useRef(socket.filled);
  const t = useRef(1);
  if (socket.filled && !had.current) {
    had.current = true;
    t.current = stageBridge.motionReduced() ? 1 : -1.2;
  }
  if (!socket.filled) had.current = false;
  useFrame((_, dt) => {
    const g = body.current;
    if (!g || t.current >= 1) return;
    const was = t.current;
    t.current = Math.min(1, t.current + dt / 1.05);
    const k = Math.max(0, t.current);
    const e = k * k * (3 - 2 * k);
    const born = Math.min(1, Math.max(0, (t.current + 0.6) / 0.35));
    g.visible = born > 0;
    // lined up over the socket first, then pushed home
    const push = Math.min(1, Math.max(0, (k - 0.82) / 0.18));
    g.position.set(from[0] * (1 - e), from[1] * (1 - e), 0.1 + from[2] * (1 - e) + (1 - push) * 0.55);
    g.scale.setScalar(born * (1 + (1 - e) * 0.8));
    if (was < 0 && t.current >= 0) sfx('whoosh', { gain: 0.6 });
    if (t.current >= 1) sfx('press');
  });
  return (
    <group position={[0, y, 0]}>
      <Block mat="blackSteel" size={[W - 0.5, ROW - 0.16, 0.08]} position={[0, 0, 0.02]} cast={false} />
      {socket.filled ? (
        <group ref={body} position={[0, 0, 0.1]}>
          <group rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.04]}>
            <Package name={socket.name} w={W - 0.66} d={0.56} h={0.2} ink={0.56} casing={socket.casing} />
          </group>
        </group>
      ) : (
        <Engraving text={socket.name} height={0.56} color="#6fa3a6" position={[0, 0, 0.066]} />
      )}
    </group>
  );
}

/** The main board before it is needed: a socket for every big part, filled one act at a time. */
export function MiniBoard({ position, sockets, from }: { position: V3; sockets: readonly Socket[]; from: V3 }) {
  const h = sockets.length * ROW + 0.8;
  return (
    <group position={[...position]}>
      <Block mat="brass" size={[W - 0.8, 0.26, 1.3]} position={[0, 0.13, -0.6]} />
      <group position={[0, h * 0.41 + 0.2, -0.3]} rotation={[FACE_TILT, 0, 0]}>
        <Block mat="enamel" tint="#0e3036" size={[W, h, 0.14]} position={[0, 0, -0.07]} bevel={0.04} />
        <Engraving text="主板" height={0.56} color="#dfe9ea" weight={700} position={[0, h / 2 - 0.38, 0.012]} />
        {sockets.map((s, i) => (
          <Plug key={s.name} socket={s} y={h / 2 - 0.72 - (i + 0.5) * ROW} from={from} />
        ))}
      </group>
    </group>
  );
}
