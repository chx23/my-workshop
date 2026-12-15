import type { ComponentType } from 'react';
import type { Pilot } from '../pilot/pilot.ts';

/** How the live game sits on the stage during a beat. */
export type GameMode = 'hidden' | 'window' | 'full' | 'stage' | 'backdrop';

/** Modes in which the speaker can take the game over by hand. */
export const playable = (m: GameMode) => m === 'full' || m === 'stage';

/**
 * Brings the game to the state a beat expects.
 * `restore` must work from any state (jumps, going back, after the speaker took over);
 * `run` may assume the previous beat finished cleanly and animates the change instead.
 */
export interface Driver {
  restore(beat: number, pilot: Pilot, signal: AbortSignal): Promise<void>;
  run?(beat: number, pilot: Pilot, signal: AbortSignal): Promise<void>;
}

export interface Segment {
  readonly id: string;
  readonly title: string;
  /** Target speaking time, for the speaker's clock. */
  readonly seconds: number;
  readonly beats: number;
  readonly game: GameMode | ((beat: number) => GameMode);
  readonly driver?: Driver;
  readonly View: ComponentType<{ beat: number }>;
}

export const modeOf = (seg: Segment, beat: number): GameMode => (typeof seg.game === 'function' ? seg.game(beat) : seg.game);
