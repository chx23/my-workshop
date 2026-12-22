import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { Signal } from '../../engine/contracts.ts';
import { FACE_TILT } from './Readout.tsx';

const W = 4.3;
const H = 3.5;
const CELL = 0.6;
const NAMES = -1.76;
/** Middle of the column of weight 2^i. */
const column = (i: number) => 0.67 - i * CELL;

export interface Sum4 {
  readonly a: number;
  readonly b: number;
  readonly carryIn: number;
  readonly signed: boolean;
  /** What the player's board gives. */
  readonly got: Signal | undefined;
}

const bitsOf = (n: number) => [3, 2, 1, 0].map((i) => (n >> i) & 1);
const value = (n: number, signed: boolean) => (signed && n > 7 ? n - 16 : n);

/**
 * The same sum worked out in chalk, column by column, next to the board that is meant to do it.
 * The row above it is what is left in four bits, which need not be the true answer. The bottom row
 * is the board's own; a column that disagrees turns red.
 */
export function Slate({ position, sum }: { position: V3; sum: Sum4 }) {
  const { a, b, carryIn, signed, got } = sum;
  const added = signed ? b ^ 15 : b;
  const total = a + added + carryIn;
  const carries = [1, 2, 3, 4].map((i) => ((a & (2 ** i - 1)) + (added & (2 ** i - 1)) + carryIn) >> i);
  return (
    // what is chalked up, readable from outside like the pins of the board
    <group position={[...position]} name="slate" userData={{ carries }}>
      <Block mat="walnut" tint="#b98d62" size={[W - 0.4, 0.3, 1.5]} position={[0, 0.15, -0.55]} />
      <group position={[0, H * 0.41 + 0.24, -0.3]} rotation={[FACE_TILT, 0, 0]}>
        <Block mat="walnut" tint="#c9a077" size={[W + 0.24, H + 0.24, 0.24]} position={[0, 0, -0.14]} bevel={0.06} />
        <Painting
          width={W}
          height={H}
          px={110}
          lit
          text="留下板上进位？"
          deps={[a, b, carryIn, signed, got]}
          draw={(c, w, h) => {
            const s = w / W;
            c.fillStyle = '#1d2a28';
            c.fillRect(0, 0, w, h);
            c.fillStyle = 'rgba(220,235,225,0.05)';
            for (let i = 0; i < 9; i += 1) c.fillRect((i * 83) % w, (i * 57) % h, w * 0.3, 14);
            c.textBaseline = 'middle';
            const chalk = '#c2cabf';
            const put = (text: string, x: number, y: number, colour = chalk, size = 0.44, font = codeFont) => {
              c.font = font(size * s, 700);
              c.fillStyle = colour;
              c.textAlign = 'center';
              c.fillText(text, w / 2 + x * s, y * s);
            };
            const line = (text: string, y: number, n: number, dec: string) => {
              put(text, NAMES, y, '#a9bbb2', 0.36, uiFont);
              bitsOf(n).forEach((v, i) => put(String(v), column(3 - i), y, v ? '#d9ac58' : chalk));
              put(dec, 1.66, y, '#a9bbb2', 0.38);
            };
            line('A', 1.08, a, String(value(a, signed)));
            line(signed ? '¬B' : 'B', 1.62, added, String(value(added, signed)));
            // what each column hands to the next one
            carries.forEach((v, i) => put(String(v), column(i + 1), 0.42, v ? '#d9ac58' : '#7d8a86', 0.36));
            put('进位', 1.6, 0.42, '#a9bbb2', 0.32, uiFont);
            if (carryIn) put('+1', 1.12, 1.35, '#7bb6c1', 0.34);
            c.strokeStyle = '#a9bbb2';
            c.lineWidth = 0.035 * s;
            c.beginPath();
            c.moveTo(0.2 * s, 1.96 * s);
            c.lineTo(w - 0.2 * s, 1.93 * s);
            c.stroke();
            line('留下', 2.33, total & 15, String(value(total & 15, signed)));
            put('板上', NAMES, 2.97, '#7bb6c1', 0.36, uiFont);
            const want = bitsOf(total & 15);
            [3, 2, 1, 0].forEach((k, i) => {
              const v = typeof got === 'number' ? (got >> k) & 1 : null;
              put(v === null ? '?' : String(v), column(k), 2.97, v === null ? '#7d8a86' : v === want[i] ? '#7fc398' : '#e56f78');
            });
            if (typeof got === 'number') put(String(value(got, signed)), 1.66, 2.97, got === (total & 15) ? '#7fc398' : '#e56f78', 0.38);
          }}
        />
      </group>
    </group>
  );
}
