import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import type { Stroke } from '../engine/ink.ts';
import { TILE, TILE_H } from './layout.ts';

const PX = 320;
const INK = '#152038';
/** Pen width in tile units; the camera sees the same width. */
const NIB = 0.085;

export interface InkSheet {
  readonly texture: THREE.CanvasTexture;
  /** Adds one segment while the pen is still down. */
  extend(from: readonly [number, number], to: readonly [number, number], color?: string): void;
}

function line(c: CanvasRenderingContext2D, points: Stroke, color: string) {
  c.strokeStyle = c.fillStyle = color;
  c.lineWidth = NIB * PX;
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x * PX, y * PX) : c.moveTo(x * PX, y * PX)));
  if (points.length === 1) {
    c.arc(points[0][0] * PX, points[0][1] * PX, (NIB * PX) / 2, 0, 7);
    c.fill();
  } else c.stroke();
}

/** The painted face of one tile: handwriting, plus anything scribbled over it in another colour. */
export function useInk(strokes: readonly Stroke[], extra: readonly Stroke[] = [], hint?: string): InkSheet {
  const sheet = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = el.height = PX;
    const texture = new THREE.CanvasTexture(el);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const c = el.getContext('2d')!;
    return {
      texture,
      c,
      extend(from: readonly [number, number], to: readonly [number, number], color = INK) {
        line(c, [from, to], color);
        texture.needsUpdate = true;
      },
    };
  }, []);
  useEffect(() => () => sheet.texture.dispose(), [sheet]);
  useLayoutEffect(() => {
    const { c, texture } = sheet;
    c.fillStyle = '#ddd5c3';
    c.fillRect(0, 0, PX, PX);
    if (hint && !strokes.length) {
      // a pale guide says which digit belongs on this blank tile
      c.fillStyle = 'rgba(40,52,78,0.13)';
      c.font = `600 ${PX * 0.74}px "Space Grotesk Variable", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(hint, PX / 2, PX * 0.54);
    }
    strokes.forEach((s) => line(c, s, INK));
    extra.forEach((s) => line(c, s, '#7a1f1c'));
    texture.needsUpdate = true;
  }, [sheet, strokes, extra, hint]);
  return sheet;
}

/** Body and face of a tile, its top at y = 0. */
export function TileBody({ sheet, edge = '#c98d4e' }: { sheet: InkSheet; edge?: string }) {
  return (
    <group>
      <mesh geometry={blockGeometry(TILE, TILE_H, TILE, 0.07)} material={material('beech', edge)} position={[0, -TILE_H / 2 - 0.012, 0]} castShadow receiveShadow />
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[TILE * 0.93, TILE * 0.93]} />
        <meshStandardMaterial map={sheet.texture} roughness={0.7} metalness={0} envMapIntensity={0.5} />
      </mesh>
    </group>
  );
}

/** Pen handling for a tile lying in `frame`'s xz plane (y up out of the face). */
export function usePen(frame: RefObject<THREE.Group | null>, active: boolean, sheet: InkSheet, onStroke: (points: Stroke) => void, color?: string) {
  const start = useBenchDrag(active);
  return (e: ThreeEvent<PointerEvent>) => {
    const g = frame.current!;
    g.updateWorldMatrix(true, false);
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, g.getWorldPosition(new THREE.Vector3()));
    const points: [number, number][] = [];
    const span = TILE * 0.93;
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        const at: [number, number] = [THREE.MathUtils.clamp(q.x / span + 0.5, 0.03, 0.97), THREE.MathUtils.clamp(q.z / span + 0.5, 0.03, 0.97)];
        const last = points[points.length - 1];
        if (last && Math.hypot(at[0] - last[0], at[1] - last[1]) < 0.006) return;
        sheet.extend(last ?? at, at, color);
        points.push(at);
      },
      finish: () => points.length && onStroke(points),
    });
  };
}
