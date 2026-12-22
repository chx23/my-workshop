import type { Carried } from './relics.ts';
import type { ComponentType } from 'react';
import type { StageSet } from './three/sets/types.ts';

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
  /** The order used before acts were regrouped into chapters. Meeting either list opens the lesson. */
  readonly earlierPrerequisiteIds?: readonly string[];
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

/** One act of the chapter being played, as the others see it. */
export interface ActView {
  readonly id: string;
  readonly title: string;
  /** Live for the act on stage, restored from the draft for the others, undefined until its module has loaded. */
  readonly state: unknown;
  readonly record?: CompletionRecord;
}

/** Everything a scene shared by several acts needs to stay one continuous place. */
export interface ChapterView {
  /** What the previous chapter handed over (or a sample of it). Null for the very first chapter and for sandboxes. */
  readonly carried: Carried | null;
  readonly acts: readonly ActView[];
  readonly index: number;
  /** The act has just been passed and the next one is about to begin. */
  readonly handingOver: boolean;
  /** The whole chapter is finished and its closing scene is running. */
  readonly closing: boolean;
  /** Bumps when the player asks to watch the result again. */
  readonly replay: number;
}

/** A place for a keepsake in a chapter's room. It faces +z before `rotation`; at scale 1 it is about 2.7 wide and 2.2 high. */
export interface KeepsakeSpot {
  readonly position: readonly [number, number, number];
  readonly rotation?: readonly [number, number, number];
  readonly scale?: number;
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
  readonly chapter: ChapterView;
}

/** What a finished chapter hands to the next one. Its shape is fixed per chapter in `relics.ts`. */
export interface ChapterRelic {
  readonly kind: string;
  readonly data: unknown;
  readonly caption: string;
}

export interface LevelModule<S = any, A = any> {
  readonly id: string;
  readonly brief: LevelBrief;
  /**
   * `stage`: full-bleed 3D stage, panel docked on the right.
   * `workspace`: a large 2D workspace (code / circuit) with the 3D stage beside it.
   */
  readonly layout: 'stage' | 'workspace';
  /**
   * What to call the workspace on its button ('源程序', '电路图'). Naming it says that everything the
   * task asks for can also be done in the scene, so the page gives the scene the whole width and
   * opens the workspace only on request. The choice is remembered.
   */
  readonly editor?: string;
  /** Optional handoff from the previous independently solved checkpoint. */
  inheritDraft?(previousDraft: unknown, currentDraft: unknown): unknown;
  createInitialState(draft?: unknown): S;
  reduce(state: S, action: A): S;
  grade(state: S): GradeResult | Promise<GradeResult>;
  /** Scripted demo built from the same actions a player dispatches. Empty for sandboxes. */
  autoSolve(state: S): readonly TimedAction<A>[];
  serializeDraft?(state: S): unknown;
  /**
   * Says, in one sentence for the player, what of an older draft no longer fits because the task
   * itself has changed. The page then keeps an untouched copy of that draft in the save.
   */
  outgrown?(draft: unknown): string | null;
  /** R3F scene content rendered inside the platform <Stage>. */
  readonly Scene: ComponentType<LevelViewProps<S, A>>;
  /** 2D controls rendered in the dock / workspace. */
  readonly Panel: ComponentType<LevelViewProps<S, A>>;
  /** Acts naming the same key share one live scene: moving between them never remounts it. */
  readonly stageKey?: string;
  /** The physical room around the scene. Omitted: the standard wafer stage. */
  readonly set?: StageSet;
  /** On the last act: the keepsake built from every act's state. */
  relic?(acts: readonly unknown[]): ChapterRelic | null;
  /**
   * Where the page sets down the thing carried in (`arrive`) and the one carried away (`leave`). It
   * draws both, and the camera opens on the first and leaves through the second. Every act of a
   * chapter names the same object, so nothing moves when the act changes.
   */
  readonly keepsakes?: { readonly arrive?: KeepsakeSpot; readonly leave?: KeepsakeSpot };
  /** On the last act: the view of the whole room once the chapter is finished. */
  readonly closing?: { readonly position: readonly [number, number, number]; readonly target: readonly [number, number, number] };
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
  // Something already finished can always be opened again, even when an older save skipped its prerequisites.
  if (unlockMode === 'demo' || lesson.kind === 'sandbox' || lesson.prerequisiteIds.length === 0 || completions[lesson.id]) {
    return true;
  }
  const met = (ids: readonly string[]) => ids.every((id) => Boolean(completions[id]));
  return met(lesson.prerequisiteIds) || (lesson.earlierPrerequisiteIds !== undefined && met(lesson.earlierPrerequisiteIds));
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
