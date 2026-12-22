import type { ThreeEvent } from '@react-three/fiber';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { FACE_TILT } from './Readout.tsx';

const W = 4;
const LINE = 0.42;
const SHOWN = 8;
const H = SHOWN * LINE + 0.66;

export interface ListingProps {
  readonly position: V3;
  readonly title: string;
  readonly lines: readonly string[];
  /** The instruction the machine is on. */
  readonly at: number | null;
  /** New cards go in after this line. */
  readonly cursor?: number | null;
  readonly wrong?: number | null;
  readonly onPick?: (line: number) => void;
}

/** The program on a sheet of listing paper. The line being carried out is marked; click a line to work on it. */
export function Listing({ position, title, lines, at, cursor = null, wrong = null, onPick }: ListingProps) {
  const { handlers } = useHot(Boolean(onPick));
  // keep the line at work in sight, with a few before it
  const look = at ?? cursor ?? 0;
  const top = Math.max(0, Math.min(lines.length - SHOWN, look - 4));
  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (!onPick || !e.uv || e.delta > 6) return;
    e.stopPropagation();
    const i = top + Math.floor(((1 - e.uv.y) * H - 0.58) / LINE);
    if (i < top || i >= Math.min(lines.length, top + SHOWN)) return;
    sfx('tick');
    onPick(i);
  };
  return (
    <group position={[...position]} userData={{ listing: true }}>
      <Block mat="walnut" tint="#b98d62" size={[W - 0.4, 0.3, 1.5]} position={[0, 0.15, -0.55]} />
      <group position={[0, H * 0.41 + 0.2, -0.3]} rotation={[FACE_TILT, 0, 0]} {...handlers} onClick={onPick ? pick : undefined}>
        <Block mat="walnut" tint="#c9a077" size={[W + 0.2, H + 0.2, 0.2]} position={[0, 0, -0.12]} bevel={0.05} />
        <Painting
          width={W}
          height={H}
          px={110}
          text={title + lines.join('')}
          deps={[title, lines.join('\n'), at, cursor, wrong, top]}
          draw={(c, w, h) => {
            const s = w / W;
            c.fillStyle = '#c6c4b0';
            c.fillRect(0, 0, w, h);
            c.textBaseline = 'middle';
            c.textAlign = 'left';
            c.font = uiFont(0.39 * s, 700);
            c.fillStyle = '#26323a';
            c.fillText(title, 0.2 * s, 0.3 * s);
            for (let i = 0; i < SHOWN; i += 1) {
              const k = top + i;
              const y = (0.58 + i * LINE) * s;
              if (i % 2 === 0) {
                c.fillStyle = 'rgba(90,150,130,0.2)';
                c.fillRect(0, y, w, LINE * s);
              }
              if (k >= lines.length) continue;
              if (k === at) {
                c.fillStyle = '#ffc24a';
                c.fillRect(0, y, w, LINE * s);
              }
              if (k === cursor) {
                c.fillStyle = '#1b8c9c';
                c.fillRect(0, y + (LINE - 0.05) * s, w, 0.07 * s);
              }
              c.font = codeFont(0.4 * s, 500);
              c.fillStyle = '#6d7a74';
              c.fillText(String(k), 0.16 * s, y + (LINE / 2) * s);
              c.font = codeFont(0.4 * s, 700);
              c.fillStyle = k === wrong ? '#b3261e' : '#1a2329';
              c.fillText(lines[k], 0.78 * s, y + (LINE / 2) * s, w - 0.86 * s);
            }
          }}
        />
      </group>
    </group>
  );
}
