import { APP_BY_ID, type AppEntry } from '../apps.ts';
import { LESSON_BY_ID, WORLD_BY_ID } from '../catalog.ts';
import { chapterByStep, type ChapterMeta } from '../chapters.ts';
import type { UnifiedWorkspace, WorldId } from '../contracts.ts';
import type { Journey } from '../journey.ts';
import { appDone, LEGS } from '../journeys.ts';
import { lampOf, type Lamp } from './progress.ts';

export type Entry =
  | { readonly kind: 'stop'; readonly id: string; readonly chapter: ChapterMeta; readonly state: Lamp }
  | { readonly kind: 'app'; readonly id: string; readonly app: AppEntry; readonly state: Lamp };
export interface Section {
  readonly id: string;
  readonly title: string;
  readonly entries: readonly Entry[];
}
export interface Sieve {
  readonly text: string;
  readonly world: WorldId | null;
  readonly state: Lamp | null;
}
export const OPEN_SIEVE: Sieve = { text: '', world: null, state: null };

/** Everything a visitor might type for a chapter: its words, its acts, their numbers and their world. */
function wordsOf(e: Entry): string {
  if (e.kind === 'app') return `${e.app.title} ${e.app.pitch} 应用`;
  const { chapter: c } = e;
  const acts = c.stepIds.map((id) => `${id} ${LESSON_BY_ID[id].title} ${LESSON_BY_ID[id].subtitle}`).join(' ');
  return `${c.title} ${c.story!.thread} ${c.story!.relic} ${acts} ${WORLD_BY_ID[c.world].meta.title}`;
}

/** The whole journey as a list, leg by leg, thinned by the sieve. Legs with nothing left are dropped. */
export function directory(records: UnifiedWorkspace['completions'], journey: Journey, sieve: Sieve): readonly Section[] {
  const asked = sieve.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return LEGS.map((l) => {
    const all: Entry[] = [
      ...l.chapters.map((id): Entry => ({ kind: 'stop', id, chapter: chapterByStep[id], state: lampOf(chapterByStep[id], records) })),
      ...l.apps.map((id): Entry => ({ kind: 'app', id, app: APP_BY_ID[id], state: appDone(journey, id) ? 'own' : 'dark' })),
    ];
    return {
      id: l.id,
      title: l.title,
      entries: all.filter((e) => {
        if (sieve.world && (e.kind !== 'stop' || e.chapter.world !== sieve.world)) return false;
        if (sieve.state && e.state !== sieve.state) return false;
        const words = asked.length ? wordsOf(e).toLowerCase() : '';
        return asked.every((w) => words.includes(w));
      }),
    };
  }).filter((s) => s.entries.length);
}
