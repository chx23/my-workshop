import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { ProcSpec } from '../../engine/scheduler.ts';
import { RUSH_LOAD, WORKLOADS } from '../../levels/O04.runtime.ts';
import { taskTint } from '../parts.tsx';
import { LANE_W, LANE_X, RACK_AT } from './layout.ts';

const PITCH = 0.4;
const X0 = 9.35;
const X1 = LANE_X + LANE_W - 1.6;

interface Rush {
  readonly on: boolean;
  readonly live: boolean;
  readonly onPress: () => void;
}

/** A plate beside the shortest rod: puts a long job in front of the queue, or takes it away again. */
function RushPlate({ rush, y }: { rush: Rush; y: number }) {
  const { hot, handlers } = useHot(rush.live);
  return (
    <group position={[16.3, y, hot ? 0.16 : 0.1]} {...handlers} onClick={rush.live ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), rush.onPress())) : undefined}>
      <Block mat="brass" size={[3.3, 0.42, 0.1]} bevel={0.04} />
      <Block mat="ceramic" tint={rush.on ? '#efcf8c' : '#e6dbc0'} size={[3.2, 0.34, 0.1]} position={[0, 0, 0.02]} bevel={0.03} cast={false} />
      <Engraving text={rush.on ? `P1 换回 ${WORKLOADS[2].procs[0].bursts[0]} 格` : `P1 换成 ${RUSH_LOAD.procs[0].bursts[0]} 格`} height={0.4} weight={700} color="#1b1206" position={[0, 0, 0.08]} />
    </group>
  );
}

/** The jobs as rods on a sloping rack: how long each one is, and when it arrives, on the scale of the shafts above. */
export function Rack({ procs, scale, name, rush }: { procs: readonly ProcSpec[]; scale: number; name: string | null; rush: Rush | null }) {
  const h = 4 * PITCH + 0.34;
  return (
    <group position={[...RACK_AT]} rotation={[-0.5, 0, 0]}>
      <Block mat="walnut" tint="#9a7c60" size={[X1 - X0, h, 0.16]} position={[(X0 + X1) / 2, 0, -0.12]} bevel={0.05} />
      <Block mat="brass" size={[0.05, h - 0.2, 0.04]} position={[LANE_X, 0, -0.03]} cast={false} />
      {[X0 + 0.5, X1 - 0.5].map((x) => (
        <Block key={x} mat="iron" size={[0.24, 1.3, 0.3]} position={[x, -0.62, -0.62]} rotation={[0.5, 0, 0]} />
      ))}
      {rush ? <RushPlate rush={rush} y={h / 2 - 0.4 - 3 * PITCH} /> : null}
      {procs.map((p, i) => {
        const y = h / 2 - 0.4 - i * PITCH;
        const w = p.bursts[0] * scale;
        const x = LANE_X + p.arrival * scale;
        return (
          <group key={p.id} position={[0, y, 0]}>
            <Engraving text={`${p.id}　${p.bursts[0]} 格${p.arrival ? `，${p.arrival} 时到` : ''}`} height={0.42} weight={700} color="#f0e2c4" position={[X0 + 0.24, 0, -0.03]} align="left" />
            <mesh material={material('enamel', taskTint(i))} position={[x + w / 2, 0, 0.1]} rotation={[Math.PI / 6, 0, Math.PI / 2]} castShadow receiveShadow>
              <cylinderGeometry args={[0.19, 0.19, w - 0.03, 6]} />
            </mesh>
            {name && i === 0 ? <Engraving text={name} height={0.4} weight={700} color="#1b1206" position={[x + w / 2, 0.02, 0.285]} /> : null}
          </group>
        );
      })}
    </group>
  );
}
