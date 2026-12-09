import { useCallback, useEffect, useState } from 'react';
import { CompilerWorkbench } from './computing/compiler/ui/CompilerWorkbench.tsx';
import { LogicWorkbench } from './computing/logic/ui/LogicWorkbench.tsx';
import { RiscWorkbench } from './computing/risc/ui/RiscWorkbench.tsx';
import { NeuralWorkbench } from './neural/ui/NeuralWorkbench.tsx';
import { ALL_LESSONS, getStageItems, LESSON_BY_ID } from './platform/catalog.ts';
import { TopBar } from './platform/components/TopBar.tsx';
import { TrackHome } from './platform/components/TrackHome.tsx';
import {
  computeTrackProgress,
  mergeCompletion,
  type ActiveView,
  type CompletionRecord,
  type TrackWorkbenchProps,
  type UnifiedWorkspace,
  type WorkbenchKind,
} from './platform/contracts.ts';
import {
  exportWorkspaceJson,
  importWorkspaceJson,
  loadWorkspace,
  saveWorkspace,
} from './platform/storage.ts';

interface ToastMessage {
  readonly kind: 'success' | 'error';
  readonly text: string;
}

export function App() {
  const [workspace, setWorkspace] = useState<UnifiedWorkspace>(() => loadWorkspace());
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = workspace.theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', workspace.theme === 'dark' ? '#0F1419' : '#F7F8FA');
    }
    saveWorkspace(workspace);
  }, [workspace]);

  const updateWorkspace = useCallback(
    (updater: (prev: UnifiedWorkspace) => UnifiedWorkspace) => {
      setWorkspace((prev) => {
        const next = updater(prev);
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const handleSelectView = useCallback(
    (view: ActiveView) => {
      updateWorkspace((prev) => ({ ...prev, activeView: view }));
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
    updateWorkspace((prev) => ({
      ...prev,
      unlockMode: prev.unlockMode === 'guided' ? 'demo' : 'guided',
    }));
  }, [updateWorkspace]);

  const handleOpenStage = useCallback(
    (stage: WorkbenchKind, lessonId?: string) => {
      updateWorkspace((prev) => {
        const validTarget =
          lessonId && LESSON_BY_ID[lessonId]?.stage === stage
            ? lessonId
            : prev.activeLessons[stage];
        return {
          ...prev,
          activeView: stage,
          activeLessons: {
            ...prev.activeLessons,
            [stage]: validTarget,
          },
        };
      });
    },
    [updateWorkspace]
  );

  const handleSelectLesson = useCallback(
    (stage: WorkbenchKind, lessonId: string) => {
      if (LESSON_BY_ID[lessonId]?.stage !== stage) return;
      updateWorkspace((prev) => ({
        ...prev,
        activeLessons: {
          ...prev.activeLessons,
          [stage]: lessonId,
        },
      }));
    },
    [updateWorkspace]
  );

  const handleCompleteLesson = useCallback(
    (record: CompletionRecord) => {
      if (!LESSON_BY_ID[record.lessonId]) return;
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
    URL.revokeObjectURL(url);
    setToast({ kind: 'success', text: '已导出统一存档 JSON。' });
  }, [workspace]);

  const handleImportJsonText = useCallback((jsonText: string) => {
    const result = importWorkspaceJson(jsonText);
    if (!result.ok) {
      setToast({ kind: 'error', text: `导入被拒绝：${result.error}` });
      return;
    }
    setWorkspace(result.value);
    setToast({ kind: 'success', text: '存档校验通过并已载入。' });
  }, []);

  const overallProgress = computeTrackProgress(ALL_LESSONS, workspace.completions);

  const buildWorkbenchProps = (stage: WorkbenchKind): TrackWorkbenchProps => ({
    stage,
    lessons: getStageItems(stage),
    activeLessonId: workspace.activeLessons[stage],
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
      />

      {toast ? (
        <div className="cw-toast" data-kind={toast.kind} role="status">
          <span>{toast.text}</span>
          <button type="button" className="cw-btn" onClick={() => setToast(null)}>
            关闭
          </button>
        </div>
      ) : null}

      <main className="cw-main">
        {workspace.activeView === 'home' ? (
          <TrackHome
            completions={workspace.completions}
            unlockMode={workspace.unlockMode}
            activeLessons={workspace.activeLessons}
            onOpenStage={handleOpenStage}
          />
        ) : null}
        {workspace.activeView === 'logic' ? (
          <LogicWorkbench {...buildWorkbenchProps('logic')} />
        ) : null}
        {workspace.activeView === 'risc' ? (
          <RiscWorkbench {...buildWorkbenchProps('risc')} />
        ) : null}
        {workspace.activeView === 'compiler' ? (
          <CompilerWorkbench {...buildWorkbenchProps('compiler')} />
        ) : null}
        {workspace.activeView === 'neural' ? (
          <NeuralWorkbench {...buildWorkbenchProps('neural')} />
        ) : null}
      </main>
    </div>
  );
}

export default App;
