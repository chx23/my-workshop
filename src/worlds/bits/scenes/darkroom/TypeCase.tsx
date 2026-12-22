import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { toBits } from '../../engine/integers.ts';
import { asciiChar } from '../../engine/text.ts';
import { Blocks, LIT, Screws, corners } from './parts.tsx';

/**
 * The type case: every ASCII character is a piece of lead type in a numbered place. The upper bits
 * of a byte choose the row, the lower four the column, and the picker slides to what they say.
 */
const CELL = 0.5;
const COLS = 16;
const ROWS = 8;
const LEFT = 0.94;
const TOP = 0.8;
const W = LEFT + COLS * CELL + 0.16;
const H = TOP + ROWS * CELL + 0.16;
const colX = (c: number) => -W / 2 + LEFT + (c + 0.5) * CELL;
const rowY = (r: number) => H / 2 - TOP - (r + 0.5) * CELL;

/** Printable characters only: the first 32 codes and the last one steer a device, they print nothing. */
export const printable = (code: number) => code > 32 && code < 127;

const sorts: V3[] = Array.from({ length: COLS * ROWS }, (_, i) => [colX(i % COLS), rowY(Math.floor(i / COLS)), 0.12]);

export function TypeCase({ position, rotation, pattern }: { position: V3; rotation: V3; pattern: number }) {
  const picker = useRef<THREE.Group>(null);
  const [vertical, horizontal] = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const beyond = pattern > 127;
  const x = useSpring(colX(pattern & 15), 170, 19);
  const y = useSpring(beyond ? rowY(ROWS + 0.15) : rowY(pattern >> 4), 170, 19);
  const punch = useSpring(0, 420, 17) as { current: number };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    punch.current = 0.5;
    sfx('press', { gain: 0.5, pitch: beyond ? 0.6 : 1 });
  }, [pattern, beyond, punch]);
  useFrame(() => {
    picker.current!.position.set(x.current, y.current, 0.42 + Math.max(-0.05, punch.current));
    vertical.current!.position.x = x.current;
    horizontal.current!.position.y = y.current;
  });
  const glyphs = useMemo(() => Array.from({ length: 128 }, (_, i) => (printable(i) ? asciiChar(i) : i === 32 ? '空' : '')), []);
  return (
    <group position={[...position]} rotation={[...rotation]}>
      <Block mat="walnut" size={[W + 0.5, H + 0.5, 0.3]} position={[0, 0, -0.2]} bevel={0.07} />
      <Block mat="blackSteel" size={[W + 0.06, H + 0.06, 0.12]} position={[0, 0, -0.03]} bevel={0.02} />
      <Screws at={corners(W + 0.5, H + 0.5, -0.03, 0.13)} />
      <Blocks at={sorts} size={[CELL - 0.035, CELL - 0.035, 0.22]} mat="steel" tint="#c3c9cf" bevel={0.03} cast={false} />
      <Painting
        width={W}
        height={H}
        position={[0, 0, 0.236]}
        transparent
        text={glyphs.join('') + '控制符01'}
        deps={[]}
        draw={(c, w) => {
          const u = w / W;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          glyphs.forEach((g, i) => {
            const cx = (LEFT + ((i % COLS) + 0.5) * CELL) * u;
            const cy = (TOP + (Math.floor(i / COLS) + 0.54) * CELL) * u;
            c.fillStyle = '#0c0d10';
            c.font = g === '空' ? uiFont(0.27 * u, 600) : codeFont(0.36 * u, 700);
            if (g) c.fillText(g, cx, cy);
          });
          c.fillStyle = '#15100b';
          c.fillRect((LEFT + 4.2 * CELL) * u, (TOP + 0.56 * CELL) * u, 7.6 * CELL * u, 0.88 * CELL * u);
          c.fillStyle = '#e9d5a8';
          c.font = uiFont(0.31 * u, 600);
          c.fillText('控制符，按下去不印字', (LEFT + 8 * CELL) * u, (TOP + CELL) * u);
          c.fillStyle = '#e9d5a8';
          c.font = codeFont(0.23 * u, 600);
          for (let i = 0; i < COLS; i += 1) c.fillText(toBits(i, 4), (LEFT + (i + 0.5) * CELL) * u, (i % 2 ? 0.46 : 0.19) * u);
          c.font = codeFont(0.25 * u, 700);
          for (let i = 0; i < ROWS; i += 1) c.fillText(toBits(i, 4), 0.42 * u, (TOP + (i + 0.52) * CELL) * u);
        }}
      />
      {/* the picker rides on two rods; they stop short of the numbers so these stay readable */}
      <group ref={vertical}>
        <mesh material={material('brass')} position={[0, -TOP / 2, 0.36]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, H - TOP + 0.2, 12]} />
        </mesh>
        <Block mat="brass" size={[0.3, 0.2, 0.3]} position={[0, H / 2 + 0.16, 0.26]} />
      </group>
      <group ref={horizontal}>
        <mesh material={material('brass')} position={[LEFT / 2, 0, 0.36]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, W - LEFT + 0.2, 12]} />
        </mesh>
        <Block mat="brass" size={[0.2, 0.3, 0.3]} position={[-W / 2 - 0.16, 0, 0.26]} />
      </group>
      <group ref={picker}>
        <Block mat="brass" size={[0.86, 0.86, 0.2]} bevel={0.05} />
        <Block mat="ceramic" tint="#e6dfcf" size={[0.72, 0.72, 0.3]} position={[0, 0, 0.02]} bevel={0.05} />
        <Engraving text={beyond ? '无' : printable(pattern) ? asciiChar(pattern) : pattern === 32 ? '空' : '控'} height={0.78} mono={printable(pattern)} weight={700} color={beyond ? '#a3261a' : '#17110a'} position={[0, 0, 0.175]} />
      </group>
      <mesh material={beyond ? LIT.red : LIT.ink} position={[W / 2 + 0.02, -H / 2 - 0.03, 0.12]}>
        <sphereGeometry args={[0.11, 18, 14]} />
      </mesh>
    </group>
  );
}
