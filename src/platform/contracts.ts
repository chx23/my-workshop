export type TrackId = 'computing' | 'neural';

export type ComputingStage = 'logic' | 'risc' | 'compiler';

export type WorkbenchKind = ComputingStage | 'neural';

export type ActiveView = 'home' | WorkbenchKind;

export type ThemeMode = 'light' | 'dark';

export type UnlockMode = 'guided' | 'demo';

export type LessonKind = 'lesson' | 'sandbox';

export type CompletionOrigin = 'user' | 'auto' | 'demo';

export interface LessonMeta {
  readonly id: string;
  readonly track: TrackId;
  readonly stage: WorkbenchKind;
  readonly order: number;
  readonly kind: LessonKind;
  readonly title: string;
  readonly subtitle: string;
  readonly courseRef: string;
  readonly prerequisiteIds: readonly string[];
}

export interface CompletionRecord {
  readonly lessonId: string;
  readonly completedAt: string;
  readonly origin: CompletionOrigin;
  readonly hintsUsed: number;
  readonly proofHash?: string;
  readonly summary?: string;
}

export interface UnifiedWorkspace {
  readonly version: 1;
  readonly updatedAt: string;
  readonly theme: ThemeMode;
  readonly unlockMode: UnlockMode;
  readonly activeView: ActiveView;
  readonly activeLessons: Record<WorkbenchKind, string>;
  readonly completions: Record<string, CompletionRecord>;
  readonly drafts: Record<string, unknown>;
  readonly customLibraries: Record<string, unknown>;
}

export interface TrackWorkbenchProps {
  readonly stage: WorkbenchKind;
  readonly lessons: readonly LessonMeta[];
  readonly activeLessonId: string;
  readonly onSelectLesson: (lessonId: string) => void;
  readonly unlockMode: UnlockMode;
  readonly theme: ThemeMode;
  readonly completions: Readonly<Record<string, CompletionRecord>>;
  readonly onCompleteLesson: (record: CompletionRecord) => void;
  readonly getDraft: (key: string) => unknown;
  readonly onSaveDraft: (key: string, value: unknown) => void;
  readonly onNavigateStage: (target: WorkbenchKind, lessonId?: string) => void;
}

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
 * Merges a completion record into the workspace map.
 * Neither an auto-solve nor a demo reference completion ever overwrites an existing
 * user-earned completion proof; earning a user completion always upgrades auto/demo.
 */
export function mergeCompletion(
  existing: Readonly<Record<string, CompletionRecord>>,
  next: CompletionRecord
): Record<string, CompletionRecord> {
  const prev = existing[next.lessonId];
  if (prev && prev.origin === 'user' && next.origin !== 'user') {
    return { ...existing };
  }
  return {
    ...existing,
    [next.lessonId]: next,
  };
}

export function computeTrackProgress(
  items: readonly LessonMeta[],
  completions: Readonly<Record<string, CompletionRecord>>
): ProgressSummary {
  const lessons = items.filter((item) => item.kind === 'lesson');
  const total = lessons.length;
  let userCompleted = 0;
  let autoCompleted = 0;
  let demoCompleted = 0;

  for (const lesson of lessons) {
    const rec = completions[lesson.id];
    if (!rec) continue;
    if (rec.origin === 'user') {
      userCompleted += 1;
    } else if (rec.origin === 'auto') {
      autoCompleted += 1;
    } else {
      demoCompleted += 1;
    }
  }

  const completed = userCompleted + autoCompleted + demoCompleted;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, userCompleted, autoCompleted, demoCompleted, percent };
}
