import { night } from '../observatory/sets.ts';

/** Ground floor: a long chart table, and behind it the mural quadrant the search tree is trained on. */
export const HUB = [-1.9, 2.3, -1.1] as const;
export const REACH = 5.15;
/** Where the trays stand along the front of the table. */
export const TRAY_X = [-5.15, -1.9, 1.35] as const;
export const TRAY_Z = 4.0;
/** How far a tray tips back when it is being worked on. */
export const LEAN = -1.1;
export const CONSOLE = [5.7, 0, 3.9] as const;

export const GARDEN_CAMERA = { position: [2.1, 7.9, 18.4], target: [2.1, 2.55, 0] } as const;
export const GARDEN_CLOSING = { position: [2.7, 6.0, 18.2], target: [2.7, 2.85, -0.4] } as const;
export const GARDEN_SET = night(-0.5, { sun: [-7, 13, 12], look: [0, 2, 0], lamp: [8.6, 8.2, 2.2], span: 12 });
export const GARDEN_KEEPSAKES = {
  arrive: { position: [7.3, 0.02, 0.1], rotation: [0, -0.2, 0], scale: 1.38 },
  leave: { position: [4.95, 0.02, 4.7], rotation: [0, -0.1, 0], scale: 1.1 },
} as const;

/** Radius of the d-th arc when the outermost is `depth`. */
export const arcAt = (depth: number) => (d: number) => (d <= 0 ? 0 : 0.35 + ((REACH - 0.35) * d) / Math.max(4, depth));
export const arcsFor = (depth: number): readonly number[] => Array.from({ length: Math.max(4, depth) }, (_, i) => arcAt(depth)(i + 1));
