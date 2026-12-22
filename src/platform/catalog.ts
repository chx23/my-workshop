import { WORLD_MODULES } from '../worlds/registry.ts';
import {
  isLessonUnlocked,
  type CompletionRecord,
  type LessonMeta,
  type LevelLoader,
  type UnlockMode,
  type WorldId,
  type WorldMeta,
  type WorldModule,
} from './contracts.ts';

export const WORLDS: readonly WorldMeta[] = WORLD_MODULES.map((m) => m.meta);

export const WORLD_BY_ID: Readonly<Record<WorldId, WorldModule>> = Object.fromEntries(
  WORLD_MODULES.map((m) => [m.meta.id, m])
) as Record<WorldId, WorldModule>;

export const CATALOG: readonly LessonMeta[] = WORLD_MODULES.flatMap((m) => m.lessons);
export const ALL_LESSONS: readonly LessonMeta[] = CATALOG.filter((l) => l.kind === 'lesson');
export const ALL_SANDBOXES: readonly LessonMeta[] = CATALOG.filter((l) => l.kind === 'sandbox');

export const LESSON_BY_ID: Readonly<Record<string, LessonMeta>> = Object.fromEntries(
  CATALOG.map((item) => [item.id, item])
);

export function hasLesson(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(LESSON_BY_ID, id);
}

export function isWorldId(id: string): id is WorldId {
  return Object.prototype.hasOwnProperty.call(WORLD_BY_ID, id);
}

export function getWorldItems(world: WorldId): readonly LessonMeta[] {
  return WORLD_BY_ID[world].lessons;
}

export function getWorldLessons(world: WorldId): readonly LessonMeta[] {
  return WORLD_BY_ID[world].lessons.filter((l) => l.kind === 'lesson');
}

export function getLevelLoader(lessonId: string): LevelLoader | null {
  const lesson = LESSON_BY_ID[lessonId];
  if (!lesson) return null;
  const levels = WORLD_BY_ID[lesson.world].levels;
  return Object.prototype.hasOwnProperty.call(levels, lessonId) ? levels[lessonId] : null;
}

export function getMissingPrerequisites(
  lesson: LessonMeta,
  completions: Readonly<Record<string, CompletionRecord>>
): readonly LessonMeta[] {
  if (isLessonUnlocked(lesson, completions, 'guided')) return [];
  return lesson.prerequisiteIds
    .filter((id) => !completions[id])
    .map((id) => LESSON_BY_ID[id])
    .filter((l): l is LessonMeta => Boolean(l));
}

/** A world is open once its first lesson is unlocked. */
export function isWorldUnlocked(
  world: WorldId,
  completions: Readonly<Record<string, CompletionRecord>>,
  unlockMode: UnlockMode
): boolean {
  const first = getWorldLessons(world)[0];
  return first ? isLessonUnlocked(first, completions, unlockMode) : true;
}

/**
 * Next lesson after `currentLessonId` inside its world; after the last lesson, the first
 * still-incomplete lesson of a world that the current world unlocks; otherwise null.
 */
export function getNextLesson(
  currentLessonId: string,
  completions: Readonly<Record<string, CompletionRecord>> = {}
): LessonMeta | null {
  const current = LESSON_BY_ID[currentLessonId];
  if (!current || current.kind === 'sandbox') return null;
  const inWorld = getWorldLessons(current.world);
  const idx = inWorld.findIndex((l) => l.id === current.id);
  if (idx >= 0 && idx < inWorld.length - 1) return inWorld[idx + 1];
  const dependents = ALL_LESSONS.filter(
    (l) => l.world !== current.world && l.prerequisiteIds.includes(current.id)
  );
  const fresh = dependents.find((l) => !completions[l.id]);
  return fresh ?? dependents[0] ?? null;
}

/** First unlocked-but-incomplete lesson of a world, else its first lesson. */
export function getResumeLesson(
  world: WorldId,
  completions: Readonly<Record<string, CompletionRecord>>,
  unlockMode: UnlockMode
): LessonMeta {
  const lessons = getWorldLessons(world);
  const pending = lessons.find((l) => !completions[l.id] && isLessonUnlocked(l, completions, unlockMode));
  return pending ?? lessons[0];
}

/** Speculative imports never create a lesson or change a draft. Actual navigation reports errors. */
export function warmLesson(id: string) {
  void getLevelLoader(id)?.().catch(() => undefined);
}
