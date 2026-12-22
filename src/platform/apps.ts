import type { ComponentType } from 'react';
import { APPS } from '../apps/registry.ts';
import type { GradeResult, LevelPhase, ResolvedQuality, TimedAction } from './contracts.ts';
import type { StageSet } from './three/sets/types.ts';

/* An application is one place, one running machine and three acts: play it, take it apart, build it. */

export interface AppAct {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly hints: readonly string[];
  /** The one idea of this act, shown once it is done. */
  readonly takeaway: string;
  /** Lessons that explain what is used here. */
  readonly behind: readonly { readonly lessonId: string; readonly idea: string }[];
  /** `watch`: the act ends by itself once its goal is reached. `submit`: the player asks for a verdict. */
  readonly ends: 'watch' | 'submit';
}

export interface AppViewProps<S, A> {
  readonly state: S;
  readonly dispatch: (action: A) => void;
  readonly act: string;
  readonly phase: LevelPhase;
  readonly quality: ResolvedQuality;
  readonly autoPlaying: boolean;
  readonly grade: GradeResult | null;
}

export interface AppPlace {
  readonly set: StageSet;
  readonly camera: { readonly position: readonly [number, number, number]; readonly target: readonly [number, number, number] };
}

/** One real multiply–add from the player's own round, followed down to the gates. */
export interface AppTrace {
  readonly lead: string;
  /** Under the first page: how often the machine does this. */
  readonly note: string;
  /** What the numbers are, in the order they are used. */
  readonly terms: readonly { readonly name: string; readonly value: number }[];
  readonly picture?: { /** Said aloud in place of the drawing. */ readonly label: string; readonly size: number; readonly values: readonly number[]; readonly marks: readonly number[] };
  readonly program: string;
  /** Registers after each instruction of the real machine. */
  readonly steps: readonly { readonly text: string; readonly regs: readonly number[]; readonly wrote: number | null }[];
  /** The last addition, handed to the gate-level adder. */
  readonly add: { readonly a: number; readonly b: number; readonly sum: number };
}

export interface AppModule<S = any, A = any> {
  readonly acts: readonly AppAct[];
  /** Where the player stands. The same objects must come back for the same place. */
  view(state: S, act: string): AppPlace;
  createInitialState(draft?: unknown): S;
  reduce(state: S, action: A): S;
  /** The state an act starts from: what the player built so far is kept. */
  enter(state: S, act: string): S;
  /** For `watch` acts: null until the goal is reached. For `submit` acts: the verdict. */
  verdict(state: S, act: string): GradeResult | null | Promise<GradeResult>;
  autoSolve(state: S, act: string): readonly TimedAction<A>[];
  serializeDraft(state: S): unknown;
  /** Null until there is something to follow. */
  trace?(state: S): AppTrace | null;
  readonly Scene: ComponentType<AppViewProps<S, A>>;
  /** A slim instrument strip under the scene. */
  readonly Panel: ComponentType<AppViewProps<S, A>>;
}

export interface AppEntry {
  readonly id: string;
  readonly order: number;
  readonly title: string;
  readonly pitch: string;
  readonly courseRef: string;
  readonly acts: readonly string[];
  readonly load: () => Promise<AppModule>;
}

export const APP_BY_ID: Readonly<Record<string, AppEntry>> = Object.fromEntries(APPS.map((a) => [a.id, a]));
export const isAppId = (id: string): boolean => Object.prototype.hasOwnProperty.call(APP_BY_ID, id);
export { APPS };
