import type { StageSet } from '../../../../platform/three/sets/types.ts';
import { hallSet } from '../hall/sets.ts';

/** The cream sixteen-bit machine. Each chapter is its own stretch of it; places stand side by side. */
export const PROGRAM_PITCH = 13;
export const programCamera = (x: number) => ({ position: [x, 9.3, 18.6], target: [x, 4.7, 1.4] }) as const;
export const programClosing = (x: number) => ({ position: [x, 10.4, 23.4], target: [x, 6.7, 1.4] }) as const;
/** Top of the wooden stand that carries the keepsake on the sloping desk. */
export const KEEPSAKE_STAND = [2.72, 2.03, 3.05] as const;
export const programKeepsakes = (first: number, last: number) =>
  ({
    /** On the stand at the right of the first desk, near enough to read. */
    arrive: { position: [first + KEEPSAKE_STAND[0], KEEPSAKE_STAND[1], KEEPSAKE_STAND[2]], rotation: [-0.3, -0.04, 0], scale: 1.12 },
    leave: { position: [last + 2.9, 1.0, 6.8], rotation: [-0.12, 0, 0], scale: 1 },
  }) as const;
export const wordSet = (id: string, x: number, span = 13): StageSet => {
  const s = hallSet(id, x, span);
  // cream enamel gives back far more light than the green machine
  return { ...s, exposure: 0.86, sun: { ...s.sun!, intensity: 1.75 }, lamp: { ...s.lamp!, intensity: 60 } };
};
/**
 * Place of card `i` of `n` on the desk. At the first place of a chapter the right-hand third of the
 * desk belongs to the keepsake that was brought in, so the cards lie two to a row.
 */
export const cardSpot = (i: number, n: number, beside = false): readonly [number, number, number] => {
  const [cols, z0, dz] = beside || n > 6 ? [beside ? 2 : 3, -1.39, 0.87] : [3, -1.16, 1.04];
  return [((i % cols) - 1) * 2.7, 0.02, z0 + Math.floor(i / cols) * dz];
};
