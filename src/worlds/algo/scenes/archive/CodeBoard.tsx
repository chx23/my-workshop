import { Painting, codeFont } from '../../../../platform/three/kit/Painting.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/** Folds a long line at a space; what is left goes on the next row, set in a little further. */
export function fold(line: string, max: number): string[] {
  const out: string[] = [];
  const indent = line.match(/^ */)![0].length;
  let rest = line;
  while ([...rest].length > max) {
    const cut = rest.lastIndexOf(' ', max);
    if (cut <= indent + 2) break;
    out.push(rest.slice(0, cut));
    rest = `${' '.repeat(Math.min(indent + 3, 8))}${rest.slice(cut).trim()}`;
  }
  return [...out, rest];
}

/** The steps being followed, on a brass music stand; the line at work is marked. */
export function CodeBoard({ lines, on, position, turn = 0.3, width = 3.5, size = 37 }: { lines: readonly string[]; on: readonly boolean[]; position: V3; turn?: number; width?: number; /** Letter size, in 1/150 of a scene unit. */ size?: number }) {
  const rows = lines.flatMap((l, i) => fold(l, Math.floor((width * 150 - 30) / (size * 0.605))).map((text) => ({ text, on: on[i] })));
  return (
    <group position={[...position]} rotation={[0, turn, 0]}>
      <mesh material={material('brass')} position={[0, 0.35, -0.2]} castShadow>
        <cylinderGeometry args={[0.06, 0.09, 0.7, 20]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.05, -0.2]} castShadow>
        <cylinderGeometry args={[0.44, 0.5, 0.1, 36]} />
      </mesh>
      <group position={[0, 1.24, 0.1]} rotation={[-0.42, 0, 0]}>
        <Block mat="walnut" tint="#7a583c" size={[width + 0.2, 2.24, 0.1]} position={[0, 0, -0.06]} bevel={0.05} />
        <Painting
          width={width}
          height={2.04}
          px={150}
          text={lines.join('')}
          deps={[lines.join('\n'), on.join()]}
          draw={(c, w, h) => {
            c.fillStyle = '#e9dfc3';
            c.fillRect(0, 0, w, h);
            c.textBaseline = 'middle';
            c.font = codeFont(size, 700);
            const step = Math.min(size * 1.75, h / (rows.length + 0.4));
            const top = (h - step * rows.length) / 2;
            rows.forEach((row, i) => {
              const y = top + step * (i + 0.5);
              if (row.on) {
                c.fillStyle = '#f2b93c';
                c.fillRect(8, y - step * 0.46, w - 16, step * 0.92);
              }
              c.fillStyle = '#23170b';
              c.fillText(row.text, 18, y + 2);
            });
          }}
        />
        <Block mat="brass" size={[width + 0.24, 0.08, 0.2]} position={[0, -1.14, 0.03]} bevel={0.02} cast={false} />
      </group>
    </group>
  );
}
