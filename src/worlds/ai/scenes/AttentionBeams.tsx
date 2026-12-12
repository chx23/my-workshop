import { COLORS, FlowPath, InstancedCells, Label, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import type { ResolvedQuality } from '../../../platform/contracts.ts';

/** Token orbs on a line, with arcs of light from one query orb to every key, thick as its weight. */
export function TokenOrbs({
  tokens,
  origin,
  spacing,
  query,
  hot,
  stagger = false,
  onPick,
  size = 0.42,
  colors,
}: {
  tokens: readonly string[];
  origin: V3;
  spacing: number;
  query: number | null;
  hot?: number | null;
  stagger?: boolean;
  onPick?: (i: number) => void;
  size?: number;
  colors?: readonly string[];
}) {
  return (
    <group>
      {tokens.map((t, i) => {
        const p: V3 = [origin[0] + i * spacing, origin[1], origin[2]];
        const c = colors?.[i] ?? (i === query ? COLORS.gold : i === hot ? COLORS.green : COLORS.cyan);
        return (
          <group key={i}>
            <mesh
              position={p}
              onClick={
                onPick
                  ? (e) => {
                      e.stopPropagation();
                      onPick(i);
                    }
                  : undefined
              }
              onPointerOver={onPick ? () => (document.body.style.cursor = 'pointer') : undefined}
              onPointerOut={onPick ? () => (document.body.style.cursor = '') : undefined}
            >
              <sphereGeometry args={[size, 28, 28]} />
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={i === query ? 1 : 0.5} />
            </mesh>
            <Label position={[p[0], p[1] - size - (stagger ? 0.25 + (i % 2) * 0.47 : 0.45), p[2]]} size={stagger ? 'sm' : 'md'} tone={i === query ? 'gold' : 'default'} onClick={onPick ? () => onPick(i) : undefined}>
              {t}
            </Label>
          </group>
        );
      })}
    </group>
  );
}

export function Beams({ weights, query, origin, spacing, quality, maskFrom }: { weights: readonly number[]; query: number; origin: V3; spacing: number; quality: ResolvedQuality; maskFrom?: number }) {
  const q: V3 = [origin[0] + query * spacing, origin[1], origin[2]];
  return (
    <group>
      {weights.map((w, j) => {
        if (j === query || w < 0.005) return null;
        const k: V3 = [origin[0] + j * spacing, origin[1], origin[2]];
        const h = 0.6 + Math.abs(j - query) * 0.55;
        const mid: V3 = [(q[0] + k[0]) / 2, q[1] + h, q[2] - 0.3];
        const future = maskFrom !== undefined && j > maskFrom;
        return (
          <group key={j}>
            <FlowPath points={[q, mid, k]} sharp={false} color={future ? COLORS.coral : COLORS.gold} active={w > 0.08} radius={0.015 + w * 0.13} packets={quality === 'low' ? 1 : 3} speed={0.6} />
            <Label position={[mid[0], mid[1] + 0.3, mid[2]]} size="sm" tone={future ? 'coral' : w > 0.3 ? 'gold' : 'dim'}>
              <span className="mono">{Math.round(w * 100)}%</span>
            </Label>
          </group>
        );
      })}
      <mesh position={q} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.6, 0.02 + weights[query] * 0.12, 10, 40]} />
        <meshBasicMaterial color={COLORS.gold} toneMapped={false} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}

/** An n×n attention matrix as a carpet of columns; row = query, column = key. Upper triangle is the future. */
export function AttentionCarpet({ weights, origin, cell, query }: { weights: readonly (readonly number[])[]; origin: V3; cell: number; query: number }) {
  const cells: CellSpec[] = [];
  weights.forEach((row, i) =>
    row.forEach((w, j) => {
      const h = Math.max(0.02, w * 2.2);
      const future = j > i;
      cells.push({
        position: [origin[0] + j * cell, origin[1] + h / 2, origin[2] + i * cell],
        scale: [1, h / (cell * 0.8), 1],
        color: future ? (w > 0.001 ? COLORS.coral : COLORS.bit0) : i === query ? COLORS.gold : COLORS.cyan,
      });
    }),
  );
  return <InstancedCells cells={cells} size={cell * 0.8} emissive={0.6} />;
}
