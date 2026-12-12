import { COLORS, ChipBlock, Label, type V3 } from '../../../platform/three/primitives.tsx';
import type { Board } from '../engine/search/puzzle.ts';

/** A large eight-puzzle board: one chip per tile with its number, gold when it is already home. */
export function BoardSlab({
  board,
  position,
  label,
  tone = 'default',
  marks,
  cell = 0.78,
  inspect,
  selected,
}: {
  board: Board;
  position: V3;
  label?: string;
  tone?: 'default' | 'green' | 'coral' | 'gold';
  /** Optional small number per cell (e.g. Manhattan distance of that tile). */
  marks?: readonly number[];
  cell?: number;
  inspect?: (index:number) => void;
  selected?: number;
}) {
  return (
    <group position={[...position]}>
      {board.map((v, i) => {
        if (v === 0) return null;
        const x = ((i % 3) - 1) * cell;
        const z = (Math.floor(i / 3) - 1) * cell;
        const home = v === i + 1;
        return (
          <group key={i}>
            <ChipBlock position={[x, 0, z]} size={[cell * 0.9, 0.22, cell * 0.9]}
              color={i === selected ? COLORS.green : home ? COLORS.gold : COLORS.cyan} glow={selected === i ? 0.86 : home ? 0.32 : 0.22}
              onClick={inspect ? e => { e.stopPropagation(); if(e.delta < 5) inspect(i); } : undefined} />
            <Label position={[x, 0.3, z]} size="sm" tone={home ? 'gold' : 'default'}>
              <span className="mono">
                {v}
                {marks && marks[i] > 0 ? <sub style={{ color: 'var(--coral)', marginLeft: 2 }}>{marks[i]}</sub> : null}
              </span>
            </Label>
          </group>
        );
      })}
      {label ? (
        <Label position={[0, 0.5, -cell * 1.9]} size="md" tone={tone === 'default' ? 'dim' : tone}>
          {label}
        </Label>
      ) : null}
    </group>
  );
}
