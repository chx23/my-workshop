import { LESSON_BY_ID, getMissingPrerequisites } from '../catalog.ts';
import type { ChapterMeta } from '../chapters.ts';
import { lessonRoute, navigate } from '../router.ts';
import { useWorkspace } from '../store.ts';

/** The acts of a chapter as one line: where you are, what is done, what is still ahead. */
export function ActLine({ chapter, current }: { chapter: ChapterMeta; current: string }) {
  const ws = useWorkspace((s) => s.ws);
  if (chapter.stepIds.length < 2) return null;
  return (
    <nav className="act-line" aria-label="本关的几幕" data-testid="act-line">
      {chapter.stepIds.map((id, i) => {
        const record = ws.completions[id];
        const locked = ws.unlockMode === 'guided' && getMissingPrerequisites(LESSON_BY_ID[id], ws.completions).length > 0;
        const here = id === current;
        return (
          <button
            key={id}
            type="button"
            className="act-line__act"
            data-testid={`act-${id}`}
            data-done={record?.origin ?? 'none'}
            aria-current={here ? 'step' : undefined}
            disabled={locked}
            onClick={() => !here && navigate(lessonRoute(id))}
          >
            <span className="act-line__dot mono" aria-hidden>
              {record ? '✓' : i + 1}
            </span>
            <span className="act-line__title">{LESSON_BY_ID[id].title}</span>
          </button>
        );
      })}
    </nav>
  );
}
