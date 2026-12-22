import type { V3 } from '../three/primitives.tsx';

/** The 16 × 16 cells of the console's screen: distance between two of them, and where each lies. */
export const pitch = 0.42;
export const pixelAt = (i: number, y: number): V3 => [((i % 16) - 7.5) * pitch, y, ((i >> 4) - 7.5) * pitch];
