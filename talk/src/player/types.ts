import type { ComponentType } from 'react';
import type { Pilot } from '../pilot/pilot.ts';

/** How the live game sits on the stage during a beat. `raised`: moved up a little for the words below it; `dot`: shrunk back into one pixel. */
export type GameMode = 'hidden' | 'full' | 'raised' | 'dot';

/** Modes in which the speaker can take the game over by hand. */
export const playable = (m: GameMode) => m === 'full' || m === 'raised';

/**
 * Brings the game to the state a beat expects.
 * `restore` must work from any state (jumps, going back, after the speaker took over);
 * `run` may assume the previous beat finished cleanly and animates the change instead.
 */
export interface Driver {
  restore(beat: number, pilot: Pilot, signal: AbortSignal): Promise<void>;
  run?(beat: number, pilot: Pilot, signal: AbortSignal): Promise<void>;
}

/** Where the talk's one pixel waits: its middle on the 1920 × 1080 stage, its size, how bright. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly size?: number;
  readonly light?: number;
}

export interface Segment {
  readonly id: string;
  readonly title: string;
  /** Target speaking time, for the speaker's clock. */
  readonly seconds: number;
  readonly beats: number;
  readonly game: GameMode | ((beat: number) => GameMode);
  readonly pixel: (beat: number) => Spot;
  readonly driver?: Driver;
  /** Keys a beat wants for itself (digits of a guess); true if it used the key. */
  readonly onKey?: (beat: number, key: string) => boolean;
  readonly View: ComponentType<{ beat: number }>;
}

export const modeOf = (seg: Segment, beat: number): GameMode => (typeof seg.game === 'function' ? seg.game(beat) : seg.game);
