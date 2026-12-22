import type { ThreeEvent } from '@react-three/fiber';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont } from '../../../../platform/three/kit/Painting.tsx';

/** A sheet film of the black-and-white picture, hung by two clips. */
export function Negative({ pixels, size = 3.7, mark, onPaint }: { pixels: readonly (0 | 1)[]; size?: number; mark?: number; onPaint?: (index: number) => void }) {
  const n = Math.sqrt(pixels.length);
  const { hot, handlers } = useHot(Boolean(onPaint));
  const edge = 0.34;
  const cell = size / n;
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    const p = e.eventObject.worldToLocal(e.point.clone());
    const col = Math.floor((p.x + size / 2) / cell);
    const row = Math.floor((size / 2 - p.y) / cell);
    if (col < 0 || row < 0 || col >= n || row >= n) return;
    sfx('pixel');
    onPaint!(row * n + col);
  };
  return (
    <group>
      <Block mat="blackSteel" size={[size + edge * 2, size + edge * 2, 0.07]} position={[0, 0, -0.045]} bevel={0.02} />
      <group {...handlers} onClick={onPaint ? click : undefined}>
        <Painting
          lit
          width={size + edge * 2}
          height={size + edge * 2}
          px={110}
          text="01"
          deps={[pixels, mark, hot]}
          draw={(c, w, h) => {
            const u = w / (size + edge * 2);
            c.fillStyle = '#0c0f14';
            c.fillRect(0, 0, w, h);
            c.fillStyle = '#5f6c7a';
            for (let i = 0; i < 13; i += 1) for (const y of [0.09, size + edge * 2 - 0.2]) c.fillRect((0.16 + i * 0.335) * u, y * u, 0.16 * u, 0.11 * u);
            pixels.forEach((v, i) => {
              const x = (edge + (i % n) * cell) * u;
              const y = (edge + Math.floor(i / n) * cell) * u;
              c.fillStyle = v ? (mark !== undefined && i >= mark ? '#8c7c52' : '#f0d68c') : mark !== undefined && i >= mark ? '#101821' : '#1c2c3e';
              c.fillRect(x + 1.5, y + 1.5, cell * u - 3, cell * u - 3);
              c.fillStyle = v ? '#2a2008' : '#8fa5bc';
              c.font = codeFont(0.26 * u, 600);
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              c.fillText(String(v), x + (cell * u) / 2, y + (cell * u) / 2);
            });
            if (hot) {
              c.strokeStyle = '#ffd98a';
              c.lineWidth = 5;
              c.strokeRect(edge * u - 3, edge * u - 3, size * u + 6, size * u + 6);
            }
          }}
        />
      </group>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * size * 0.36, size / 2 + edge + 0.02, 0]}>
          <Block mat="steel" size={[0.36, 0.34, 0.16]} bevel={0.04} />
          <Block mat="brass" size={[0.4, 0.1, 0.2]} position={[0, -0.05, 0]} bevel={0.03} />
          <mesh material={material('steel')} position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.9, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
