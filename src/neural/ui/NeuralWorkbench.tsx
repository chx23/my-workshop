/**
 * Neural Track Workbench (N01..N08 + S-NEURAL).
 * Zero-scroll side-by-side desktop cockpit (`1440x900` & `1280x800`) using
 * DESIGN.md v2 unified shell (WorkbenchLayout, LessonRail, LessonActionHeader)
 * with live speed/pause Auto-Solve playback. Never bypasses real grading.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAutoSolveRunner } from '../../platform/autoSolve.ts';
import type { NextLessonTarget } from '../../platform/catalog.ts';
import { CourseContrastCard } from '../../platform/components/CourseContrastCard.tsx';
import {
  LessonActionHeader,
  type SubmissionBannerState,
} from '../../platform/components/LessonActionHeader.tsx';
import { LessonRail } from '../../platform/components/LessonRail.tsx';
import { WorkbenchLayout } from '../../platform/components/WorkbenchLayout.tsx';
import {
  isLessonUnlocked,
  type CompletionOrigin,
  type TrackWorkbenchProps,
} from '../../platform/contracts.ts';
import { buildNeuralAutoSolveSteps } from '../../worlds/ai/levels/neuralAutoSolvePlan.ts';
import {
  NEURAL_LEVEL_GUIDES,
  createN01InitialState,
  createN02InitialState,
  createN03InitialState,
  createN04InitialState,
  createN05InitialState,
  createN06InitialState,
  createN07InitialState,
  createN08InitialState,
  createNeuralInitialState,
  gradeNeuralLevel,
  isGradedNeuralLevelId,
  type GradeResult,
  type GradedNeuralLevelId,
  type NeuralLevelId,
  type NeuralStateMap,
} from '../../worlds/ai/levels/neuralLevels.ts';
import { N01Lab, N02Lab, N03Lab, N04Lab } from './LabsBasic.tsx';
import { N05Lab, N06Lab, N07Lab, N08Lab, NeuralSandboxLab } from './LabsTransformer.tsx';
import './neural.css';

export type NeuralDraftProvenance = CompletionOrigin;

type InspectorTabId = 'guide' | 'contrast';

interface PersistedNeuralDraft<T> {
  readonly state: T;
  readonly solvedBy: NeuralDraftProvenance;
  /** Backwards compatibility flag for legacy pre-Wave-B drafts. */
  readonly loadedFromDemo?: boolean;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isProvenance(v: unknown): v is NeuralDraftProvenance {
  return v === 'user' || v === 'auto' || v === 'demo';
}

function loadDraftOrDefault<T>(
  raw: unknown,
  validator: (v: Record<string, unknown>) => boolean,
  fallback: () => T
): PersistedNeuralDraft<T> {
  if (isRecord(raw)) {
    if (isRecord(raw.state) && validator(raw.state)) {
      const solvedBy: NeuralDraftProvenance = isProvenance(raw.solvedBy)
        ? raw.solvedBy
        : raw.loadedFromDemo === true
          ? 'demo'
          : 'user';
      return {
        state: raw.state as unknown as T,
        solvedBy,
        loadedFromDemo: solvedBy === 'demo',
      };
    }
    if (validator(raw)) {
      return {
        state: raw as unknown as T,
        solvedBy: 'user',
        loadedFromDemo: false,
      };
    }
  }
  return { state: fallback(), solvedBy: 'user', loadedFromDemo: false };
}

function buildProofHash(lessonId: string, summary: string, score: number): string {
  const payload = `${lessonId}:${score}:${summary}`;
  let h = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `neural:${lessonId}:${(h >>> 0).toString(16).padStart(8, '0')}`;
}

function formatGradeMetrics(grade: GradeResult): string[] {
  const passedChecks = grade.checks.filter((c) => c.passed).length;
  const out: string[] = [`得分 ${grade.score}%`, `核验 ${passedChecks}/${grade.checks.length}`];
  if (grade.metrics) {
    if (typeof grade.metrics.loss === 'number') {
      out.push(`MSE=${grade.metrics.loss.toFixed(4)}`);
    }
    if (typeof grade.metrics.step === 'number') {
      out.push(`Step ${grade.metrics.step}`);
    }
    if (typeof grade.metrics.maxAbsDiff === 'number' && grade.metrics.maxAbsDiff >= 0) {
      out.push(`Max|Δ|=${grade.metrics.maxAbsDiff.toExponential(1)}`);
    }
    if (typeof grade.metrics.upperTriangleSum === 'number') {
      out.push(`上三角=${grade.metrics.upperTriangleSum.toFixed(4)}`);
    }
    if (typeof grade.metrics.generatedCount === 'number') {
      out.push(`续写 +${grade.metrics.generatedCount} 词`);
    }
  }
  return out;
}

function withUpdatedLevelState<K extends GradedNeuralLevelId>(
  prev: NeuralStateMap,
  id: K,
  next: NeuralStateMap[K]
): NeuralStateMap {
  return {
    ...prev,
    [id]: next,
  };
}

export function NeuralWorkbench({
  lessons,
  activeLessonId,
  onSelectLesson,
  unlockMode,
  completions,
  onCompleteLesson,
  getDraft,
  onSaveDraft,
  onNavigateStage,
}: TrackWorkbenchProps) {
  const activeLesson = lessons.find((item) => item.id === activeLessonId) ?? lessons[0];
  const levelId = (activeLesson?.id ?? 'N01') as NeuralLevelId;
  const guide = NEURAL_LEVEL_GUIDES[levelId] ?? NEURAL_LEVEL_GUIDES.N01;
  const isGraded = isGradedNeuralLevelId(levelId);

  const initialBundle = useMemo(() => {
    const d1 = loadDraftOrDefault(
      getDraft('neural:N01'),
      (d) => isRecord(d.params) && typeof d.activeGate === 'string',
      createN01InitialState
    );
    const d2 = loadDraftOrDefault(
      getDraft('neural:N02'),
      (d) => typeof d.probeX === 'number' && isRecord(d.visibleActivations),
      createN02InitialState
    );
    const d3 = loadDraftOrDefault(
      getDraft('neural:N03'),
      (d) => Array.isArray(d.edges) && isRecord(d.params),
      createN03InitialState
    );
    const d4 = loadDraftOrDefault(
      getDraft('neural:N04'),
      (d) =>
        typeof d.learningRate === 'number' &&
        isRecord(d.params) &&
        Array.isArray(d.lossHistory),
      createN04InitialState
    );
    const d5 = loadDraftOrDefault(
      getDraft('neural:N05'),
      (d) => typeof d.inputText === 'string' && typeof d.enablePositionalEncoding === 'boolean',
      createN05InitialState
    );
    const d6 = loadDraftOrDefault(
      getDraft('neural:N06'),
      (d) => typeof d.scenarioId === 'string' && typeof d.causalMask === 'boolean',
      createN06InitialState
    );
    const d7 = loadDraftOrDefault(
      getDraft('neural:N07'),
      (d) => Array.isArray(d.edges) && typeof d.ablationChecked === 'boolean',
      createN07InitialState
    );
    const d8 = loadDraftOrDefault(
      getDraft('neural:N08'),
      (d) => typeof d.promptText === 'string' && Array.isArray(d.generatedIds),
      createN08InitialState
    );
    return {
      states: {
        N01: d1.state,
        N02: d2.state,
        N03: d3.state,
        N04: d4.state,
        N05: d5.state,
        N06: d6.state,
        N07: d7.state,
        N08: d8.state,
      } satisfies NeuralStateMap,
      provenance: {
        N01: d1.solvedBy,
        N02: d2.solvedBy,
        N03: d3.solvedBy,
        N04: d4.solvedBy,
        N05: d5.solvedBy,
        N06: d6.solvedBy,
        N07: d7.solvedBy,
        N08: d8.solvedBy,
      } satisfies Record<GradedNeuralLevelId, NeuralDraftProvenance>,
    };
    // Initial hydration from persisted drafts on mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [states, setStates] = useState<NeuralStateMap>(() => initialBundle.states);
  const [solvedByMap, setSolvedByMap] = useState<
    Record<GradedNeuralLevelId, NeuralDraftProvenance>
  >(() => initialBundle.provenance);
  const [hintsUsedMap, setHintsUsedMap] = useState<Record<string, number>>({});
  const [hintOpen, setHintOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('guide');
  const [submission, setSubmission] = useState<SubmissionBannerState | null>(null);
  const [sandboxResetKey, setSandboxResetKey] = useState(0);

  const statesRef = useRef<NeuralStateMap>(states);
  statesRef.current = states;
  const solvedByRef = useRef<Record<GradedNeuralLevelId, NeuralDraftProvenance>>(solvedByMap);
  solvedByRef.current = solvedByMap;

  const autoSolve = useAutoSolveRunner([levelId]);

  useEffect(() => {
    setHintOpen(false);
    setInspectorTab('guide');
    setSubmission(null);
  }, [levelId]);

  const persistLevelDraft = useCallback(
    <K extends GradedNeuralLevelId>(
      id: K,
      state: NeuralStateMap[K],
      provenance: NeuralDraftProvenance
    ) => {
      onSaveDraft(`neural:${id}`, {
        state,
        solvedBy: provenance,
        loadedFromDemo: provenance === 'demo',
      } satisfies PersistedNeuralDraft<NeuralStateMap[K]>);
    },
    [onSaveDraft]
  );

  const handleManualLevelChange = useCallback(
    <K extends GradedNeuralLevelId>(id: K, next: NeuralStateMap[K]) => {
      // Any manual interaction immediately cancels active Auto-Solve cleanly
      autoSolve.markManualEdit();
      setSubmission(null);
      const provenance = solvedByRef.current[id];
      statesRef.current = withUpdatedLevelState(statesRef.current, id, next);
      setStates((prev) => withUpdatedLevelState(prev, id, next));
      persistLevelDraft(id, next, provenance);
    },
    [autoSolve, persistLevelDraft]
  );

  const liveGrade: GradeResult | null = useMemo(() => {
    if (!isGradedNeuralLevelId(levelId)) {
      return null;
    }
    return gradeNeuralLevel(levelId, states[levelId]);
  }, [levelId, states]);

  const handleStartAutoSolve = useCallback(() => {
    if (!isGradedNeuralLevelId(levelId)) return;
    setSubmission(null);

    const targetId = levelId;
    solvedByRef.current = { ...solvedByRef.current, [targetId]: 'auto' };
    setSolvedByMap((prev) => ({ ...prev, [targetId]: 'auto' }));

    const buildSteps = <K extends GradedNeuralLevelId>(id: K) =>
      buildNeuralAutoSolveSteps(id, {
        applyState: (next) => {
          statesRef.current = withUpdatedLevelState(statesRef.current, id, next);
          setStates((prev) => withUpdatedLevelState(prev, id, next));
        },
        onPersistState: (next) => {
          statesRef.current = withUpdatedLevelState(statesRef.current, id, next);
          persistLevelDraft(id, next, 'auto');
        },
      });

    // Starts smooth real-engine animation; NEVER calls onCompleteLesson!
    autoSolve.start(buildSteps(targetId));
  }, [autoSolve, levelId, persistLevelDraft]);

  const handleStopAutoSolve = useCallback(() => {
    autoSolve.cancel();
    if (isGradedNeuralLevelId(levelId)) {
      persistLevelDraft(levelId, statesRef.current[levelId], solvedByRef.current[levelId]);
    }
  }, [autoSolve, levelId, persistLevelDraft]);

  const handleResetLevel = useCallback(() => {
    autoSolve.reset();
    setSubmission(null);

    if (!isGradedNeuralLevelId(levelId)) {
      setSandboxResetKey((k) => k + 1);
      return;
    }

    const resetFor = <K extends GradedNeuralLevelId>(id: K) => {
      const fresh = createNeuralInitialState(id);
      statesRef.current = withUpdatedLevelState(statesRef.current, id, fresh);
      solvedByRef.current = { ...solvedByRef.current, [id]: 'user' };
      setStates((prev) => withUpdatedLevelState(prev, id, fresh));
      setSolvedByMap((prev) => ({ ...prev, [id]: 'user' }));
      persistLevelDraft(id, fresh, 'user');
    };

    resetFor(levelId);
  }, [autoSolve, levelId, persistLevelDraft]);

  const handleSubmitGrade = useCallback(() => {
    if (!isGradedNeuralLevelId(levelId)) return;
    if (autoSolve.status === 'running') return;

    // Execute REAL gradeNeuralLevel() on current state
    const grade = gradeNeuralLevel(levelId, statesRef.current[levelId]);
    const metrics = formatGradeMetrics(grade);

    if (!grade.passed) {
      setSubmission({
        kind: 'fail',
        title: '判题未通过',
        detail: grade.summary,
        metrics,
      });
      return;
    }

    const provenance = solvedByRef.current[levelId];
    const origin: CompletionOrigin =
      provenance === 'auto' ? 'auto' : provenance === 'demo' ? 'demo' : 'user';
    const existingRecord = completions[levelId];
    const preservedUserProof = existingRecord?.origin === 'user' && origin !== 'user';

    onCompleteLesson({
      lessonId: levelId,
      completedAt: new Date().toISOString(),
      origin,
      hintsUsed: hintsUsedMap[levelId] ?? 0,
      proofHash: buildProofHash(levelId, grade.summary, grade.score),
      summary: grade.summary,
    });

    if (autoSolve.status === 'ready_to_submit') {
      autoSolve.reset();
    }

    const title =
      origin === 'user'
        ? '独立通关验证通过！'
        : origin === 'auto'
          ? '自动通关真实引擎验算通过！'
          : '演示参考方案验算通过！';
    const detail = preservedUserProof
      ? `${grade.summary}（已保留你的「独立通关」证明记录）`
      : grade.summary;

    setSubmission({
      kind: 'pass',
      title,
      detail,
      metrics,
    });
  }, [autoSolve, completions, hintsUsedMap, levelId, onCompleteLesson]);

  const handleSelectLesson = useCallback(
    (targetId: string) => {
      const targetMeta = lessons.find((item) => item.id === targetId);
      if (
        targetId !== levelId &&
        targetMeta &&
        isLessonUnlocked(targetMeta, completions, unlockMode)
      ) {
        autoSolve.reset();
      }
      onSelectLesson(targetId);
    },
    [autoSolve, completions, lessons, levelId, onSelectLesson, unlockMode]
  );

  const handleNextLesson = useCallback(
    (target: NextLessonTarget) => {
      autoSolve.reset();
      onNavigateStage(target.stage, target.lesson.id);
    },
    [autoSolve, onNavigateStage]
  );

  const handleToggleHint = () => {
    setHintOpen((prev) => {
      const next = !prev;
      if (next && isGradedNeuralLevelId(levelId)) {
        setHintsUsedMap((m) => ({ ...m, [levelId]: (m[levelId] ?? 0) + 1 }));
      }
      return next;
    });
  };

  const activeProvenance: NeuralDraftProvenance = isGraded ? solvedByMap[levelId] : 'user';
  const showDraftProvenanceHint =
    isGraded &&
    activeProvenance !== 'user' &&
    autoSolve.status === 'idle' &&
    submission?.kind !== 'pass';

  const statusBadge = liveGrade ? (
    <span
      className={`cw-badge cw-badge-compact cw-mono ${
        liveGrade.passed ? 'cw-badge-success' : 'cw-badge-neural-secondary'
      }`}
      data-testid="neural-live-score"
    >
      实时验算 {liveGrade.score}%
    </span>
  ) : (
    <span className="cw-badge cw-badge-compact cw-badge-neural-secondary">自由实验模式</span>
  );

  const headerAutoSolve = isGraded
    ? {
        status: autoSolve.status,
        stepIndex: autoSolve.stepIndex,
        totalSteps: autoSolve.totalSteps,
        stepLabel: autoSolve.stepLabel,
        progressPercent: autoSolve.progressPercent,
        speed: autoSolve.speed,
        setSpeed: autoSolve.setSpeed,
        isPaused: autoSolve.isPaused,
        togglePause: autoSolve.togglePause,
        pause: autoSolve.pause,
        resume: autoSolve.resume,
      }
    : undefined;

  return (
    <WorkbenchLayout
      dataWorkbench="neural"
      track="neural"
      left={
        <LessonRail
          stage="neural"
          lessons={lessons}
          activeLessonId={levelId}
          completions={completions}
          unlockMode={unlockMode}
          onSelectLesson={handleSelectLesson}
          stageTitle="从神经元到 Mini-GPT"
          stageSubtitle="N01–N08 + 自由实验室"
          extraContent={
            <button
              type="button"
              className="cw-btn cw-btn-xs nw-cross-track-btn"
              onClick={() => {
                autoSolve.reset();
                onNavigateStage('logic', 'L01');
              }}
            >
              对照主线一：逻辑门电路 L01 →
            </button>
          }
        />
      }
      center={
        <>
          <LessonActionHeader
            lesson={activeLesson}
            completions={completions}
            unlockMode={unlockMode}
            autoSolve={headerAutoSolve}
            onAutoSolve={isGraded ? handleStartAutoSolve : undefined}
            onStopAutoSolve={isGraded ? handleStopAutoSolve : undefined}
            onReset={handleResetLevel}
            onSubmit={isGraded ? handleSubmitGrade : undefined}
            onNextLesson={handleNextLesson}
            statusBadge={statusBadge}
            submission={submission}
          />

          <div
            className="cw-cockpit-body nw-cockpit-body cw-dot-grid"
            aria-label={`智能计算实验台 ${levelId}`}
          >
            {showDraftProvenanceHint ? (
              <div
                className="nw-banner nw-provenance-strip"
                data-kind={activeProvenance === 'auto' ? 'auto' : 'warning'}
                data-testid="neural-provenance-banner"
              >
                {activeProvenance === 'auto'
                  ? '草稿源自「自动通关」演示，提交判题记为「自动通关」（保留个人独立通关证明）；独立手解请点「重置」。'
                  : '草稿源自历史演示方案，提交判题记为「演示参考」（保留个人独立通关证明）；独立手解请点「重置」。'}
              </div>
            ) : null}

            <div className="nw-lab-stage" data-lab={levelId}>
              {levelId === 'N01' ? (
                <N01Lab
                  state={states.N01}
                  onChange={(s) => handleManualLevelChange('N01', s)}
                />
              ) : null}
              {levelId === 'N02' ? (
                <N02Lab
                  state={states.N02}
                  onChange={(s) => handleManualLevelChange('N02', s)}
                />
              ) : null}
              {levelId === 'N03' ? (
                <N03Lab
                  state={states.N03}
                  onChange={(s) => handleManualLevelChange('N03', s)}
                />
              ) : null}
              {levelId === 'N04' ? (
                <N04Lab
                  state={states.N04}
                  autoSolveRunning={autoSolve.status === 'running'}
                  onChange={(s) => handleManualLevelChange('N04', s)}
                />
              ) : null}
              {levelId === 'N05' ? (
                <N05Lab
                  state={states.N05}
                  onChange={(s) => handleManualLevelChange('N05', s)}
                />
              ) : null}
              {levelId === 'N06' ? (
                <N06Lab
                  state={states.N06}
                  onChange={(s) => handleManualLevelChange('N06', s)}
                />
              ) : null}
              {levelId === 'N07' ? (
                <N07Lab
                  state={states.N07}
                  onChange={(s) => handleManualLevelChange('N07', s)}
                />
              ) : null}
              {levelId === 'N08' ? (
                <N08Lab
                  state={states.N08}
                  onChange={(s) => handleManualLevelChange('N08', s)}
                />
              ) : null}
              {levelId === 'S-NEURAL' ? <NeuralSandboxLab key={sandboxResetKey} /> : null}
            </div>
          </div>
        </>
      }
      right={
        <div className="nw-inspector-shell">
          {liveGrade ? (
            <section
              className="nw-subcard nw-checklist-card"
              aria-label="实时数学判题检查清单"
            >
              <div className="nw-section-title">
                <span>实时判题进度</span>
                <span
                  className={`cw-badge cw-badge-compact cw-mono ${
                    liveGrade.passed ? 'cw-badge-success' : 'cw-badge-warning'
                  }`}
                >
                  {liveGrade.checks.filter((c) => c.passed).length}/{liveGrade.checks.length} ·{' '}
                  {liveGrade.score}%
                </span>
              </div>
              <div className="nw-checklist cw-pane-scroll">
                {liveGrade.checks.map((c) => (
                  <div key={c.id} className="nw-check-item" data-passed={c.passed}>
                    <span className="nw-check-icon">{c.passed ? '✓' : '○'}</span>
                    <div className="nw-check-body">
                      <div className="nw-check-label">{c.label}</div>
                      <div className="nw-check-detail">{c.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section
            className="nw-subcard nw-inspector-tabs-card"
            aria-label="实验指引与课程对照"
          >
            <div className="nw-inspector-tabbar" role="tablist" aria-label="右侧辅助信息切换">
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'guide'}
                className="nw-inspector-tab"
                data-active={inspectorTab === 'guide'}
                data-testid="neural-inspector-tab-guide"
                onClick={() => setInspectorTab('guide')}
              >
                实验指引与提示
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'contrast'}
                className="nw-inspector-tab"
                data-active={inspectorTab === 'contrast'}
                data-testid="neural-inspector-tab-contrast"
                onClick={() => setInspectorTab('contrast')}
              >
                课程对照
              </button>
            </div>

            <div className="nw-inspector-tab-body cw-pane-scroll">
              {inspectorTab === 'guide' ? (
                <div className="nw-guide-pane" aria-label="实验指引与提示">
                  <div className="nw-section-title">
                    <span>实验目标与步骤</span>
                    <button
                      type="button"
                      className="cw-btn cw-btn-xs"
                      onClick={handleToggleHint}
                    >
                      {hintOpen ? '隐藏提示' : '查看提示'}
                    </button>
                  </div>
                  <p className="nw-goal-copy">{guide.goal}</p>
                  <ol className="nw-guide-list">
                    {guide.steps.map((stepText, idx) => (
                      <li key={idx}>{stepText}</li>
                    ))}
                  </ol>
                  {hintOpen ? (
                    <div className="nw-banner" data-kind="warning">
                      <strong>教学提示：</strong> {guide.hint}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="nw-contrast-pane">
                  <CourseContrastCard
                    title={guide.contrast.title}
                    courseRef={guide.contrast.courseRef}
                    accent="neural"
                    leftTitle={guide.contrast.leftTitle}
                    leftBody={<p>{guide.contrast.leftBody}</p>}
                    rightTitle={guide.contrast.rightTitle}
                    rightBody={<p>{guide.contrast.rightBody}</p>}
                    takeaway={guide.contrast.takeaway}
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      }
    />
  );
}
