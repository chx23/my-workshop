import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { photo, type ArmState } from '../model.ts';
import { read } from '../engine/readers.ts';
import { cellAt, SECONDS } from './layout.ts';
import type { RoundClock } from './ThinkTree.tsx';

type Tint = readonly [number, number, number];

/** Packs feature maps side by side into one small picture, one pixel per number. */
function sheet(values: ArrayLike<number>, maps: number, size: number, tint: Tint, gap = 1): THREE.DataTexture {
  const cols = Math.ceil(Math.sqrt(maps));
  const side = cols * (size + gap) + gap;
  const data = new Uint8Array(side * side * 4);
  // the plate between the maps is solid, so nothing behind it shows through
  for (let i = 0; i < data.length; i += 4) data.set([24, 35, 47, 255], i);
  let top = 1e-6;
  for (let i = 0; i < values.length; i += 1) top = Math.max(top, values[i]);
  for (let m = 0; m < maps; m += 1) {
    const ox = gap + (m % cols) * (size + gap), oy = gap + Math.floor(m / cols) * (size + gap);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const v = (values[(m * size + y) * size + x] / top) ** 0.7;
        const at = ((side - 1 - oy - y) * side + ox + x) * 4;
        data[at] = 7 + (tint[0] - 7) * v;
        data[at + 1] = 11 + (tint[1] - 11) * v;
        data[at + 2] = 20 + (tint[2] - 20) * v;
        data[at + 3] = 255;
      }
    }
  }
  const t = new THREE.DataTexture(data, side, side);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The pictures leave their tiles and hang in two rows in front of the arm. */
const GAP = 1.82;
const spot = (i: number, layer: number) => new THREE.Vector3(1.05 + ((i % 4) - 1.5) * (GAP + layer * 0.05), 4.55 - Math.floor(i / 4) * GAP + layer * 0.03, -0.9 + layer * 0.7);

/**
 * What the network does to each picture, laid out in the air: the photograph, eight maps of
 * strokes and edges, sixteen maps of larger parts. Every pixel is a number it really computed.
 */
export function Vision({ state, clock }: { state: ArmState; clock: RefObject<RoundClock> }) {
  const round = state.run?.round;
  const start = useRef(state.board);
  const stage = state.run?.stage;
  if (stage === 'scan' || !stage) start.current = state.board;
  const cells = useMemo(() => {
    if (!round) return [];
    return start.current.flatMap((digit, cell) => {
      if (!digit) return [];
      const picture = photo(state.ink[digit - 1]);
      const { layers } = read('conv', picture);
      return [{ cell, textures: [sheet(picture, 1, 28, [235, 246, 255]), sheet(layers[0].values, 8, 14, [94, 226, 245]), sheet(layers[1].values, 16, 7, [255, 196, 74])] }];
    });
    // one round, one set of pictures
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  useEffect(() => () => cells.forEach((c) => c.textures.forEach((t) => t.dispose())), [cells]);
  const beams = useMemo(() => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 6), 3)), []);
  useEffect(() => () => beams.dispose(), [beams]);
  const beam = useRef<THREE.LineBasicMaterial>(null);
  const group = useRef<THREE.Group>(null);
  const scratch = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3() }), []);
  useFrame(() => {
    const { stage: s, t } = clock.current;
    const time = s === 'scan' ? t : s === 'read' ? SECONDS.scan + t : s === 'think' ? SECONDS.scan + SECONDS.read + t : -1;
    group.current!.visible = time >= 0;
    if (time < 0) return;
    const { a, b } = scratch;
    const end = SECONDS.scan + SECONDS.read;
    const line = beams.getAttribute('position') as THREE.BufferAttribute;
    cells.forEach(({ cell }, i) => {
      const column = group.current!.children[i];
      const back = THREE.MathUtils.smootherstep(time, end - 1.0 + i * 0.05, end - 0.4 + i * 0.05);
      column.children.forEach((mesh, k) => {
        const from = 1.05 + k * 1.25 + i * 0.07;
        const u = THREE.MathUtils.smootherstep(time, from, from + 0.8);
        // once the next layer stands, this one steps back
        const old = k < 2 ? THREE.MathUtils.smoothstep(time, from + 1.35, from + 1.9) : 0;
        a.set(...cellAt(cell));
        b.copy(spot(i, k));
        if (k) a.copy(spot(i, k - 1));
        mesh.position.lerpVectors(a, b, u);
        // the answer falls back onto the tile it belongs to
        if (back > 0) mesh.position.lerp(b.set(...cellAt(cell)), back);
        const size = (k ? 1 : 0.68 + 0.32 * u) * (1 - 0.75 * back);
        mesh.scale.setScalar(size);
        mesh.rotation.x = k ? -0.26 : -Math.PI / 2 + (Math.PI / 2 - 0.26) * u;
        mesh.visible = u > 0.01 && back < 0.99;
        ((mesh as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.min(1, u * 1.4) * (1 - 0.94 * old) * (1 - back);
        if (k === 0) {
          a.set(...cellAt(cell)).toArray(line.array, i * 6);
          mesh.position.toArray(line.array, i * 6 + 3);
        }
      });
    });
    line.needsUpdate = true;
    beam.current!.opacity = 0.5 * THREE.MathUtils.smoothstep(time, 1.05, 1.6) * (1 - THREE.MathUtils.smoothstep(time, end - 1.2, end - 0.6));
  });
  return (
    <group ref={group} visible={false}>
      {cells.map(({ cell, textures }) => (
        <group key={cell}>
          {textures.map((t, k) => (
            <mesh key={k} renderOrder={5 + k} visible={false}>
              <planeGeometry args={[1.66, 1.66]} />
              <meshBasicMaterial map={t} transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          ))}
        </group>
      ))}
      <lineSegments geometry={beams} frustumCulled={false}>
        <lineBasicMaterial ref={beam} color="#9fdcff" transparent opacity={0} depthWrite={false} toneMapped={false} />
      </lineSegments>
    </group>
  );
}
