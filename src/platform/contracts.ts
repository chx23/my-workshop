import type { ComponentType } from 'react';

/* ------------------------------------------------------------------ */
/* Worlds & lessons                                                     */
/* ------------------------------------------------------------------ */

export const WORLD_IDS = ['bits', 'logic', 'cpu', 'compiler', 'os', 'algo', 'ai', 'theory'] as const;
export type WorldId = (typeof WORLD_IDS)[number];

export type UnlockMode = 'guided' | 'demo';
export type QualityMode = 'auto' | 'high' | 'low';
export type ResolvedQuality = 'high' | 'low';
export type LessonKind = 'lesson' | 'sandbox';
export type CompletionOrigin = 'user' | 'auto' | 'demo';

export interface WorldMeta {
  readonly id: WorldId;
  readonly order: number;
  readonly title: string;
  /** One plain sentence: what you will do in this world. */
  readonly pitch: string;
  readonly chapterRefs: string;
  /** CSS custom property name of the world accent, e.g. `--w-cpu`. */
  readonly accentVar: string;
  readonly prerequisiteWorlds: readonly WorldId[];
  /** Grid slot of the world block on the wafer map: [col, row, width, depth] in die units. */
  readonly mapSlot: readonly [number, number, number, number];
}

export interface LessonMeta {
  readonly id: string;
  readonly world: WorldId;
  readonly order: number;
  readonly kind: LessonKind;
  readonly title: string;
  readonly subtitle: string;
  readonly courseRef: string;
  readonly prerequisiteIds: readonly string[];
  /** Flagship 3D set-piece levels get a larger node on the world constellation. */
  readonly flagship?: boolean;
  /** Marks content beyond the course syllabus. */
  readonly extension?: boolean;
}

export interface CompletionRecord {
  readonly lessonId: string;
  readonly completedAt: string;
  readonly origin: CompletionOrigin;
  readonly hintsUsed: number;
  readonly stars?: number;
  readonly proofHash?: string;
  readonly summary?: string;
}

export interface UnifiedWorkspace {
  readonly version: 2;
  readonly updatedAt: string;
  readonly unlockMode: UnlockMode;
  readonly quality: QualityMode;
  readonly introsSeen: Readonly<Record<string, true>>;
  readonly activeLessons: Readonly<Partial<Record<WorldId, string>>>;
  readonly completions: Readonly<Record<string, CompletionRecord>>;
  readonly drafts: Readonly<Record<string, unknown>>;
}

/* ------------------------------------------------------------------ */
/* Level modules                                                        */
/* ------------------------------------------------------------------ */

export interface GradeCheck {
  readonly label: string;
  readonly passed: boolean;
  readonly detail?: string;
}

export interface GradeResult {
  readonly passed: boolean;
  /** Plain-language one-liner shown in the result banner. */
  readonly summary: string;
  readonly checks: readonly GradeCheck[];
  /** 0–3 efficiency stars (optional). */
  readonly stars?: number;
  /** Short metric chips, e.g. 周期 132. */
  readonly metrics?: readonly { readonly label: string; readonly value: string }[];
  /** World-specific payload a scene can use to replay / highlight the first failure. */
  readonly focus?: unknown;
}

export interface CourseContrast {
  /** What the textbook / slides say. */
  readonly course: string;
  /** What this level adds or does differently. */
  readonly here: string;
}

export interface LevelBrief {
  /** One-sentence goal, imperative voice. */
  readonly goal: string;
  /** Numbered only because they are a real sequence. */
  readonly steps?: readonly string[];
  /** Exactly three tiers, from nudge to near-answer. */
  readonly hints: readonly [string, string, string];
  readonly contrast?: CourseContrast;
  /** The one idea this level is about, shown on the payoff screen. */
  readonly takeaway: string;
}

export interface IntroShot {
  /** Camera position and look-at target in scene units. */
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly durationMs: number;
  readonly caption?: string;
}

export interface TimedAction<A> {
  readonly action: A;
  /** Delay before this action at 1x speed. */
  readonly delayMs: number;
  readonly caption?: string;
}

export type LevelPhase = 'intro' | 'play' | 'grading' | 'result';

export interface LevelViewProps<S, A> {
  readonly state: S;
  readonly dispatch: (action: A) => void;
  readonly phase: LevelPhase;
  readonly quality: ResolvedQuality;
  readonly autoPlaying: boolean;
  readonly grade: GradeResult | null;
  readonly lesson: LessonMeta;
}

export interface LevelModule<S = any, A = any> {
  readonly id: string;
  readonly brief: LevelBrief;
  /**
   * `stage`: full-bleed 3D stage, panel docked on the right.
   * `workspace`: a large 2D workspace (code / circuit) with the 3D stage beside it.
   */
  readonly layout: 'stage' | 'workspace';
  /** Optional handoff from the previous independently solved checkpoint. */
  inheritDraft?(previousDraft: unknown, currentDraft: unknown): unknown;
  createInitialState(draft?: unknown): S;
  reduce(state: S, action: A): S;
  grade(state: S): GradeResult | Promise<GradeResult>;
  /** Scripted demo built from the same actions a player dispatches. Empty for sandboxes. */
  autoSolve(state: S): readonly TimedAction<A>[];
  serializeDraft?(state: S): unknown;
  /** R3F scene content rendered inside the platform <Stage>. */
  readonly Scene: ComponentType<LevelViewProps<S, A>>;
  /** 2D controls rendered in the dock / workspace. */
  readonly Panel: ComponentType<LevelViewProps<S, A>>;
  readonly intro?: readonly IntroShot[];
  /** Default orbit camera when playing. */
  readonly camera?: { readonly position: readonly [number, number, number]; readonly target: readonly [number, number, number] };
}

export type LevelLoader = () => Promise<LevelModule>;

export interface WorldModule {
  readonly meta: WorldMeta;
  readonly lessons: readonly LessonMeta[];
  readonly levels: Readonly<Record<string, LevelLoader>>;
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                         */
/* ------------------------------------------------------------------ */

export interface ProgressSummary {
  readonly total: number;
  readonly completed: number;
  readonly userCompleted: number;
  readonly autoCompleted: number;
  readonly demoCompleted: number;
  readonly percent: number;
}

export function isLessonUnlocked(
  lesson: LessonMeta,
  completions: Readonly<Record<string, CompletionRecord>>,
  unlockMode: UnlockMode
): boolean {
  if (unlockMode === 'demo' || lesson.kind === 'sandbox' || lesson.prerequisiteIds.length === 0) {
    return true;
  }
  return lesson.prerequisiteIds.every((reqId) => Boolean(completions[reqId]));
}

/**
 * Neither an auto-solve nor a demo completion ever overwrites an existing user-earned
 * completion; a user completion always upgrades auto/demo. Stars only ever go up.
 */
export function mergeCompletion(
  existing: Readonly<Record<string, CompletionRecord>>,
  next: CompletionRecord
): Record<string, CompletionRecord> {
  const prev = existing[next.lessonId];
  if (prev && prev.origin === 'user' && next.origin !== 'user') {
    return { ...existing };
  }
  const stars = Math.max(prev?.stars ?? 0, next.stars ?? 0);
  return { ...existing, [next.lessonId]: stars > 0 ? { ...next, stars } : next };
}

export function computeTrackProgress(
  items: readonly LessonMeta[],
  completions: Readonly<Record<string, CompletionRecord>>
): ProgressSummary {
  const lessons = items.filter((item) => item.kind === 'lesson');
  let userCompleted = 0;
  let autoCompleted = 0;
  let demoCompleted = 0;
  for (const lesson of lessons) {
    const rec = completions[lesson.id];
    if (!rec) continue;
    if (rec.origin === 'user') userCompleted += 1;
    else if (rec.origin === 'auto') autoCompleted += 1;
    else demoCompleted += 1;
  }
  const completed = userCompleted + autoCompleted + demoCompleted;
  const total = lessons.length;
  return {
    total,
    completed,
    userCompleted,
    autoCompleted,
    demoCompleted,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}
