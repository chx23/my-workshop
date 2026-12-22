import type { StageSet } from '../../../../platform/three/sets/types.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/**
 * The observatory at night: blue air in the windows, warm lamps indoors. Every floor uses the same
 * recipe; only the station it lights and the warmth of its lamp change.
 */
export function night(x: number, over: { readonly sun?: V3; readonly look?: V3; readonly lamp?: V3; readonly lampPower?: number; readonly span?: number; readonly warmth?: string; readonly exposure?: number; readonly id?: string } = {}): StageSet {
  const at = (p: V3): V3 => [x + p[0], p[1], p[2]];
  return {
    id: over.id ?? 'observatory',
    background: '#0c1220',
    fog: [30, 78],
    exposure: over.exposure ?? 1.08,
    ambient: 0.12,
    sky: ['#a9bfe8', '#22160d', 0.5],
    sun: { at: at(over.sun ?? [-8, 13, 11]), look: at(over.look ?? [-1, 1.2, 0]), color: over.warmth ?? '#ffe9cb', intensity: 2.35, span: over.span ?? 11.5 },
    lamp: { at: at(over.lamp ?? [7.4, 7.2, 1.4]), color: '#ffb066', intensity: over.lampPower ?? 120, distance: 36 },
    env: {
      top: '#28324c',
      horizon: '#4a4038',
      bottom: '#140e0a',
      intensity: 0.75,
      panels: [
        { size: [15, 7], color: '#fff0d6', power: 3.1, at: [-2, 14, 5] },
        { size: [4, 14], color: '#8fb4ff', power: 5.2, at: [-16, 7, 3] },
        { size: [4, 9], color: '#ffb469', power: 4.2, at: [16, 5, 4] },
        { size: [18, 2.2], color: '#ffdfb4', power: 1.9, at: [0, 4, -16] },
        { size: [12, 1.6], color: '#ffd9a6', power: 1.9, at: [0, 2, 17] },
      ],
    },
    occlusion: { radius: 0.7, intensity: 2.4 },
  };
}
