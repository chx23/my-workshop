import { create } from 'zustand';
import { useJourney } from './journey.ts';
import { mergeCompletion, type CompletionRecord, type QualityMode, type UnifiedWorkspace, type UnlockMode, type WorldId } from './contracts.ts';
import { createDefaultWorkspace, importWorkspaceJson, loadWorkspace, resetWorkspaceProgress, saveWorkspace, LEGACY_STORAGE_KEY, STORAGE_KEY } from './storage.ts';

interface WorkspaceStore {
  readonly ws: UnifiedWorkspace;
  readonly epoch: number;
  setUnlockMode(mode: UnlockMode): void;
  setQuality(mode: QualityMode): void;
  complete(record: CompletionRecord): void;
  saveDraft(key: string, value: unknown, fromAuto: boolean): void;
  markIntroSeen(lessonId: string): void;
  setActive(world: WorldId, lessonId: string): void;
  replace(ws: UnifiedWorkspace): void;
  resetProgress(): void;
}

export const autoDraftKey = (key: string) => 'auto:' + key;

const touch = (ws: UnifiedWorkspace, patch: Partial<UnifiedWorkspace>): UnifiedWorkspace => ({
  ...ws,
  ...patch,
  updatedAt: new Date().toISOString(),
});

export const useWorkspace = create<WorkspaceStore>((set, get) => ({
  ws: typeof window === 'undefined' ? createDefaultWorkspace() : loadWorkspace(),
  epoch: 0,
  setUnlockMode: (unlockMode) => set({ ws: touch(get().ws, { unlockMode }) }),
  setQuality: (quality) => set({ ws: touch(get().ws, { quality }) }),
  complete: (record) => set({ ws: touch(get().ws, { completions: mergeCompletion(get().ws.completions, record) }) }),
  saveDraft: (key, value, fromAuto) => {
    // Keep the original per-level payload readable by earlier players. Save its
    // provenance in the same atomic workspace update, including on pagehide.
    const ws = get().ws;
    const drafts = { ...ws.drafts, [key]: value };
    if (fromAuto) drafts[autoDraftKey(key)] = true;
    else delete drafts[autoDraftKey(key)];
    set({ ws: touch(ws, { drafts }) });
  },
  markIntroSeen: (lessonId) => set({ ws: touch(get().ws, { introsSeen: { ...get().ws.introsSeen, [lessonId]: true } }) }),
  setActive: (world, lessonId) => {
    if (get().ws.activeLessons[world] === lessonId) return;
    set({ ws: touch(get().ws, { activeLessons: { ...get().ws.activeLessons, [world]: lessonId } }) });
  },
  replace: (ws) => set({ ws, epoch: get().epoch + 1 }),
  resetProgress: () => set({ ws: resetWorkspaceProgress(get().ws), epoch: get().epoch + 1 }),
}));

/** Entries changed here since `last` go on top of what another tab has written; the rest is theirs. */
function onto<T>(theirs: Readonly<Record<string, T>>, last: Readonly<Record<string, T>>, mine: Readonly<Record<string, T>>): Record<string, T> {
  const out: Record<string, T> = { ...theirs };
  for (const [k, v] of Object.entries(mine)) if (v !== last[k]) out[k] = v;
  for (const k of Object.keys(last)) if (!(k in mine)) delete out[k];
  return out;
}

export function mergeWorkspaces(theirs: UnifiedWorkspace, last: UnifiedWorkspace, mine: UnifiedWorkspace): UnifiedWorkspace {
  const completions = onto(theirs.completions, last.completions, mine.completions);
  // both tabs passed the same lesson: the better record stays
  for (const [k, c] of Object.entries(theirs.completions)) if (completions[k] && completions[k] !== c) completions[k] = mergeCompletion({ [k]: c }, completions[k])[k];
  return {
    ...theirs,
    unlockMode: mine.unlockMode === last.unlockMode ? theirs.unlockMode : mine.unlockMode,
    quality: mine.quality === last.quality ? theirs.quality : mine.quality,
    updatedAt: mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt,
    introsSeen: onto(theirs.introsSeen, last.introsSeen, mine.introsSeen),
    activeLessons: onto(theirs.activeLessons as Record<string, string>, last.activeLessons as Record<string, string>, mine.activeLessons as Record<string, string>) as UnifiedWorkspace['activeLessons'],
    completions,
    drafts: onto(theirs.drafts, last.drafts, mine.drafts),
  };
}

let writeNow: () => void = () => undefined;
/** Writes the course save at once: an import or a reset has to be on the disk before other tabs hear of it. */
export const saveWorkspaceNow = (): void => writeNow();

/** Persists the workspace (debounced) whenever it changes, together with what other tabs write. */
export function startWorkspacePersistence(onFail: () => void = () => undefined): () => void {
  let timer: number | undefined;
  const read = () => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  };
  let last = useWorkspace.getState().ws, seen = read(), taking = false;
  /** `whole`: another tab imported or cleared, so nothing from before is put on top and open levels start again. */
  const take = (whole = false) => {
    const raw = read();
    if (!raw || (raw === seen && !whole)) return;
    const theirs = importWorkspaceJson(raw);
    seen = raw;
    if (!theirs.ok) return;
    const { ws, epoch } = useWorkspace.getState();
    taking = true;
    useWorkspace.setState(whole ? { ws: theirs.value, epoch: epoch + 1 } : { ws: mergeWorkspaces(theirs.value, last, ws) });
    taking = false;
    last = theirs.value;
    if (whole) window.clearTimeout(timer);
  };
  const flush = () => {
    window.clearTimeout(timer);
    // hears of an import or a reset in another tab even before the browser announces it
    useJourney.getState().adopt();
    take();
    const { ws } = useWorkspace.getState();
    if (!saveWorkspace(ws)) return onFail();
    last = ws;
    seen = read();
  };
  writeNow = flush;
  // A save that was just migrated from v1 is written back as v2 right away.
  try {
    if (!localStorage.getItem(STORAGE_KEY) && localStorage.getItem(LEGACY_STORAGE_KEY)) flush();
  } catch {
    // Storage unavailable (private mode): keep running in memory.
  }
  const unsub = useWorkspace.subscribe((s, prev) => {
    if (s.ws === prev.ws || taking) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, 250);
  });
  const unfollow = useJourney.subscribe((s, prev) => {
    if (s.foreign !== prev.foreign) take(true);
  });
  const other = (e: StorageEvent) => e.key === STORAGE_KEY && take();
  window.addEventListener('storage', other);
  window.addEventListener('beforeunload', flush);
  window.addEventListener('pagehide', flush);
  return () => {
    unsub();
    unfollow();
    writeNow = () => undefined;
    window.removeEventListener('storage', other);
    window.removeEventListener('beforeunload', flush);
    window.removeEventListener('pagehide', flush);
  };
}
