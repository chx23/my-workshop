import type { StageSet } from '../../../../platform/three/sets/types.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { PSTATES, type PState, type TransitionName } from '../../engine/process.ts';
import type { P2 } from '../parts.tsx';

/** An old desktop computer on its back with the lid off. Both acts work inside the same case. */
export const BOARD = { x0: -8.6, x1: 7.9, z0: -5.4, z1: 8.4 } as const;

export const STICK_Z = [-4.35, -2.75, -1.15] as const;
export const STICK_X = -3.55;
export const CHIP_GAP = 0.82;
export const ROM_AT: V3 = [-6.0, 0, 2.7];
export const CPU_AT: V3 = [1.4, 0, 2.9];
export const DISK_AT: V3 = [5.0, 0, -2.0];
export const PLATTER = 2.12;
export const POWER_AT: V3 = [4.75, 0, 4.35];

/** Places for the two markers of the loader: ROM first, then the three sticks. */
export const LOAD_DOCKS: readonly V3[] = [[-4.35, 0, 1.7], ...STICK_Z.map((z): V3 => [0.3, 0, z + 0.42])];
export const ENTRY_DOCKS: readonly V3[] = [[-4.35, 0, 3.1], ...STICK_Z.map((z): V3 => [1.5, 0, z + 0.42])];

/** From ROM to the processor, along the front of the sticks. */
export const FETCH_PATH: readonly P2[] = [[-4.95, 2.4], [-3.2, 2.4], [-2.6, 2.9], [0.1, 2.9]];

export const PADS: Readonly<Record<PState, { readonly at: V3; readonly size: P2; readonly seats: readonly P2[] }>> = {
  new: { at: [-5.1, 0, 6.35], size: [2.3, 1.9], seats: [[0, 0], [0.75, 0.1], [-0.75, 0.1]] },
  ready: { at: [-1.2, 0, 6.35], size: [3.9, 1.9], seats: [[1.2, 0], [0, 0], [-1.2, 0]] },
  running: { at: CPU_AT, size: [2.6, 2.6], seats: [[0, 0], [0.7, 0], [-0.7, 0]] },
  waiting: { at: [4.9, 0, 6.35], size: [3.0, 1.9], seats: [[-0.1, 0], [1.0, 0], [-1.05, 0.05]] },
  terminated: { at: [5.3, 0, 2.5], size: [3.3, 1.7], seats: [[-1.05, 0], [0, 0], [1.05, 0]] },
};
export const PAD_TOP: Readonly<Record<PState, number>> = { new: 0.2, ready: 0.24, running: 0.46, waiting: 0.2, terminated: 0.16 };
export const PAD_IDS = PSTATES;

export const ROUTES: Readonly<Record<TransitionName, { readonly path: readonly P2[]; readonly label: P2 }>> = {
  admit: { path: [[-3.9, 6.35], [-3.2, 6.35]], label: [-3.15, 7.62] },
  dispatch: { path: [[-1.7, 5.3], [-1.7, 3.3], [-0.05, 3.3]], label: [-2.75, 4.3] },
  timeout: { path: [[0.45, 4.3], [0.45, 5.3]], label: [-0.45, 4.62] },
  block: { path: [[2.2, 4.3], [2.2, 5.75], [3.3, 5.75]], label: [3.05, 5.02] },
  wake: { path: [[3.3, 6.95], [0.85, 6.95]], label: [2.08, 7.55] },
  exit: { path: [[2.8, 2.5], [3.55, 2.5]], label: [3.2, 1.75] },
};

export const PC_CAMERAS = [
  { position: [1.2, 11.0, 14.8], target: [1.2, 0.2, 0.35] },
  { position: [0.9, 9.4, 18.6], target: [0.9, 0.5, 2.0] },
] as const;
export const PC_CLOSING = { position: [3.2, 8.4, 20.2], target: [3.0, 0.7, 1.7] } as const;

/** Both on the desk behind the case, on the shelf beside the monitor. */
export const PC_KEEPSAKES = {
  arrive: { position: [-2.75, 0.86, -6.75], rotation: [0, 0.06, 0], scale: 1.5 },
  leave: { position: [2.0, -0.6, 10.2], rotation: [0, -0.05, 0], scale: 0.95 },
} as const;

/** Dawn through the blinds from the left, one desk lamp on the right. */
export const PC_SET: StageSet = {
  id: 'open-pc',
  background: '#0a0d13',
  fog: [26, 60],
  exposure: 1.06,
  ambient: 0.12,
  sky: ['#cfdcf2', '#15130f', 0.5],
  sun: { at: [-9.5, 14, 6.5], look: [0, 0, 0.5], color: '#e3ecff', intensity: 2.9, span: 12.5 },
  lamp: { at: [8.9, 8.0, -4.4], color: '#ffc078', intensity: 175, distance: 36 },
  env: {
    top: '#2b3544',
    horizon: '#46505e',
    bottom: '#100f10',
    intensity: 0.7,
    panels: [
      { size: [16, 8], color: '#dfeaff', power: 2.8, at: [-3, 14, 5] },
      { size: [5, 15], color: '#bcd2ff', power: 6, at: [-16, 6, 4] },
      { size: [4, 9], color: '#ffc27a', power: 4.2, at: [15, 6, -1] },
      { size: [18, 2.4], color: '#dbe6f7', power: 1.7, at: [0, 5, -16] },
      { size: [12, 1.4], color: '#ffd9a6', power: 1.6, at: [0, 2, 17] },
    ],
  },
  occlusion: { radius: 0.7, intensity: 2.6 },
};
