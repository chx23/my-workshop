import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { SHELF } from './geometry.ts';
import { LIT, Screws, corners } from './parts.tsx';

/**
 * The viewing desk: a cold glass top on which films lie side by side. One cell of film is one bit,
 * always the same width, so the longer film is the bigger file.
 */
export const DESK = { width: 12.3, height: 2.5, lean: -0.78 } as const;
export const CELL = 0.236;

export interface FilmCell {
  readonly text: string;
  readonly look: 'clear' | 'dark' | 'waste' | 'extra' | 'hollow';
  /** A gap in front of this cell: a new group or a new character starts here. */
  readonly cut?: boolean;
  /** Printed over the group that starts here. */
  readonly over?: string;
}

export interface Film {
  readonly caption: string;
  readonly cells: readonly FilmCell[];
  /** Said after the end of the film. */
  readonly end?: string;
  readonly tone?: 'plain' | 'good' | 'bad';
}

const LOOK = {
  clear: ['#f2dfae', '#1d150a'],
  dark: ['#141a22', '#aebccb'],
  waste: ['#6d2a1f', '#ffb9a6'],
  extra: ['#8a5a14', '#ffe2ae'],
  hollow: ['#0c1016', '#4a5663'],
} as const;
const TONE = { plain: '#23303d', good: '#0e5a36', bad: '#9c2414' } as const;
const GAP = 0.055;

/** Shows the first `shown` cells of each film; the rest is still blank stock. */
export function FilmTable({ films, shown }: { films: readonly Film[]; shown: number }) {
  const row = DESK.height / films.length;
  return (
    <Painting
      lit
      width={DESK.width}
      height={DESK.height}
      px={150}
      position={[0, 0, 0.012]}
      text={films.map((f) => f.caption + (f.end ?? '') + f.cells.map((c) => c.text + (c.over ?? '')).join('')).join('') + '01'}
      deps={[films, shown]}
      draw={(c, w, h) => {
        const u = w / DESK.width;
        const glow = c.createLinearGradient(0, 0, 0, h);
        glow.addColorStop(0, '#c4d6ea');
        glow.addColorStop(1, '#9fb6cf');
        c.fillStyle = glow;
        c.fillRect(0, 0, w, h);
        c.textBaseline = 'middle';
        films.forEach((f, i) => {
          const top = i * row * u;
          c.textAlign = 'left';
          c.fillStyle = '#16222e';
          c.font = uiFont(0.27 * u, 700);
          c.fillText(f.caption, 0.22 * u, top + 0.22 * u);
          const y = top + 0.68 * u;
          const tall = (row - 0.8) * u;
          let x = 0.22 * u;
          const from = x;
          const count = i === films.length - 1 ? Math.min(shown, f.cells.length) : f.cells.length;
          for (let k = 0; k < count; k += 1) {
            const cell = f.cells[k];
            if (cell.cut && k) x += GAP * u;
            const [fill, ink] = LOOK[cell.look];
            c.fillStyle = '#10161d';
            c.fillRect(x, y, CELL * u, tall);
            c.fillStyle = fill;
            c.fillRect(x + 0.012 * u, y + 0.07 * u, (CELL - 0.024) * u, tall - 0.14 * u);
            // sprocket holes
            c.fillStyle = '#b7cbe0';
            c.fillRect(x + CELL * 0.32 * u, y + 0.018 * u, CELL * 0.36 * u, 0.035 * u);
            c.fillRect(x + CELL * 0.32 * u, y + tall - 0.053 * u, CELL * 0.36 * u, 0.035 * u);
            c.fillStyle = ink;
            c.textAlign = 'center';
            c.font = codeFont(0.29 * u, 700);
            c.fillText(cell.text, x + (CELL * u) / 2, y + tall / 2 + 0.01 * u);
            if (cell.over) {
              c.fillStyle = '#16222e';
              c.font = codeFont(0.25 * u, 700);
              c.textAlign = 'left';
              c.fillText(cell.over, x + 0.02 * u, top + 0.54 * u);
            }
            x += CELL * u;
          }
          if (count === 0) {
            c.strokeStyle = 'rgba(20,30,40,0.45)';
            c.setLineDash([0.12 * u, 0.09 * u]);
            c.lineWidth = 0.02 * u;
            c.strokeRect(from, y, w - from * 2, tall);
            c.setLineDash([]);
          }
          if (f.end && count === 0) {
            c.fillStyle = TONE.plain;
            c.textAlign = 'center';
            c.font = uiFont(0.3 * u, 700);
            c.fillText(f.end, w / 2, y + tall / 2);
          } else if (f.end && count === f.cells.length) {
            c.fillStyle = TONE[f.tone ?? 'plain'];
            c.textAlign = 'right';
            c.font = uiFont(0.34 * u, 700);
            c.fillText(f.end, w - 0.24 * u, top + 0.26 * u);
          }
        });
      }}
    />
  );
}

/** Counts up to `total` in steps after `run` changes. A film is laid out piece by piece, not at once. */
export function useLaying(total: number, run: unknown, seconds: number): number {
  const [n, setN] = useState(total);
  const first = useRef(true);
  useEffect(() => {
    if (first.current || stageBridge.motionReduced()) {
      first.current = false;
      setN(total);
      return;
    }
    let k = 0;
    const steps = Math.min(16, Math.max(1, total));
    setN(0);
    const t = window.setInterval(() => {
      k += 1;
      setN(Math.round((total * k) / steps));
      if (k >= steps) window.clearInterval(t);
    }, (seconds * 1000) / steps);
    return () => window.clearInterval(t);
    // a new run starts over, even with the same length
  }, [total, run, seconds]);
  return Math.min(n, total);
}

/** Lettering on the front edge of the shelf, right under the control it belongs to. */
export const ShelfNote = ({ x, text, lit = false }: { x: number; text: string; lit?: boolean }) => (
  <Engraving glow text={text} height={0.36} weight={600} color={lit ? '#ffc65a' : '#e9d9b6'} position={[x, -0.275, 0.68]} />
);

export function FilmDesk({ position, children, shelf }: { position: V3; children: ReactNode; shelf?: ReactNode }) {
  const { width: w, height: h } = DESK;
  return (
    <group position={[...position]}>
      <group position={[0, 1.34, 0]} rotation={[DESK.lean, 0, 0]}>
        <Block mat="aluminium" tint="#6d757d" size={[w + 0.5, h + 0.5, 0.34]} position={[0, 0, -0.2]} bevel={0.08} />
        <Block mat="blackSteel" size={[w + 0.14, h + 0.14, 0.06]} position={[0, 0, -0.03]} bevel={0.02} cast={false} />
        <Screws at={corners(w + 0.5, h + 0.5, -0.02, 0.12)} />
        <mesh material={LIT.cold} position={[0, 0, 0.004]}>
          <planeGeometry args={[w, h]} />
        </mesh>
        {children}
      </group>
      {[-1, 1].map((s) => (
        <Block key={s} mat="iron" size={[0.34, 1.3, 1.5]} position={[s * (w / 2 - 0.4), 0.5, -0.55]} bevel={0.06} />
      ))}
      {shelf ? (
        <group position={[0, 0, SHELF.z]}>
          <Block mat="walnut" size={[w + 0.5, 0.56, 1.3]} position={[0, 0.27, 0]} bevel={0.06} />
          <Block mat="brass" size={[w + 0.54, 0.05, 1.38]} position={[0, 0.04, 0]} bevel={0.02} cast={false} />
          <Block mat="plastic" tint="#120d0a" size={[w + 0.2, 0.42, 0.05]} position={[0, 0.275, 0.65]} bevel={0.02} cast={false} />
          <group position={[0, SHELF.y, 0]}>{shelf}</group>
        </group>
      ) : null}
    </group>
  );
}
