import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { RelicData } from '../../../../platform/relics.ts';
import { PIXEL_TINTS } from '../../../../platform/three/kit/Keepsake.tsx';
import { Screw, wrapText } from '../parts.tsx';

const BEIGE = '#c9bea2';
const DESK = -0.62;

/** Dawn behind the blinds. */
function Window() {
  const slats = useRef<THREE.InstancedMesh>(null);
  const n = 17;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const tilt = new THREE.Matrix4().makeRotationX(0.62);
    for (let i = 0; i < n; i += 1) slats.current!.setMatrixAt(i, m.makeTranslation(0, i * 0.4 - 3.2, 0).multiply(tilt));
    slats.current!.instanceMatrix.needsUpdate = true;
    slats.current!.computeBoundingSphere();
  }, []);
  return (
    <group position={[-7.2, 5.0, -13.4]}>
      <Painting
        width={7.4}
        height={7}
        px={48}
        lit
        deps={[]}
        draw={(c, w, h) => {
          const g = c.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#4d6485');
          g.addColorStop(0.55, '#a9b4c4');
          g.addColorStop(0.8, '#efcf9f');
          g.addColorStop(1, '#8b7a70');
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
        }}
      />
      <instancedMesh ref={slats} args={[undefined, undefined, n]} material={material('aluminium', '#76808c')} position={[0, 0, 0.3]}>
        <boxGeometry args={[7.5, 0.02, 0.36]} />
      </instancedMesh>
      {[-3.8, 0, 3.8].map((x) => (
        <Block key={x} mat="plastic" tint="#39424d" size={[0.22, 7.4, 0.3]} position={[x, 0, 0.05]} />
      ))}
      <Block mat="plastic" tint="#39424d" size={[8, 0.26, 0.6]} position={[0, -3.6, 0.2]} />
    </group>
  );
}

/** A rack of quiet machines at the wall. Its lamps come up with the power of the room. */
function Rack() {
  const lamps = useRef<THREE.InstancedMesh>(null);
  const n = 40;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i += 1) {
      lamps.current!.setMatrixAt(i, m.makeTranslation(-1.4 + (i % 8) * 0.2, 0.55 + Math.floor(i / 8) * 1.1, 0.96));
      lamps.current!.setColorAt(i, c.set((i * 7) % 5 === 0 ? '#ffb45c' : (i * 3) % 4 === 0 ? '#23404a' : '#66c8a0'));
    }
    lamps.current!.instanceMatrix.needsUpdate = true;
    lamps.current!.instanceColor!.needsUpdate = true;
    lamps.current!.computeBoundingSphere();
  }, []);
  return (
    <group position={[8.9, DESK, -11.6]}>
      <Block mat="blackSteel" size={[4.2, 8.4, 1.8]} position={[0, 4.2, 0]} bevel={0.08} />
      {Array.from({ length: 7 }, (_, i) => (
        <group key={i} position={[0, 0.7 + i * 1.1, 0.88]}>
          <Block mat="plastic" tint="#232a33" size={[3.7, 0.92, 0.1]} bevel={0.03} />
          <Block mat="iron" size={[1.5, 0.5, 0.06]} position={[0.95, 0, 0.05]} bevel={0.02} cast={false} />
        </group>
      ))}
      <instancedMesh ref={lamps} args={[undefined, undefined, n]}>
        <circleGeometry args={[0.045, 12]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

const shade = new THREE.ConeGeometry(1.0, 0.95, 40, 1, true);
const shadeMaterial = new THREE.MeshPhysicalMaterial({ color: '#244e48', roughness: 0.42, clearcoat: 0.8, side: THREE.DoubleSide });

/** The one warm light in the room. Its bulb follows the power. */
function DeskLamp({ power }: { power: { readonly current: number } }) {
  const bulb = useRef<THREE.MeshBasicMaterial>(null);
  const [off, on] = useMemo(() => [new THREE.Color('#3a3128'), new THREE.Color('#ffdba0')], []);
  useFrame(() => {
    bulb.current!.color.copy(off).lerp(on, power.current);
  });
  return (
    <group position={[10.0, DESK, -5.6]}>
      <mesh material={material('iron')} position={[0, 0.12, 0]} castShadow>
        <cylinderGeometry args={[1.0, 1.1, 0.24, 40]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 2.4, 0]} rotation={[0, 0, 0.05]} castShadow>
        <cylinderGeometry args={[0.07, 0.07, 4.6, 16]} />
      </mesh>
      <mesh material={material('brass')} position={[-0.85, 5.3, 0.5]} rotation={[-0.5, 0, 1.05]} castShadow>
        <cylinderGeometry args={[0.06, 0.06, 2.3, 16]} />
      </mesh>
      <group position={[-1.75, 5.75, 1.0]} rotation={[0.5, 0, -0.42]}>
        <mesh geometry={shade} material={shadeMaterial} castShadow />
        <mesh position={[0, -0.28, 0]}>
          <sphereGeometry args={[0.3, 24, 16]} />
          <meshBasicMaterial ref={bulb} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

export function Room({ power }: { power: { readonly current: number } }) {
  return (
    <group>
      <Block mat="walnut" tint="#b59a80" size={[44, 0.5, 25]} position={[1, DESK - 0.25, 0.6]} bevel={0.06} />
      <mesh material={material('paper', '#54606b')} position={[1, 6, -14]} receiveShadow>
        <planeGeometry args={[64, 26]} />
      </mesh>
      <Block mat="plastic" tint="#2c343e" size={[64, 0.5, 0.2]} position={[1, 0.1, -13.8]} />
      <Window />
      <Rack />
      <DeskLamp power={power} />
      {/* the lid that was taken off, with its screws in a dish */}
      <group position={[-16.5, 2.4, -10.4]} rotation={[0, -1.2, 0.16]}>
        <Block mat="enamel" tint="#857c68" size={[0.14, 6.2, 8.4]} bevel={0.04} />
        {Array.from({ length: 6 }, (_, i) => (
          <Block key={i} mat="rubber" size={[0.02, 0.08, 2.6]} position={[0.08, 1.7 - i * 0.24, 0]} cast={false} />
        ))}
      </group>
      <group position={[-10.6, DESK, 3.4]}>
        <mesh material={material('steel')} position={[0, 0.1, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.9, 0.7, 0.2, 40]} />
        </mesh>
        {[[-0.3, 0.1], [0.25, 0.3], [0.1, -0.35], [-0.2, -0.3]].map(([x, z], i) => (
          <Screw key={i} at={[x, 0.24, z]} turn={i} scale={1.6} />
        ))}
      </group>
      {/* a shelf of old manuals carries what the visitor brings */}
      <group position={[-2.75, DESK, -6.8]} scale={[1.16, 1.24, 0.9]}>
        <Block mat="enamel" tint="#7d3b32" size={[3.4, 0.42, 1.9]} position={[0, 0.21, 0]} bevel={0.05} />
        <Block mat="paper" size={[3.3, 0.3, 1.84]} position={[0.03, 0.21, 0.02]} bevel={0.02} />
        <Block mat="enamel" tint="#2f4a63" size={[3.2, 0.4, 1.8]} position={[-0.05, 0.62, 0]} rotation={[0, 0.04, 0]} bevel={0.05} />
        <Block mat="walnut" size={[3.6, 0.36, 1.9]} position={[0, 1.0, 0]} bevel={0.04} />
      </group>
    </group>
  );
}

export interface ScreenLine {
  readonly text: string;
  readonly tone?: 'plain' | 'dim' | 'good' | 'bad' | 'gold';
  readonly big?: boolean;
}
const INK = { plain: '#bfe8cf', dim: '#6f9483', good: '#8ff0b4', bad: '#ff9a86', gold: '#ffd27a' } as const;
const SCREEN: readonly [number, number] = [5.9, 3.4];

/** The tube monitor. Everything the machine has to say is printed here. */
export function Monitor({ lines, picture, drawn = 0, on, title }: { lines: readonly ScreenLine[]; picture?: RelicData['picture'] | null; drawn?: number; on: boolean; title: string }) {
  const [w, h] = SCREEN;
  return (
    <group position={[3.4, DESK, -7.9]} rotation={[0, -0.06, 0]}>
      <Block mat="enamel" tint={BEIGE} size={[2.9, 0.34, 2.3]} position={[0, 0.17, -0.4]} bevel={0.1} />
      <group position={[0, 2.44, 0]} rotation={[-0.09, 0, 0]}>
        <Block mat="enamel" tint={BEIGE} size={[w + 1.0, h + 1.02, 1.0]} position={[0, -0.04, -0.52]} bevel={0.16} />
        <Block mat="enamel" tint="#b3a88c" size={[w - 0.2, h - 0.1, 2.2]} position={[0, 0, -1.9]} bevel={0.4} />
        <Block mat="plastic" tint="#1c1f22" size={[w + 0.3, h + 0.26, 0.1]} position={[0, 0.06, -0.01]} bevel={0.05} />
        <Painting
          width={w}
          height={h}
          px={150}
          lit
          position={[0, 0.06, 0.05]}
          text={`${title}${lines.map((l) => l.text).join('')}`}
          deps={[lines, picture, drawn, on, title]}
          draw={(c, pw, ph) => {
            const g = c.createRadialGradient(pw / 2, ph / 2, ph * 0.2, pw / 2, ph / 2, pw * 0.62);
            g.addColorStop(0, on ? '#0f2119' : '#0b0f10');
            g.addColorStop(1, on ? '#050b08' : '#060809');
            c.fillStyle = g;
            c.fillRect(0, 0, pw, ph);
            const m = 26;
            const wide = picture ? pw * 0.66 : pw - m * 2;
            c.textBaseline = 'middle';
            c.font = uiFont(47, 500);
            c.fillStyle = on ? '#6f9483' : '#51635c';
            c.fillText(title, m, 42);
            c.strokeStyle = on ? 'rgba(143,240,180,0.3)' : 'rgba(120,140,130,0.2)';
            c.lineWidth = 2;
            c.beginPath();
            c.moveTo(m, 74);
            c.lineTo(pw - m, 74);
            c.stroke();
            let y = 118;
            for (const l of lines) {
              const size = l.big ? 76 : 54;
              c.font = uiFont(size, l.big ? 700 : 600);
              c.fillStyle = INK[l.tone ?? 'plain'];
              for (const row of wrapText(c, l.text, wide)) {
                c.fillText(row, m, y);
                y += size * 1.24;
              }
              y += 6;
            }
            if (picture) {
              const s = (pw * 0.26) / Math.max(picture.width, picture.height);
              const [x0, y0] = [pw - m - picture.width * s, 112];
              c.fillStyle = '#0a1510';
              c.fillRect(x0 - 8, y0 - 8, picture.width * s + 16, picture.height * s + 16);
              const show = Math.round(picture.pixels.length * drawn);
              picture.pixels.slice(0, show).forEach((v, i) => {
                c.fillStyle = v ? `#${PIXEL_TINTS[v % PIXEL_TINTS.length].getHexString()}` : '#16241d';
                c.fillRect(x0 + (i % picture.width) * s + 1, y0 + Math.floor(i / picture.width) * s + 1, s - 2, s - 2);
              });
            }
            c.fillStyle = 'rgba(0,0,0,0.16)';
            for (let i = 0; i < ph; i += 4) c.fillRect(0, i, pw, 1.4);
          }}
        />
        {[0, 1, 2].map((i) => (
          <mesh key={i} material={material('plastic', '#8f866d')} position={[1.7 + i * 0.34, -h / 2 - 0.3, 0.0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.09, 0.1, 0.08, 20]} />
          </mesh>
        ))}
        <mesh position={[2.82, -h / 2 - 0.3, 0.02]}>
          <circleGeometry args={[0.05, 16]} />
          <meshBasicMaterial color={on ? '#8ff0b4' : '#26302a'} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
