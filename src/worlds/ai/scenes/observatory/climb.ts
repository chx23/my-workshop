type P = readonly [number, number, number];

/**
 * Where a carried thing goes for the eye looking through `aim`: along the bench at `level`, and from
 * the front of the rack (`face`, a z) straight up it. On the bench alone a word or a template that
 * stands upright would send the hand far behind the wall.
 */
export function climb(eye: P, aim: P, level: number, face: number): P {
  const d = [aim[0] - eye[0], aim[1] - eye[1], aim[2] - eye[2]] as const;
  const at = (t: number): P => [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t];
  const flat = d[1] < 0 ? at((level - eye[1]) / d[1]) : null;
  if (flat && flat[2] >= face) return flat;
  return at((face - eye[2]) / d[2]);
}

/** The hook in front of which the hand is, or -1. Hooks stand in a row; `reach` is how far before the rack it counts. */
export function hookAt(p: P, xs: readonly number[], face: number, reach: number): number {
  if (p[2] > face + reach) return -1;
  const gap = xs.length > 1 ? Math.abs(xs[1] - xs[0]) / 2 : 1.2;
  let best = -1;
  xs.forEach((x, i) => {
    if (Math.abs(p[0] - x) <= gap && (best < 0 || Math.abs(p[0] - x) < Math.abs(p[0] - xs[best]))) best = i;
  });
  return best;
}
