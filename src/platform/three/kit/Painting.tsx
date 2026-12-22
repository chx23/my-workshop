import { useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CANVAS_CODE, CANVAS_UI, drawWithFonts } from '../canvasText.ts';
import type { V3 } from '../primitives.tsx';

export const uiFont = (px: number, weight = 600) => `${weight} ${px}px ${CANVAS_UI}`;
export const codeFont = (px: number, weight = 600) => `${weight} ${px}px ${CANVAS_CODE}`;

/**
 * A printed or lit sheet: charts, dials and cards that would otherwise need dozens of meshes.
 * One canvas and one texture live as long as the sheet; `draw` repaints them when `deps` change.
 */
export function Painting({ width, height, px = 128, position, rotation, lit = false, transparent = false, text = '', draw, deps }: {
  width: number;
  height: number;
  /** Canvas pixels per scene unit. */
  px?: number;
  position?: V3;
  rotation?: V3;
  lit?: boolean;
  transparent?: boolean;
  /** Every character that may appear, so the right font slices are fetched. */
  text?: string;
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  deps: readonly unknown[];
}) {
  const { canvas, texture } = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = Math.min(2048, Math.round(width * px));
    el.height = Math.min(2048, Math.round(height * px));
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return { canvas: el, texture: t };
  }, [width, height, px]);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    const c = canvas.getContext('2d')!;
    drawWithFonts([uiFont(20), uiFont(20, 700), codeFont(20)], text || '0', () => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.save();
      draw(c, canvas.width, canvas.height);
      c.restore();
    }, texture);
    texture.needsUpdate = true;
    // `draw` closes over exactly what `deps` lists
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, texture, ...deps]);
  return (
    <mesh position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined} receiveShadow={!lit}>
      <planeGeometry args={[width, height]} />
      {lit ? (
        <meshBasicMaterial map={texture} toneMapped={false} transparent={transparent} depthWrite={!transparent} />
      ) : (
        <meshStandardMaterial map={texture} roughness={0.85} metalness={0} transparent={transparent} depthWrite={!transparent} polygonOffset polygonOffsetFactor={-1} />
      )}
    </mesh>
  );
}
