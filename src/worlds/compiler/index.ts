import type { LevelLoader } from '../../platform/contracts.ts';

/** Lazy level modules of this world, keyed by lesson id. Missing ids render the "under construction" stage. */
export const levels: Readonly<Record<string, LevelLoader>> = {
  C01: () => import('./levels/C01.level.tsx').then((m) => m.default),
  C02: () => import('./levels/C02.level.tsx').then((m) => m.default),
  C03: () => import('./levels/C03.level.tsx').then((m) => m.default),
  C04: () => import('./levels/C04.level.tsx').then((m) => m.default),
  C05: () => import('./levels/C05.level.tsx').then((m) => m.default),
  C06: () => import('./levels/C06.level.tsx').then((m) => m.default),
  C07: () => import('./levels/C07.level.tsx').then((m) => m.default),
  'S-COMPILER': () => import('./levels/S-COMPILER.level.tsx').then((m) => m.default),
};

export type { MazeFrame, Direction, PixelWrite } from './engine/maze.ts';
export const loadMaze = () => import('./engine/maze.ts');
