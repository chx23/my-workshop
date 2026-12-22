import { APPS, type AppEntry } from '../apps.ts';

/** What stands on the turntable: the console first, then one working model per application. */
export interface Exhibit {
  readonly id: string;
  readonly app: AppEntry | null;
  /** Chapters it is made of (by first act), in course order. */
  readonly uses: readonly string[];
  /** Short name on the guide strip and on the brass plate. */
  readonly name: string;
  /** Middle of the machine: the camera looks at it and dives into it. */
  readonly heart: readonly [number, number, number];
  /** Distance of the camera. */
  readonly range: number;
}

/** Chapters whose course pages an application builds on; see `courseRef` in apps/registry.ts. */
const USES: Readonly<Record<string, readonly string[]>> = {
  sound: ['D01', 'D04'],
  video: ['D01', 'D04'],
  boot: ['V01', 'O01', 'O03'],
  disk: ['D04', 'A01', 'FS01'],
  arm: ['D04', 'I01', 'N01'],
  tree: ['A04', 'I01'],
  lock: ['A01', 'T04'],
};
const LOOKS: Readonly<Record<string, readonly [name: string, heart: Exhibit['heart'], range: number]>> = {
  sound: ['录音机', [0, 2.5, 0], 17.2],
  video: ['放映机', [0, 2.8, 0], 17.6],
  boot: ['主机箱', [0, 3.0, 0], 17.6],
  disk: ['硬盘', [0, 2.2, 0], 16.5],
  arm: ['机械臂', [0, 2.4, 0], 17],
  tree: ['棋树', [0, 3.1, 0], 18],
  lock: ['金库门', [0, 2.9, 0], 17],
};

export const EXHIBITS: readonly Exhibit[] = [
  { id: 'console', app: null, uses: ['L10', 'R06', 'C04', 'I01'], name: '迷宫游戏机', heart: [0, 0.7, 0], range: 23 },
  ...APPS.map((app) => ({ id: app.id, app, uses: USES[app.id], name: LOOKS[app.id][0], heart: LOOKS[app.id][1], range: LOOKS[app.id][2] })),
];
export const placeOfExhibit = (id: string): number => EXHIBITS.findIndex((e) => e.id === id);
