import { create } from 'zustand';
import { mergeCompletion, type CompletionRecord, type QualityMode, type UnifiedWorkspace, type UnlockMode, type WorldId } from './contracts.ts';
import { createDefaultWorkspace, loadWorkspace, resetWorkspaceProgress, saveWorkspace, LEGACY_STORAGE_KEY, STORAGE_KEY } from './storage.ts';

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

/** Persists the workspace (debounced) whenever it changes. */
export function startWorkspacePersistence(): () => void {
  let timer: number | undefined;
  // A save that was just migrated from v1 is written back as v2 right away.
  try {
    if (!localStorage.getItem(STORAGE_KEY) && localStorage.getItem(LEGACY_STORAGE_KEY)) saveWorkspace(useWorkspace.getState().ws);
  } catch {
    // Storage unavailable (private mode): keep running in memory.
  }
  const unsub = useWorkspace.subscribe((s, prev) => {
    if (s.ws === prev.ws) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => saveWorkspace(useWorkspace.getState().ws), 250);
  });
  const flush = () => saveWorkspace(useWorkspace.getState().ws);
  window.addEventListener('beforeunload', flush);
  window.addEventListener('pagehide', flush);
  return () => {
    unsub();
    window.removeEventListener('beforeunload', flush);
    window.removeEventListener('pagehide', flush);
  };
}
