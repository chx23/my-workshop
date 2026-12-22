import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { PIXEL_COLORS, type RelicData, type RelicKind } from '../../relics.ts';
import type { V3 } from '../primitives.tsx';
import { stageBridge } from '../stageBridge.ts';
import { Engraving } from './Engraving.tsx';
import { Painting } from './Painting.tsx';
import { Block, PunchPlate } from './displays.tsx';
import { ART } from './keepsakeArt.ts';

const UNLIT = '#1b222b';
const tints = (colors: readonly string[]) => [UNLIT, ...colors.slice(1)].map((c) => new THREE.Color(c));
/** Colours of palette numbers on lit pixels. 0 is an unlit cell. */
export const PIXEL_TINTS = tints(PIXEL_COLORS);
/** A picture of single bits. */
export const BIT_TINTS = tints(['', '#f5c451']);

const backing = new THREE.MeshBasicMaterial({ color: '#0f151b' });
const pixelMaterial = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
const W = 2.3;
const H = 1.56;

/** A picture as a relief: lit cells stand out of the board. */
function Relief({ width, height, pixels, colors }: { width: number; height: number; pixels: readonly number[]; colors: readonly THREE.Color[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const cell = Math.min((W - 0.16) / width, (H - 0.12) / height);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4();
    pixels.forEach((v, i) => {
      const d = v ? 0.16 : 0.04;
      m.makeScale(cell * 0.92, cell * 0.92, d).setPosition(((i % width) - (width - 1) / 2) * cell, ((height - 1) / 2 - Math.floor(i / width)) * cell, d / 2);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colors[v % colors.length]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [pixels, width, height, cell, colors]);
  return (
    <instancedMesh key={pixels.length} ref={ref} args={[undefined, undefined, pixels.length]} material={pixelMaterial} castShadow>
      <boxGeometry />
    </instancedMesh>
  );
}

function Face({ kind, data }: { kind: RelicKind; data: unknown }) {
  if (kind === 'byte') {
    const { pattern } = data as RelicData['byte'];
    return (
      <group position={[0, 0, 0.08]}>
        <PunchPlate pattern={pattern} width={W - 0.2} />
        <Engraving text={pattern.toString(2).padStart(8, '0')} mono glow height={0.42} color="#ffc65a" position={[0, 0.5, 0]} />
        <Engraving text={String(pattern)} glow height={0.46} color="#efe6d4" position={[0, -0.5, 0]} />
      </group>
    );
  }
  if (kind === 'image') {
    const d = data as RelicData['image'];
    return <Relief width={d.size} height={d.size} pixels={d.pixels} colors={BIT_TINTS} />;
  }
  if (kind === 'drawing' || kind === 'picture') {
    const d = data as RelicData['picture'];
    return <Relief width={d.width} height={d.height} pixels={d.pixels} colors={PIXEL_TINTS} />;
  }
  const draw = ART[kind] as (c: CanvasRenderingContext2D, w: number, h: number, d: unknown) => void;
  return <Painting width={W} height={H} px={250} position={[0, 0, 0.012]} lit text={JSON.stringify(data) + '0123456789个跑出无结果层参数带回数排好了号条记录翻看走步题全对了公钥…'} deps={[data]} draw={(c, w, h) => draw(c, w, h, data)} />;
}

/**
 * A keepsake on its plinth: the same object at the end of one chapter, at the start of the next and
 * on the shelf. About 2.7 wide, 2.2 high and 1 deep; `scale` it to the room. It faces +z.
 * `rise` lets it come up out of the bench once, when it first appears.
 */
export function Keepsake({ kind, data, name, own = true, position, rotation, scale = 1, rise = false, away = false }: {
  kind: RelicKind;
  data: unknown;
  /** Engraved on the brass plate. */
  name: string;
  /** A sample says so on the plate. */
  own?: boolean;
  position: V3;
  rotation?: V3;
  scale?: number;
  rise?: boolean;
  /** On its way between two rooms: this one is not to be seen, but stays ready to be. */
  away?: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(rise && !stageBridge.motionReduced() ? 0 : 1);
  useFrame((_, dt) => {
    if (t.current >= 1 && ref.current!.position.y === 0) return;
    t.current = Math.min(1, t.current + Math.min(dt, 0.05) / 1.1);
    const k = 1 - (1 - t.current) ** 3;
    ref.current!.position.y = (k - 1) * 0.8;
    ref.current!.scale.setScalar(0.6 + 0.4 * k);
  });
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} scale={away ? 1e-4 : scale}>
      <group ref={ref}>
        <Block mat="walnut" size={[W + 0.4, 0.3, 0.94]} position={[0, 0.15, 0]} bevel={0.05} />
        <Block mat="brass" size={[W + 0.44, 0.04, 0.98]} position={[0, 0.03, 0]} bevel={0.01} />
        <group position={[0, 0.15, 0.475]}>
          <Block mat="brass" size={[Math.min(W + 0.16, 0.56 + 0.21 * (name.length + (own ? 0 : 3))), 0.27, 0.03]} bevel={0.01} />
          {/* lit from inside: a plinth faces away from the light in most rooms */}
          <mesh material={backing} position={[0, 0, 0.017]}>
            <planeGeometry args={[Math.min(W + 0.1, 0.5 + 0.21 * (name.length + (own ? 0 : 3))), 0.22]} />
          </mesh>
          <Engraving glow text={own ? name : `示例：${name}`} height={0.27} weight={700} color="#f3dfae" position={[0, 0, 0.02]} />
        </group>
        <group position={[0, 0.34 + H / 2 + 0.06, -0.08]} rotation={[-0.1, 0, 0]}>
          <Block mat="blackSteel" size={[W + 0.14, H + 0.14, 0.16]} position={[0, 0, -0.09]} bevel={0.05} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <Block mat="brass" size={[W + 0.18, 0.07, 0.1]} position={[0, (s * (H + 0.07)) / 2, 0.02]} />
              <Block mat="brass" size={[0.07, H, 0.1]} position={[(s * (W + 0.07)) / 2, 0, 0.02]} />
            </group>
          ))}
          <mesh material={backing} position={[0, 0, -0.005]}>
            <planeGeometry args={[W, H]} />
          </mesh>
          <Face kind={kind} data={data} />
        </group>
      </group>
    </group>
  );
}
