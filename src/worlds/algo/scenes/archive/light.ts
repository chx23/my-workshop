import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { StageSet } from '../../../../platform/three/sets/types.ts';

/** Where the sun stands from any table: high on the left, a little in front. */
export const SUN_FROM = [-19, 17, 11] as const;
export const sunWindowAt = (x: number): V3 => [x - 12.6, 11.8, 7.2];

/**
 * Three in the afternoon in the archive. One warm low sun through tall windows, a lot of soft
 * light from plaster and paper. Every room shares it; only the place and the reach differ.
 */
export function afternoon(id: string, x: number, more: { readonly look?: V3; readonly span?: number; readonly lamp?: V3; readonly tone?: string; readonly fog?: readonly [number, number] } = {}): StageSet {
  const look = more.look ?? [x + 1, 0.6, 0.6];
  return {
    id,
    background: more.tone ?? '#6d5a43',
    fog: more.fog ?? [30, 92],
    exposure: 0.96,
    bloom: 0.22,
    ambient: 0.2,
    sky: ['#fff2d8', '#4a3622', 0.62],
    sun: { at: [look[0] + SUN_FROM[0], look[1] + SUN_FROM[1], look[2] + SUN_FROM[2]], look, color: '#ffe8c6', intensity: 2.7, span: more.span ?? 12.5 },
    lamp: { at: more.lamp ?? [x + 7.4, 3.6, 1.5], color: '#ffd08a', intensity: 26, distance: 22 },
    env: {
      top: '#8f7f68',
      horizon: '#a08c6e',
      bottom: '#4b3825',
      intensity: 0.85,
      panels: [
        { size: [14, 9], color: '#fff3dc', power: 2.6, at: [0, 15, 5] },
        { size: [6, 14], color: '#ffe3b0', power: 7, at: [-16, 8, 5] },
        { size: [5, 12], color: '#dfe9f2', power: 2, at: [16, 6, 5] },
        { size: [22, 5], color: '#fff0cf', power: 2.2, at: [0, 9, -16] },
        { size: [14, 2], color: '#ffe8c4', power: 1.4, at: [0, 2.5, 17] },
      ],
    },
    occlusion: { radius: 0.8, intensity: 2.3 },
  };
}
