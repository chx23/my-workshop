import { chapterByStep, earned, type ChapterMeta } from '../chapters.ts';
import type { UnifiedWorkspace } from '../contracts.ts';
import type { Journey } from '../journey.ts';
import { journeyChapters } from '../journeys.ts';
import { RELICS, fits, type RelicChapter, type RelicKind } from '../relics.ts';

/** Gold: every act done by the player. Violet: at least one act only watched. Dull: still acts to do. */
export type Lamp = 'own' | 'seen' | 'dark';
type Records = UnifiedWorkspace['completions'];

export const lampOf = (chapter: ChapterMeta, records: Records): Lamp =>
  !chapter.stepIds.every((id) => records[id]) ? 'dark' : earned(records, chapter) ? 'own' : 'seen';
/** How far the track towards a station carries current. */
export const reached = (chapter: ChapterMeta, records: Records): number => chapter.stepIds.filter((id) => records[id]).length / chapter.stepIds.length;
/** Where the player goes on: the first station not finished, or the last one of all. */
export const nextStation = (records: Records): ChapterMeta =>
  journeyChapters.find((c) => lampOf(c, records) === 'dark') ?? journeyChapters[journeyChapters.length - 1];

export interface Shelved {
  readonly chapterId: string;
  readonly name: string;
  readonly kind: RelicKind;
  /** Null while its place on the shelf is empty. */
  readonly data: unknown;
  readonly caption: string;
}
/** The twenty-five places of the shelf, in journey order. Damaged records leave their place empty. */
export function shelve(relics: Journey['relics']): readonly Shelved[] {
  return journeyChapters.map((c) => {
    const kept = relics[c.id];
    // the first saves of version 7 kept a byte as a bare number
    const data = kept?.kind === 'byte' && typeof kept.data === 'number' ? { pattern: kept.data } : kept?.data;
    const own = Boolean(kept) && fits(c.id, kept.kind, data);
    return { chapterId: c.id, name: chapterByStep[c.id].story!.relic, kind: RELICS[c.id as RelicChapter].kind, data: own ? data : null, caption: own ? kept.caption : '' };
  });
}
