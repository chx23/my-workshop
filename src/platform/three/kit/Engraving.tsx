import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CANVAS_CODE, CANVAS_UI, drawWithFonts } from '../canvasText.ts';
import type { V3 } from '../primitives.tsx';

/**
 * Text that belongs to an object: printed, engraved or lit. It lies in the local XY plane, takes
 * part in perspective and shading, and is redrawn once the bundled font has loaded.
 */
export function Engraving({
  text,
  height,
  color = '#1a1208',
  position,
  rotation,
  mono = false,
  weight = 600,
  glow = false,
  align = 'center',
}: {
  text: string;
  /** Height of one line in scene units. */
  height: number;
  color?: string;
  position?: V3;
  rotation?: V3;
  mono?: boolean;
  weight?: number;
  /** Lit from inside (a lamp or a display) instead of printed. */
  glow?: boolean;
  align?: 'left' | 'center' | 'right';
}) {
  const { texture, width, lines } = useMemo(() => {
    const px = 96;
    const rows = text.split('\n');
    const el = document.createElement('canvas');
    const c = el.getContext('2d')!;
    const font = `${weight} ${px * 0.74}px ${mono ? CANVAS_CODE : CANVAS_UI}`;
    c.font = font;
    // measured with room for the final face, which may be wider than the fallback
    const w = Math.max(...rows.map((r) => c.measureText(r || ' ').width)) * 1.1 + px * 0.3;
    el.width = Math.min(2048, Math.ceil(w));
    el.height = px * rows.length;
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const draw = () => {
      c.clearRect(0, 0, el.width, el.height);
      c.font = font;
      c.fillStyle = '#ffffff';
      c.textBaseline = 'middle';
      c.textAlign = align;
      const x = align === 'center' ? el.width / 2 : align === 'left' ? px * 0.1 : el.width - px * 0.1;
      rows.forEach((r, i) => c.fillText(r, x, px * (i + 0.53)));
    };
    drawWithFonts([font], text, draw, t);
    return { texture: t, width: el.width / px, lines: rows.length };
  }, [text, mono, weight, align]);
  useEffect(() => () => texture.dispose(), [texture]);
  const w = width * height;
  const x = align === 'center' ? 0 : align === 'left' ? w / 2 : -w / 2;
  return (
    <group position={position ? [...position] : undefined} rotation={rotation ? [...rotation] : undefined}>
      <mesh position={[x, 0, 0]} renderOrder={2}>
        <planeGeometry args={[w, height * lines]} />
        {glow ? (
          <meshBasicMaterial map={texture} color={color} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
        ) : (
          <meshStandardMaterial map={texture} color={color} transparent depthWrite={false} roughness={0.7} metalness={0} polygonOffset polygonOffsetFactor={-2} />
        )}
      </mesh>
    </group>
  );
}
