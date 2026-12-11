/**
 * Marching-squares contour lines over a regular height grid (the vertex layout of a
 * `PlaneGeometry` with `cols × rows` vertices, row-major). Returns flat xyz pairs for
 * `LineSegments`: every two points form one segment lying on the iso-level. Each point is
 * interpolated between the grid vertices (x, y, z all interpolated, then `lift` added to y), so
 * the lines sit exactly on the surface.
 */
export function contourSegments(positions: ArrayLike<number>, cols: number, rows: number, levels: readonly number[], lift = 0): number[] {
  const out: number[] = [];
  const y = (i: number) => positions[i * 3 + 1];
  const edgePoint = (a: number, b: number, level: number) => {
    const ya = y(a);
    const yb = y(b);
    const t = ya === yb ? 0.5 : (level - ya) / (yb - ya);
    out.push(
      positions[a * 3] + (positions[b * 3] - positions[a * 3]) * t,
      ya + (yb - ya) * t + lift,
      positions[a * 3 + 2] + (positions[b * 3 + 2] - positions[a * 3 + 2]) * t
    );
  };
  for (const level of levels) {
    for (let r = 0; r < rows - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        // corners in order around the cell: a → b → e → d
        const ring = [a, b, e, d];
        const crossings: [number, number][] = [];
        for (let k = 0; k < 4; k += 1) {
          const p = ring[k];
          const q = ring[(k + 1) % 4];
          if (y(p) < level !== y(q) < level) crossings.push([p, q]);
        }
        // 2 crossings: one segment; 4 (saddle): pair them in order around the cell.
        for (let k = 0; k + 1 < crossings.length; k += 2) {
          edgePoint(crossings[k][0], crossings[k][1], level);
          edgePoint(crossings[k + 1][0], crossings[k + 1][1], level);
        }
      }
    }
  }
  return out;
}
