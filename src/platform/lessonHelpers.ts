import type { LessonMeta, WorldId } from './contracts.ts';

/** [id, title, subtitle, courseRef, flags?] */
export type LessonRow = readonly [string, string, string, string, { flagship?: boolean; extension?: boolean; requires?: readonly string[]; /** Chapter order: open after these instead of the previous row (which still counts). */ after?: readonly string[] }?];

/**
 * Builds a world's lesson list. Lessons form a linear chain inside the world; the first
 * lesson's prerequisites come from `entry` (lessons in other worlds). A sandbox is appended
 * last and is always open.
 */
export function buildLessons(
  world: WorldId,
  entry: readonly string[],
  rows: readonly LessonRow[],
  sandbox: readonly [string, string, string]
): readonly LessonMeta[] {
  const lessons: LessonMeta[] = rows.map(([id, title, subtitle, courseRef, flags], index) => ({
    id,
    world,
    order: index + 1,
    kind: 'lesson' as const,
    title,
    subtitle,
    courseRef,
    prerequisiteIds: flags?.after ?? flags?.requires ?? (index === 0 ? entry : [rows[index - 1][0]]),
    ...(flags?.after ? { earlierPrerequisiteIds: [rows[index - 1][0]] } : {}),
    ...(flags?.flagship ? { flagship: true } : {}),
    ...(flags?.extension ? { extension: true } : {}),
  }));
  lessons.push({
    id: sandbox[0],
    world,
    order: rows.length + 1,
    kind: 'sandbox',
    title: sandbox[1],
    subtitle: sandbox[2],
    courseRef: '自由实验',
    prerequisiteIds: [],
  });
  return lessons;
}
