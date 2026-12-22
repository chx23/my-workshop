import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { Board } from '../../engine/search/puzzle.ts';

/** A real sliding puzzle: ceramic tiles in a walnut tray. It lies in its local XY plane, facing +z. */
export const CELL = 0.86;
export const slotAt = (i: number): readonly [number, number] => [((i % 3) - 1) * CELL, (1 - Math.floor(i / 3)) * CELL];

export function TrayFrame({ children, width = 3 * CELL, tint = '#8d6a4b' }: { children?: ReactNode; width?: number; tint?: string }) {
  const w = width + 0.12;
  return (
    <group>
      <Block mat="blackSteel" tint="#20262b" size={[w, w, 0.1]} position={[0, 0, -0.06]} bevel={0.02} />
      {[1, -1].map((s) => (
        <group key={s}>
          <Block mat="walnut" tint={tint} size={[w + 0.4, 0.2, 0.36]} position={[0, (s * (w + 0.2)) / 2, 0.02]} bevel={0.05} />
          <Block mat="walnut" tint={tint} size={[0.2, w, 0.36]} position={[(s * (w + 0.2)) / 2, 0, 0.02]} bevel={0.05} />
          {[1, -1].map((t) => (
            <Block key={t} mat="brass" size={[0.34, 0.34, 0.38]} position={[(s * (w + 0.22)) / 2, (t * (w + 0.22)) / 2, 0.02]} bevel={0.06} />
          ))}
        </group>
      ))}
      {children}
    </group>
  );
}

export function PuzzleTray({ board, live, inspected, onPush, onTile }: {
  board: Board;
  live: boolean;
  /** Slot of the tile whose way home is laid out. */
  inspected?: number;
  /** Slides a tile into the gap. Left out: tiles are only looked at. */
  onPush?: (tile: number) => void;
  onTile?: (slot: number) => void;
}) {
  const gap = board.indexOf(0);
  return (
    <TrayFrame>
      {board.map((_, tile) => (tile === 0 ? null : <Tile key={tile} tile={tile} slot={board.indexOf(tile)} gap={gap} live={live} raised={inspected !== undefined && board[inspected] === tile} onPush={onPush} onTile={onTile} />))}
      {inspected !== undefined && board[inspected] ? <WayHome from={inspected} to={board[inspected] - 1} /> : null}
    </TrayFrame>
  );
}

function Tile({ tile, slot, gap, live, raised, onPush, onTile }: { tile: number; slot: number; gap: number; live: boolean; raised: boolean; onPush?: (tile: number) => void; onTile?: (slot: number) => void }) {
  const ref = useRef<THREE.Group>(null);
  const [x0, y0] = slotAt(slot);
  const [gx, gy] = slotAt(gap);
  const beside = Math.abs(gx - x0) + Math.abs(gy - y0) < CELL * 1.05;
  const useful = live && (onTile !== undefined || onPush !== undefined);
  const { hot, handlers } = useHot(useful, onPush && beside ? 'grab' : 'pointer');
  const start = useBenchDrag(useful);
  const pull = useRef({ x: 0, y: 0 });
  const [held, setHeld] = useState(false);
  const x = useSpring(x0, 300, 27);
  const y = useSpring(y0, 300, 27);
  const z = useSpring(raised ? 0.34 : hot ? 0.2 : 0.14, 340, 24);
  const shake = useRef(0);
  useFrame((_, dt) => {
    shake.current = Math.max(0, shake.current - dt * 3);
    const s = Math.sin(shake.current * 38) * 0.05 * shake.current;
    ref.current!.position.set(held ? x0 + pull.current.x : x.current + s, held ? y0 + pull.current.y : y.current, z.current);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const frame = ref.current!.parent!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(frame.matrixWorld), e.point);
    const p0 = frame.worldToLocal(e.point.clone());
    const dx = beside ? Math.sign(Math.round((gx - x0) / CELL)) : 0;
    const dy = beside ? Math.sign(Math.round((gy - y0) / CELL)) : 0;
    let far = 0;
    let moved = false;
    pull.current = { x: 0, y: 0 };
    start(e, {
      plane,
      move(p) {
        const q = frame.worldToLocal(p.clone());
        if (Math.hypot(q.x - p0.x, q.y - p0.y) > 0.1) moved = true;
        if (!onPush || !beside || !moved) return;
        far = THREE.MathUtils.clamp((q.x - p0.x) * dx + (q.y - p0.y) * dy, 0, CELL);
        pull.current = { x: far * dx, y: far * dy };
        setHeld(true);
      },
      finish(commit) {
        setHeld(false);
        if (!commit) return;
        if (onTile && !moved) return onTile(slot);
        if (!onPush) return;
        if (beside && (!moved || far > CELL * 0.4)) {
          sfx('relay', { pitch: 0.8 });
          onPush(tile);
        } else if (!beside) {
          shake.current = 1;
          sfx('wall', { gain: 0.6 });
        }
      },
    });
  };
  const home = slot === tile - 1;
  return (
    <group ref={ref} position={[x0, y0, 0.14]} {...handlers} onPointerDown={useful ? down : undefined}>
      <Block mat="ceramic" tint={raised ? '#ffe3a0' : hot ? '#fffaf0' : home ? '#f3dfae' : '#e6decd'} size={[CELL - 0.05, CELL - 0.05, 0.24]} bevel={0.07} />
      <Engraving text={String(tile)} height={0.66} weight={750} color="#22160c" position={[0, 0, 0.123]} />
    </group>
  );
}

/** The way a tile still has to go: sideways first, then up or down, one brass peg per cell. */
function WayHome({ from, to }: { from: number; to: number }) {
  const steps = useMemo(() => {
    const out: (readonly [number, number])[] = [];
    let c = from % 3;
    let r = Math.floor(from / 3);
    while (c !== to % 3) out.push(slotAt(r * 3 + (c += Math.sign((to % 3) - c))));
    while (r !== Math.floor(to / 3)) out.push(slotAt((r += Math.sign(Math.floor(to / 3) - r)) * 3 + c));
    return out;
  }, [from, to]);
  const [hx, hy] = slotAt(to);
  const points = [slotAt(from), ...steps];
  return (
    <group position={[0, 0, 0.62]}>
      <mesh position={[hx, hy, -0.3]}>
        <ringGeometry args={[CELL * 0.5, CELL * 0.56, 4, 1, Math.PI / 4]} />
        <meshBasicMaterial color="#f5c451" toneMapped={false} />
      </mesh>
      {steps.map(([x, y], i) => {
        const [px, py] = points[i];
        return (
          <group key={i}>
            <Block mat="brass" tint="#ffcf6a" size={[Math.abs(x - px) + 0.07, Math.abs(y - py) + 0.07, 0.07]} position={[(x + px) / 2, (y + py) / 2, 0]} bevel={0.03} />
            <mesh position={[x, y, 0.06]}>
              <circleGeometry args={[0.17, 24]} />
              <meshBasicMaterial color="#2a1a08" />
            </mesh>
            <Engraving text={String(i + 1)} height={0.3} weight={750} color="#ffdf94" glow position={[x, y, 0.07]} />
          </group>
        );
      })}
      {steps.length === 0 ? <Engraving text="已经到家" height={0.3} weight={700} color="#fff0c8" glow position={[hx, hy - 0.02, -0.24]} /> : null}
    </group>
  );
}
