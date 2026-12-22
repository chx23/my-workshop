/** Number wheels on the reading desk: which digits they show for an answer, and what they spell. */
export interface WheelGroup {
  readonly digits: number;
  /** How many of them stand behind the point. */
  readonly decimals?: number;
  readonly before?: string;
  readonly after?: string;
}

/** One digit per wheel, all groups in a row. An answer that does not fit shows its last digits. */
export function readWheels(value: string, groups: readonly WheelGroup[]): number[] {
  const parts = value.trim().split(/[\s,，]+/);
  return groups.flatMap((g, k) => {
    const n = Number(parts[k]);
    const scaled = Number.isFinite(n) && n > 0 ? Math.round(n * 10 ** (g.decimals ?? 0)) : 0;
    return [...String(scaled).padStart(g.digits, '0').slice(-g.digits)].map(Number);
  });
}

export function composeWheels(digits: readonly number[], groups: readonly WheelGroup[]): string {
  let k = 0;
  return groups
    .map((g) => {
      const n = Number(digits.slice(k, (k += g.digits)).join(''));
      return g.decimals ? String(+(n / 10 ** g.decimals).toFixed(g.decimals)) : String(n);
    })
    .join(' ');
}
