import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { StageSet } from '../../../../platform/three/sets/types.ts';

/** The loft behind the face of a clock tower. The big dial is on the left, the three race shafts on the right. */
export const ROOM = { x0: -17, x1: 36, z0: -3.6, z1: 15 } as const;

export const DIAL_AT: V3 = [-0.4, 5.0, -2.7];
export const R_IN = 1.72;
export const R_OUT = 2.62;
/** The ring with the figures ends here; the ring that sets the time slice runs outside it. */
export const R_FIGURES = 3.08;
export const R_QUANTUM = 3.38;
/** The slice ring is open at the bottom: 5 ms on the left end, 100 ms on the right end. */
export const QUANTUM_ARC = Math.PI * 0.8;

export const TABLE_AT: V3 = [-0.4, 0.85, 2.2];
export const TABLE_R = 1.7;
export const CONSOLE_AT: V3 = [-0.4, 0.62, 4.95];
export const GAUGE_AT: V3 = [5.0, 0, -0.7];
export const TUBE = 4.4;

/** Shafts: where time 0 is, how long the run is drawn, and how each lane climbs away from the viewer. */
export const LANE_X = 12.6;
export const LANE_W = 9;
export const LANES: readonly { readonly y: number; readonly z: number }[] = [{ y: 2.05, z: 2 }, { y: 3.95, z: 0.1 }, { y: 5.85, z: -1.8 }];
export const PLATE_X = 10.35;
export const RACK_AT: V3 = [0, 0.84, 4.35];
export const GO_AT: V3 = [21.1, 0.95, 4.3];

export const CLOCK_CAMERAS = [
  { position: [1.5, 7.0, 17.4], target: [1.5, 3.3, 0] },
  { position: [15.9, 7.6, 17.6], target: [15.9, 2.95, 0] },
] as const;
export const CLOCK_CLOSING = { position: [12.3, 8.6, 25.6], target: [12.3, 2.8, 0] } as const;

export const CLOCK_KEEPSAKES = {
  arrive: { position: [-7.4, 0.02, 1.7], rotation: [0, 0.2, 0], scale: 1.14 },
  leave: { position: [6.6, 0.02, 6.4], rotation: [0, 0, 0], scale: 1.05 },
} as const;

const room = (act: 0 | 1): StageSet => ({
  id: 'clock-loft',
  background: '#0b0f16',
  fog: [28, 66],
  exposure: 1.06,
  ambient: 0.13,
  sky: ['#c9d7ee', '#1a130c', 0.5],
  // low sun from the left through the roof hatch, a work lantern over the shafts
  sun: { at: act ? [6, 13, 11] : [-9, 13, 10], look: act ? [16, 1.6, 0] : [0, 1.6, 0], color: '#ffe2b8', intensity: 2.5, span: 13 },
  lamp: { at: act ? [17.6, 11, 9] : [5.8, 9, 5.6], color: '#ffb469', intensity: act ? 175 : 135, distance: 40 },
  env: {
    top: '#2c3340',
    horizon: '#4b4438',
    bottom: '#120d0a',
    intensity: 0.72,
    panels: [
      { size: [16, 8], color: '#ffe9c8', power: 3, at: [-2, 14, 5] },
      { size: [5, 15], color: '#bfd4ff', power: 5.6, at: [-16, 6, 5] },
      { size: [4, 10], color: '#ffbf74', power: 4.4, at: [16, 6, 3] },
      { size: [18, 2.6], color: '#fff0d2', power: 2.4, at: [0, 6, -16] },
      { size: [12, 1.4], color: '#ffd9a6', power: 1.8, at: [0, 2, 17] },
    ],
  },
  occlusion: { radius: 0.7, intensity: 2.6 },
});
export const CLOCK_SETS = [room(0), room(1)] as const;
