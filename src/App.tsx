import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Unlock } from 'lucide-react';
import {
  ALL_LESSONS,
  LESSON_BY_ID,
  getMissingPrerequisites,
  getStageItems,
  resolveUnlockedLessonId,
} from './platform/catalog.ts';
import { TopBar } from './platform/components/TopBar.tsx';
import { TrackHome } from './platform/components/TrackHome.tsx';
import { WorkbenchFallback } from './platform/components/WorkbenchFallback.tsx';
import {
  computeTrackProgress,
  isLessonUnlocked,
  mergeCompletion,
  type ActiveView,
  type CompletionRecord,
  type LessonMeta,
  type TrackWorkbenchProps,
  type UnifiedWorkspace,
  type WorkbenchKind,
} from './platform/contracts.ts';
import {
  exportWorkspaceJson,
  importWorkspaceJson,
  loadWorkspace,
  resetWorkspaceProgress,
  saveWorkspace,
} from './platform/storage.ts';

const LogicWorkbench = lazy(() =>
  import('./computing/logic/ui/LogicWorkbench.tsx').then((m) => ({
    default: m.LogicWorkbench,
  }))
);
const RiscWorkbench = lazy(() =>
  import('./computing/risc/ui/RiscWorkbench.tsx').then((m) => ({
    default: m.RiscWorkbench,
  }))
);
const CompilerWorkbench = lazy(() =>
  import('./computing/compiler/ui/CompilerWorkbench.tsx').then((m) => ({
    default: m.CompilerWorkbench,
  }))
);
const NeuralWorkbench = lazy(() =>
  import('./neural/ui/NeuralWorkbench.tsx').then((m) => ({
    default: m.NeuralWorkbench,
  }))
);

const ALL_STAGES: readonly WorkbenchKind[] = ['logic', 'risc', 'compiler', 'neural'];

interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
}

interface ToastMessage {
  readonly kind: 'success' | 'error' | 'warning';
  readonly text: string;
  readonly action?: ToastAction;
}

function getLessonMeta(lessonId: string): LessonMeta | undefined {
  return Object.prototype.hasOwnProperty.call(LESSON_BY_ID, lessonId)
    ? LESSON_BY_ID[lessonId]
    : undefined;
}

function formatPrerequisiteNames(
  lesson: LessonMeta,
  completions: Readonly<Record<string, CompletionRecord>>
): string {
  const missing = getMissingPrerequisites(lesson, completions);
  if (missing.length === 0) {
    return lesson.prerequisiteIds.join('、');
  }
  return missing.map((req) => `${req.id}（${req.title}）`).join('、');
}

function sanitizeActiveLessonsForMode(
  activeLessons: Readonly<Record<WorkbenchKind, string>>,
  completions: Readonly<Record<string, CompletionRecord>>,
  unlockMode: UnifiedWorkspace['unlockMode']
): Record<WorkbenchKind, string> {
  const next = { ...activeLessons } as Record<WorkbenchKind, string>;
  for (const stage of ALL_STAGES) {
    next[stage] = resolveUnlockedLessonId(stage, activeLessons[stage], completions, unlockMode);
  }
  return next;
}

export function App() {
  const [workspace, setWorkspace] = useState<UnifiedWorkspace>(() => {
    const loaded = loadWorkspace();
    if (loaded.unlockMode === 'guided') {
      return {
        ...loaded,
        activeLessons: sanitizeActiveLessonsForMode(
          loaded.activeLessons,
          loaded.completions,
          loaded.unlockMode
        ),
      };
    }
    return loaded;
  });
  const [workspaceEpoch, setWorkspaceEpoch] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = workspace.theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', workspace.theme === 'dark' ? '#0A0F16' : '#F3F6FA');
    }
    saveWorkspace(workspace);
  }, [workspace]);

  const updateWorkspace = useCallback(
    (updater: (prev: UnifiedWorkspace) => UnifiedWorkspace) => {
      setWorkspace((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const showLockedToast = useCallback(
    (target: LessonMeta, completions: Readonly<Record<string, CompletionRecord>>) => {
      const missingText = formatPrerequisiteNames(target, completions);
      setToast({
        kind: 'warning',
        text: `关卡 ${target.id} 尚未解锁：请先完成前置关卡 ${missingText}，或在顶栏切换至「演示全解锁」模式直接体验。`,
        action: {
          label: '切换演示全解锁',
          onClick: () => {
            updateWorkspace((prev) => ({
              ...prev,
              unlockMode: 'demo',
              activeView: target.stage,
              activeLessons: {
                ...prev.activeLessons,
                [target.stage]: target.id,
              },
            }));
            setToast({
              kind: 'success',
              text: `已切换至「演示全解锁」模式并打开 ${target.id}。`,
            });
          },
        },
      });
    },
    [updateWorkspace]
  );

  const handleSelectView = useCallback(
    (view: ActiveView) => {
      setToast(null);
      updateWorkspace((prev) => {
        if (view === 'home') {
          return { ...prev, activeView: 'home' };
        }
        const safeLessonId = resolveUnlockedLessonId(
          view,
          prev.activeLessons[view],
          prev.completions,
          prev.unlockMode
        );
        return {
          ...prev,
          activeView: view,
          activeLessons: {
            ...prev.activeLessons,
            [view]: safeLessonId,
          },
        };
      });
    },
    [updateWorkspace]
  );

  const handleToggleTheme = useCallback(() => {
    updateWorkspace((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  }, [updateWorkspace]);

  const handleToggleUnlockMode = useCallback(() => {
    if (workspace.unlockMode === 'guided') {
      updateWorkspace((prev) => ({
        ...prev,
        unlockMode: 'demo',
      }));
      setToast({
        kind: 'success',
        text: '已切换至「演示模式全解锁」：全部 34 关与自由沙盒已开放直达。',
      });
      return;
    }

    const sanitized = sanitizeActiveLessonsForMode(
      workspace.activeLessons,
      workspace.completions,
      'guided'
    );
    const activeStage = workspace.activeView === 'home' ? null : workspace.activeView;
    const redirectedFrom =
      activeStage && sanitized[activeStage] !== workspace.activeLessons[activeStage]
        ? { from: workspace.activeLessons[activeStage], to: sanitized[activeStage] }
        : null;

    updateWorkspace((prev) => ({
      ...prev,
      unlockMode: 'guided',
      activeLessons: sanitizeActiveLessonsForMode(
        prev.activeLessons,
        prev.completions,
        'guided'
      ),
    }));

    if (redirectedFrom) {
      setToast({
        kind: 'warning',
        text: `已切回「闯关模式」：关卡 ${redirectedFrom.from} 尚未满足前置条件，已自动返回已解锁关卡 ${redirectedFrom.to}。`,
      });
    } else {
      setToast({
        kind: 'success',
        text: '已切回「闯关模式」：将按课程前置依赖循序解锁关卡。',
      });
    }
  }, [updateWorkspace, workspace.activeLessons, workspace.activeView, workspace.completions, workspace.unlockMode]);

  const handleOpenStage = useCallback(
    (stage: WorkbenchKind, lessonId?: string) => {
      if (lessonId !== undefined) {
        const target = getLessonMeta(lessonId);
        if (target && target.stage === stage) {
          if (!isLessonUnlocked(target, workspace.completions, workspace.unlockMode)) {
            showLockedToast(target, workspace.completions);
            return;
          }
          setToast(null);
          updateWorkspace((prev) => {
            if (!isLessonUnlocked(target, prev.completions, prev.unlockMode)) {
              return prev;
            }
            return {
              ...prev,
              activeView: stage,
              activeLessons: {
                ...prev.activeLessons,
                [stage]: target.id,
              },
            };
          });
          return;
        }
      }

      setToast(null);
      updateWorkspace((prev) => {
        const safeTarget = resolveUnlockedLessonId(
          stage,
          prev.activeLessons[stage],
          prev.completions,
          prev.unlockMode
        );
        return {
          ...prev,
          activeView: stage,
          activeLessons: {
            ...prev.activeLessons,
            [stage]: safeTarget,
          },
        };
      });
    },
    [showLockedToast, updateWorkspace, workspace.completions, workspace.unlockMode]
  );

  const handleSelectLesson = useCallback(
    (stage: WorkbenchKind, lessonId: string) => {
      const target = getLessonMeta(lessonId);
      if (!target || target.stage !== stage) return;
      if (!isLessonUnlocked(target, workspace.completions, workspace.unlockMode)) {
        showLockedToast(target, workspace.completions);
        return;
      }
      setToast(null);
      updateWorkspace((prev) => {
        if (!isLessonUnlocked(target, prev.completions, prev.unlockMode)) {
          return prev;
        }
        return {
          ...prev,
          activeLessons: {
            ...prev.activeLessons,
            [stage]: target.id,
          },
        };
      });
    },
    [showLockedToast, updateWorkspace, workspace.completions, workspace.unlockMode]
  );

  const handleCompleteLesson = useCallback(
    (record: CompletionRecord) => {
      if (!getLessonMeta(record.lessonId)) return;
      updateWorkspace((prev) => ({
        ...prev,
        completions: mergeCompletion(prev.completions, record),
      }));
    },
    [updateWorkspace]
  );

  const handleSaveDraft = useCallback(
    (key: string, value: unknown) => {
      updateWorkspace((prev) => ({
        ...prev,
        drafts: {
          ...prev.drafts,
          [key]: value,
        },
      }));
    },
    [updateWorkspace]
  );

  const getDraft = useCallback(
    (key: string): unknown => workspace.drafts[key],
    [workspace.drafts]
  );

  const handleExportJson = useCallback(() => {
    const json = exportWorkspaceJson(workspace);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cs-workshop-save-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast({ kind: 'success', text: '已导出统一存档 JSON。' });
  }, [workspace]);

  const handleImportJsonText = useCallback((jsonText: string) => {
    const result = importWorkspaceJson(jsonText);
    if (!result.ok) {
      setToast({ kind: 'error', text: `导入被拒绝：${result.error}` });
      return;
    }
    const imported = result.value;
    const sanitizedWorkspace: UnifiedWorkspace =
      imported.unlockMode === 'guided'
        ? {
            ...imported,
            activeLessons: sanitizeActiveLessonsForMode(
              imported.activeLessons,
              imported.completions,
              imported.unlockMode
            ),
          }
        : imported;
    setWorkspace(sanitizedWorkspace);
    setWorkspaceEpoch((epoch) => epoch + 1);
    setToast({ kind: 'success', text: '存档校验通过并已载入。' });
  }, []);

  const handleResetProgress = useCallback(() => {
    updateWorkspace((prev) => resetWorkspaceProgress(prev));
    setWorkspaceEpoch((epoch) => epoch + 1);
    setToast({
      kind: 'success',
      text: '已重置全部学习进度与草稿（已保留当前主题偏好）。',
    });
  }, [updateWorkspace]);

  const overallProgress = computeTrackProgress(ALL_LESSONS, workspace.completions);

  const buildWorkbenchProps = (stage: WorkbenchKind): TrackWorkbenchProps => ({
    stage,
    lessons: getStageItems(stage),
    activeLessonId: resolveUnlockedLessonId(
      stage,
      workspace.activeLessons[stage],
      workspace.completions,
      workspace.unlockMode
    ),
    onSelectLesson: (lessonId) => handleSelectLesson(stage, lessonId),
    unlockMode: workspace.unlockMode,
    theme: workspace.theme,
    completions: workspace.completions,
    onCompleteLesson: handleCompleteLesson,
    getDraft,
    onSaveDraft: handleSaveDraft,
    onNavigateStage: handleOpenStage,
  });

  return (
    <div className="cw-shell" data-theme={workspace.theme}>
      <TopBar
        activeView={workspace.activeView}
        theme={workspace.theme}
        unlockMode={workspace.unlockMode}
        completedCount={overallProgress.completed}
        totalLessonCount={overallProgress.total}
        onSelectView={handleSelectView}
        onToggleTheme={handleToggleTheme}
        onToggleUnlockMode={handleToggleUnlockMode}
        onExportJson={handleExportJson}
        onImportJsonText={handleImportJsonText}
        onResetProgress={handleResetProgress}
      />

      {toast ? (
        <div
          className="cw-toast"
          data-kind={toast.kind}
          data-testid="app-toast"
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="cw-toast-message">
            {toast.kind === 'error' ? (
              <AlertCircle size={15} aria-hidden="true" />
            ) : toast.kind === 'warning' ? (
              <Lock size={15} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={15} aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </span>
          <div className="cw-toast-actions">
            {toast.action ? (
              <button
                type="button"
                className="cw-btn cw-btn-demo"
                data-testid="toast-action-btn"
                onClick={toast.action.onClick}
              >
                <Unlock size={13} aria-hidden="true" />
                <span>{toast.action.label}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="cw-btn"
              data-testid="toast-dismiss-btn"
              onClick={() => setToast(null)}
            >
              关闭
            </button>
          </div>
        </div>
      ) : null}

      <main className="cw-main">
        {workspace.activeView === 'home' ? (
          <TrackHome
            completions={workspace.completions}
            unlockMode={workspace.unlockMode}
            activeLessons={workspace.activeLessons}
            onOpenStage={handleOpenStage}
            onToggleUnlockMode={handleToggleUnlockMode}
          />
        ) : (
          <Suspense fallback={<WorkbenchFallback stage={workspace.activeView} />}>
            {workspace.activeView === 'logic' ? (
              <LogicWorkbench
                key={`logic-${workspaceEpoch}`}
                {...buildWorkbenchProps('logic')}
              />
            ) : null}
            {workspace.activeView === 'risc' ? (
              <RiscWorkbench
                key={`risc-${workspaceEpoch}`}
                {...buildWorkbenchProps('risc')}
              />
            ) : null}
            {workspace.activeView === 'compiler' ? (
              <CompilerWorkbench
                key={`compiler-${workspaceEpoch}`}
                {...buildWorkbenchProps('compiler')}
              />
            ) : null}
            {workspace.activeView === 'neural' ? (
              <NeuralWorkbench
                key={`neural-${workspaceEpoch}`}
                {...buildWorkbenchProps('neural')}
              />
            ) : null}
          </Suspense>
        )}
      </main>
    </div>
  );
}

export default App;
