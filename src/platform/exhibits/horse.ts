/**
 * A galloping horse in twelve frames, after the 1878 photographs that started moving pictures.
 * The poses are computed from the phase of each leg, so neighbouring frames really differ and the
 * strip really runs when it is played.
 */
export const FRAMES = 12;
export const CELL = { w: 160, h: 120 } as const;

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function leg(c: Ctx, x: number, y: number, phase: number, hind: boolean, shade: string) {
  const s = Math.sin(phase * TAU);
  // the lower leg folds while the leg comes forward and is straight when it carries
  const fold = Math.max(0, Math.cos(phase * TAU)) ** 1.3;
  const a = (hind ? -0.08 : 0.06) + s * 0.86;
  const b = a + (hind ? -1 : -1) * fold * 1.45 + (hind ? 0.12 : 0);
  const L1 = 21, L2 = 22;
  const kx = x + Math.sin(a) * L1, ky = y + Math.cos(a) * L1;
  const fx = kx + Math.sin(b) * L2, fy = ky + Math.cos(b) * L2;
  c.strokeStyle = shade;
  c.lineCap = c.lineJoin = 'round';
  c.lineWidth = hind ? 9.5 : 8;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(kx, ky);
  c.stroke();
  c.lineWidth = 4.4;
  c.beginPath();
  c.moveTo(kx, ky);
  c.lineTo(fx, fy);
  c.stroke();
  c.lineWidth = 5.2;
  c.beginPath();
  c.moveTo(fx, fy);
  c.lineTo(fx + Math.sin(b + 1.2) * 4.5, fy + Math.cos(b + 1.2) * 4.5);
  c.stroke();
}

/** One frame into a cell whose top left corner is at (x0, y0). */
export function drawFrame(c: Ctx, frame: number, x0: number, y0: number): void {
  const p = (((frame % FRAMES) + FRAMES) % FRAMES) / FRAMES;
  c.save();
  c.beginPath();
  c.rect(x0, y0, CELL.w, CELL.h);
  c.clip();
  c.translate(x0, y0);
  const sky = c.createLinearGradient(0, 0, 0, CELL.h);
  sky.addColorStop(0, '#f8dfab');
  sky.addColorStop(1, '#e5b872');
  c.fillStyle = sky;
  c.fillRect(0, 0, CELL.w, CELL.h);
  // the numbered backdrop of the photographs stands still
  c.fillStyle = 'rgba(94,55,20,0.3)';
  for (let i = 0; i < 6; i += 1) c.fillRect(12 + i * 27, 0, 1.6, 97);
  c.fillStyle = '#a5743c';
  c.fillRect(0, 97, CELL.w, CELL.h);
  c.fillStyle = '#7d5226';
  c.fillRect(0, 97, CELL.w, 2);

  c.translate(78, 50 - 4 * Math.sin(p * TAU + 0.6));
  c.rotate(0.07 * Math.sin(p * TAU - 0.5));
  leg(c, -25, 6, p + 0.55, true, '#4a3018');
  leg(c, 21, 8, p + 0.12, false, '#4a3018');
  c.fillStyle = c.strokeStyle = '#1f120a';
  // tail
  c.lineCap = 'round';
  c.lineWidth = 5.5;
  c.beginPath();
  c.moveTo(-33, -6);
  c.quadraticCurveTo(-46, -12 - 4 * Math.sin(p * TAU), -57, -2 + 6 * Math.sin(p * TAU + 0.8));
  c.stroke();
  // trunk, neck and head
  const nod = 3 * Math.sin(p * TAU + 0.3);
  c.beginPath();
  c.moveTo(-34, -8);
  c.bezierCurveTo(-26, -16, -8, -10, 8, -13);
  c.bezierCurveTo(18, -17, 27, -25, 38, -33 + nod);
  c.lineTo(41, -39 + nod);
  c.lineTo(44, -34 + nod);
  c.bezierCurveTo(50, -31 + nod, 56, -24 + nod, 60, -19 + nod);
  c.quadraticCurveTo(58, -13 + nod, 53, -15 + nod);
  c.quadraticCurveTo(46, -20 + nod, 42, -18 + nod);
  c.bezierCurveTo(36, -8, 32, 6, 25, 12);
  c.bezierCurveTo(10, 17, -8, 9, -20, 13);
  c.bezierCurveTo(-34, 14, -40, 0, -34, -8);
  c.fill();
  leg(c, -27, 5, p + 0.42, true, '#1f120a');
  leg(c, 23, 7, p, false, '#1f120a');
  // rider
  c.lineWidth = 7;
  c.beginPath();
  c.moveTo(-1, -14);
  c.lineTo(10, -29 + nod * 0.5);
  c.stroke();
  c.lineWidth = 3.6;
  c.beginPath();
  c.moveTo(9, -27 + nod * 0.5);
  c.lineTo(24, -22 + nod * 0.6);
  c.moveTo(-1, -13);
  c.lineTo(9, -3);
  c.lineTo(3, 9);
  c.stroke();
  c.beginPath();
  c.arc(14, -36 + nod * 0.5, 5.4, 0, TAU);
  c.fill();
  c.restore();
}

export const BLOCKS = { cols: 16, rows: 12 } as const;
/** Which 10×10 blocks differ from the frame before: exactly what a video file has to store. */
export function changedBlocks(before: Uint8ClampedArray, after: Uint8ClampedArray, threshold = 14): boolean[] {
  const size = CELL.w / BLOCKS.cols;
  return Array.from({ length: BLOCKS.cols * BLOCKS.rows }, (_, i) => {
    const bx = (i % BLOCKS.cols) * size, by = Math.floor(i / BLOCKS.cols) * size;
    let sum = 0;
    for (let y = by; y < by + size; y += 1) for (let x = bx; x < bx + size; x += 1) sum += Math.abs(before[(y * CELL.w + x) * 4] - after[(y * CELL.w + x) * 4]);
    return sum / (size * size) > threshold;
  });
}
