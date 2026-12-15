import type { ComponentType } from 'react';
import type { Pilot } from '../pilot/pilot.ts';

/** How the live game sits on the stage during a beat. */
export type GameMode = 'hidden' | 'window' | 'node' | 'full' | 'stage' | 'backdrop';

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

/**
 * Where the camera pushes in once a beat has settled: game elements (CSS selector, their union)
 * and/or a rectangle in game pixels (the game always renders at 1600 × 900).
 */
export interface Focus {
  readonly sel?: string;
  readonly rect?: readonly [number, number, number, number];
  /** Extra room around the target, in game pixels. */
  readonly pad?: number;
  /** Largest zoom on the stage (default 1.8). */
  readonly max?: number;
}

export interface Segment {
  readonly id: string;
  readonly title: string;
  /** Target speaking time, for the speaker's clock. */
  readonly seconds: number;
  readonly beats: number;
  readonly game: GameMode | ((beat: number) => GameMode);
  readonly driver?: Driver;
  readonly focus?: (beat: number) => Focus | null;
  readonly View: ComponentType<{ beat: number }>;
}

export const modeOf = (seg: Segment, beat: number): GameMode => (typeof seg.game === 'function' ? seg.game(beat) : seg.game);
