import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { Board } from '../../engine/search/puzzle.ts';
import type { TttBoard } from '../../engine/search/tictactoe.ts';
import type { TreePose } from './Tree.tsx';

export type PlaqueTone = 'open' | 'done' | 'path' | 'wrong' | 'dim';
const FACE: Record<PlaqueTone, string> = { open: '#f4ecda', done: '#b9ab90', path: '#f2c25a', wrong: '#ee8a78', dim: '#8d8573' };
const INK = '#24170b';

function sheet3(c: CanvasRenderingContext2D, w: number, tone: PlaqueTone) {
  c.fillStyle = FACE[tone];
  c.fillRect(0, 0, w, w);
  c.strokeStyle = 'rgba(40,24,8,0.4)';
  c.lineWidth = w * 0.014;
  for (let i = 1; i < 3; i += 1) {
    const at = (w * i) / 3;
    c.beginPath();
    c.moveTo(at, w * 0.06);
    c.lineTo(at, w * 0.94);
    c.moveTo(w * 0.06, at);
    c.lineTo(w * 0.94, at);
    c.stroke();
  }
}

/** A position small enough to hang on a branch. It rides on node `id` of the tree. */
export function Plaque({ pose, id, size, tone, tag, tagTone, board, game, mark }: {
  pose: TreePose;
  id: number;
  size: number;
  tone: PlaqueTone;
  /** A line of print under the plaque. */
  tag?: string;
  tagTone?: string;
  board?: Board;
  game?: TttBoard;
  mark?: number | null;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current!;
    g.position.set(pose.x[id], pose.y[id], 0.26);
    g.scale.setScalar(Math.max(1e-3, pose.s[id]));
  });
  const key = board ? board.join('') : (game?.join('') ?? '');
  return (
    <group ref={ref}>
      <Block mat="brass" tint={tone === 'path' ? '#ffd27a' : tone === 'wrong' ? '#d97462' : undefined} size={[1.08, 1.08, 0.1]} bevel={0.05} position={[0, 0, -0.02]} />
      <Painting
        width={0.98}
        height={0.98}
        px={160}
        position={[0, 0, 0.034]}
        text="12345678"
        deps={[key, tone, mark]}
        draw={(c, w) => {
          sheet3(c, w, tone);
          const cell = w / 3;
          if (board) {
            c.font = uiFont(cell * 0.86, 750);
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            board.forEach((v, i) => {
              const x = ((i % 3) + 0.5) * cell;
              const y = (Math.floor(i / 3) + 0.5) * cell;
              if (v === 0) {
                c.fillStyle = 'rgba(40,24,8,0.5)';
                c.fillRect(x - cell * 0.42, y - cell * 0.42, cell * 0.84, cell * 0.84);
              } else {
                c.fillStyle = INK;
                c.fillText(String(v), x, y + cell * 0.05);
              }
            });
          }
          game?.forEach((v, i) => {
            const x = ((i % 3) + 0.5) * cell;
            const y = (Math.floor(i / 3) + 0.5) * cell;
            const r = cell * 0.28;
            if (mark === i) {
              c.fillStyle = 'rgba(214,120,30,0.5)';
              c.fillRect(x - cell / 2, y - cell / 2, cell, cell);
            }
            c.lineWidth = cell * 0.15;
            c.lineCap = 'round';
            c.beginPath();
            if (v === 1) {
              c.strokeStyle = '#23405e';
              c.moveTo(x - r, y - r);
              c.lineTo(x + r, y + r);
              c.moveTo(x + r, y - r);
              c.lineTo(x - r, y + r);
            } else if (v === 2) {
              c.strokeStyle = '#a13d22';
              c.arc(x, y, r, 0, 7);
            }
            c.stroke();
          });
        }}
      />
      {tag ? (
        <group position={[0, -0.76, 0.02]}>
          <mesh position={[0, 0, -0.02]} material={material('blackSteel', '#161d24')}>
            <planeGeometry args={[Math.max(1.1, tag.length * 0.21), 0.38]} />
          </mesh>
          <Engraving text={tag} height={0.36 } weight={700} color={tagTone ?? '#f4dfae'} glow position={[0, 0, 0]} />
        </group>
      ) : null}
    </group>
  );
}
