import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import * as THREE from 'three';
import { endOf, filmHeight, poseAt, ROOM, STRIP_Y, type Track } from './layout.ts';
import { bar, bent } from './Marks.tsx';

/** The light table: a bent pane of milk glass between two rails. The film lies in front of it. */
export function Rack({ track }: { track: Track }) {
  const h = filmHeight(track) / 2;
  const { glass, top, low, lamp } = useParts(() => ({
    glass: bent(track, STRIP_Y - h, STRIP_Y + h, -0.1),
    top: bar(track, STRIP_Y + h + 0.03, STRIP_Y + h + 0.13, -0.24, 0.02),
    low: bar(track, STRIP_Y - h - 0.13, STRIP_Y - h - 0.03, -0.24, 0.02),
    lamp: new THREE.MeshBasicMaterial({ color: '#e8d9b8' }),
  }));
  const end = endOf(track) + 0.1;
  return (
    <group>
      <mesh geometry={glass} material={lamp} raycast={() => undefined} />
      <mesh geometry={top} material={material('blackSteel')} castShadow />
      <mesh geometry={low} material={material('blackSteel')} castShadow />
      {[-end, end].map((s) => {
        const p = poseAt(s), high = STRIP_Y + h + 0.2 - ROOM.floor;
        return (
          <group key={s} position={[p.x, ROOM.floor, p.z - 0.12]} rotation={[0, p.yaw, 0]}>
            <Block mat="blackSteel" size={[0.24, high, 0.3]} position={[0, high / 2, 0]} bevel={0.05} />
            <Block mat="brass" size={[0.3, 0.14, 0.36]} position={[0, high + 0.02, 0]} bevel={0.04} />
          </group>
        );
      })}
    </group>
  );
}
