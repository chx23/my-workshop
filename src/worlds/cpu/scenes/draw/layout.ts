import { programCamera, programKeepsakes, wordSet } from '../word/layout.ts';

/** Three places along the cream machine: draw, run it through the pipeline, read it through the cache. */
export const DRAW_STATIONS = [0, 22, 45] as const;
export const DRAW_HALL = { x0: -20, x1: 66 } as const;
export const DRAW_SEAMS = [-6.5, 6.5, 13.4, 30, 36.6, 53.4];
/** Where the operator's things lie. */
export const DRAW_DESKS = [5.45];
export const DRAW_TAPES = [-10, 10, 33.4, 59];

const wide = (x: number) => ({ position: [x + 1.55, 9.2, 17.4], target: [x + 1.55, 4.75, 1.4] }) as const;
export const DRAW_CAMERAS = [programCamera(DRAW_STATIONS[0]), wide(DRAW_STATIONS[1]), wide(DRAW_STATIONS[2])] as const;
/** A step back from the cache, up to the gantry where all three results hang. */
export const DRAW_CLOSING = { position: [DRAW_STATIONS[2] + 1.6, 11, 24.6], target: [DRAW_STATIONS[2] + 1.6, 7.3, 1.4] } as const;
export const DRAW_KEEPSAKES = {
  ...programKeepsakes(0, 0),
  leave: { position: [DRAW_STATIONS[2] + 5.6, 1.0, 6.8], rotation: [-0.12, 0, 0], scale: 1 },
} as const;
export const DRAW_SETS = DRAW_STATIONS.map((x) => wordSet('machine-hall', x + (x ? 1.5 : 0)));
