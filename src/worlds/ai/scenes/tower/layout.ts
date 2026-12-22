import { night } from '../observatory/sets.ts';
import { textWidth } from '../observatory/parts.tsx';

/** Top floor, under the open dome: one walnut bench, four stations. The sentence rides along it. */
export const STATIONS = [0, 26, 52, 78] as const;
export const BENCH = { x0: -20, x1: 98, z0: -5.4, z1: 7.4 } as const;

const at = (s: number, x: number, y: number, z: number) => [STATIONS[s] + x, y, z] as const;
export const TOWER_CAMERAS = [
  { position: at(0, 1.9, 8.8, 17.2), target: at(0, 1.9, 1.75, 0.6) },
  { position: at(1, 1.9, 9.4, 16.9), target: at(1, 1.9, 1.1, 1.1) },
  { position: at(2, 1.9, 10.2, 15.8), target: at(2, 1.9, 0.85, 1.0) },
  { position: at(3, 1.75, 8.6, 17.4), target: at(3, 1.75, 1.7, 0.7) },
] as const;
export const TOWER_CLOSING = { position: at(3, 1.85, 7.5, 17.3), target: at(3, 1.85, 1.7, 0.2) } as const;
export const TOWER_SETS = STATIONS.map((x) => night(x, { sun: [-6, 14, 10], look: [0, 1, 0.4], lamp: [8.2, 7.6, 2.0], lampPower: 135, span: 12, exposure: 1.1, warmth: '#ffe4bf' }));
export const TOWER_KEEPSAKES = {
  arrive: { position: at(0, 1.75, 0.02, -3.3), rotation: [0, -0.04, 0], scale: 1.32 },
  leave: { position: at(3, 4.75, 0.02, -2.2), rotation: [0, -0.1, 0], scale: 1.12 },
} as const;

/** Where the trolley with the sentence stops at each station: x from the station, z. */
export const STOPS = [
  [5.2, 5.6],
  [-3.0, 2.9],
  [5.2, 5.6],
  [-1.6, 2.4],
] as const;

export const WORD_HEIGHT = 0.42;
export interface Seat {
  readonly x: number;
  readonly w: number;
}

/** Where each word plate stands on the trolley, centred on it. */
export function seatsOf(words: readonly string[], gap = 0.16): readonly Seat[] {
  const widths = words.map((t) => Math.max(0.8, textWidth(t, WORD_HEIGHT) + 0.3));
  let x = -(widths.reduce((s, w) => s + w, 0) + gap * (words.length - 1)) / 2;
  return widths.map((w) => {
    const seat = { x: x + w / 2, w };
    x += w + gap;
    return seat;
  });
}

export const trolleyWidth = (seats: readonly Seat[]): number => (seats.length ? seats[seats.length - 1].x + seats[seats.length - 1].w / 2 - seats[0].x + seats[0].w / 2 : 1);
