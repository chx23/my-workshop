/**
 * Neural Track Workbench (N01..N08 + S-NEURAL).
 * Implements TrackWorkbenchProps with 100% real-engine grading,
 * light/dark DESIGN.md tokens, draft persistence, and Demo/Guided mode separation.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CourseContrastCard } from '../../platform/components/CourseContrastCard.tsx';
import {
  computeTrackProgress,
  isLessonUnlocked,
  type TrackWorkbenchProps,
} from '../../platform/contracts.ts';
import {
  NEURAL_LEVEL_GUIDES,
  createN01InitialState,
  createN01ReferenceSolution,
  createN02InitialState,
  createN02ReferenceSolution,
  createN03InitialState,
  createN03ReferenceSolution,
  createN04InitialState,
  createN04ReferenceSolution,
  createN05InitialState,
  createN05ReferenceSolution,
  createN06InitialState,
  createN06ReferenceSolution,
  createN07InitialState,
  createN07ReferenceSolution,
  createN08InitialState,
  createN08ReferenceSolution,
  gradeN01,
  gradeN02,
  gradeN03,
  gradeN04,
  gradeN05,
  gradeN06,
  gradeN07,
  gradeN08,
  type GradeResult,
  type N01State,
  type N02State,
  type N03State,
  type N04State,
  type N05State,
  type N06State,
  type N07State,
  type N08State,
  type NeuralLevelId,
} from '../levels.ts';
import { N01Lab, N02Lab, N03Lab, N04Lab } from './LabsBasic.tsx';
import { N05Lab, N06Lab, N07Lab, N08Lab, NeuralSandboxLab } from './LabsTransformer.tsx';
import './neural.css';

interface AllNeuralStates {
  readonly N01: N01State;
  readonly N02: N02State;
  readonly N03: N03State;
  readonly N04: N04State;
  readonly N05: N05State;
  readonly N06: N06State;
  readonly N07: N07State;
  readonly N08: N08State;
}

type GradedLessonId = keyof AllNeuralStates;

interface PersistedNeuralDraft<T> {
  readonly state: T;
  readonly loadedFromDemo: boolean;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function loadDraftOrDefault<T>(
  raw: unknown,
  validator: (v: Record<string, unknown>) => boolean,
  fallback: () => T
): PersistedNeuralDraft<T> {
  if (isRecord(raw)) {
    if (isRecord(raw.state) && typeof raw.loadedFromDemo === 'boolean' && validator(raw.state)) {
      return {
        state: raw.state as unknown as T,
        loadedFromDemo: raw.loadedFromDemo,
      };
    }
    if (validator(raw)) {
      return {
        state: raw as unknown as T,
        loadedFromDemo: false,
      };
    }
  }
  return { state: fallback(), loadedFromDemo: false };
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

function isGradedLessonId(id: string): id is GradedLessonId {
  return (
    id === 'N01' ||
    id === 'N02' ||
    id === 'N03' ||
    id === 'N04' ||
    id === 'N05' ||
    id === 'N06' ||
    id === 'N07' ||
    id === 'N08'
  );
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
      (d) => typeof d.learningRate === 'number' && isRecord(d.params) && Array.isArray(d.lossHistory),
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
      } satisfies AllNeuralStates,
      demoFlags: {
        N01: d1.loadedFromDemo,
        N02: d2.loadedFromDemo,
        N03: d3.loadedFromDemo,
        N04: d4.loadedFromDemo,
        N05: d5.loadedFromDemo,
        N06: d6.loadedFromDemo,
        N07: d7.loadedFromDemo,
        N08: d8.loadedFromDemo,
      } satisfies Record<GradedLessonId, boolean>,
    };
    // Initial hydration from persisted drafts on mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [states, setStates] = useState<AllNeuralStates>(() => initialBundle.states);
  const [demoRefLoaded, setDemoRefLoaded] = useState<Record<GradedLessonId, boolean>>(
    () => initialBundle.demoFlags
  );
  const [hintsUsedMap, setHintsUsedMap] = useState<Record<string, number>>({});
  const [hintOpen, setHintOpen] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<{
    readonly kind: 'success' | 'warning';
    readonly text: string;
  } | null>(null);

  useEffect(() => {
    setHintOpen(false);
    setSubmitBanner(null);
  }, [levelId]);

  const updateLevelState = useCallback(
    <K extends GradedLessonId>(
      id: K,
      next: AllNeuralStates[K],
      overrideDemoFlag?: boolean
    ) => {
      const nextDemoFlag = overrideDemoFlag ?? demoRefLoaded[id];
      setStates((prev) => ({ ...prev, [id]: next }));
      if (overrideDemoFlag !== undefined) {
        setDemoRefLoaded((prev) => ({ ...prev, [id]: overrideDemoFlag }));
      }
      onSaveDraft(`neural:${id}`, {
        state: next,
        loadedFromDemo: nextDemoFlag,
      } satisfies PersistedNeuralDraft<AllNeuralStates[K]>);
    },
    [demoRefLoaded, onSaveDraft]
  );

  const liveGrade: GradeResult | null = useMemo(() => {
    switch (levelId) {
      case 'N01':
        return gradeN01(states.N01);
      case 'N02':
        return gradeN02(states.N02);
      case 'N03':
        return gradeN03(states.N03);
      case 'N04':
        return gradeN04(states.N04);
      case 'N05':
        return gradeN05(states.N05);
      case 'N06':
        return gradeN06(states.N06);
      case 'N07':
        return gradeN07(states.N07);
      case 'N08':
        return gradeN08(states.N08);
      case 'S-NEURAL':
        return null;
    }
  }, [levelId, states]);

  const handleSubmitGrade = useCallback(() => {
    if (!isGradedLessonId(levelId) || !liveGrade) return;
    if (!liveGrade.passed) {
      setSubmitBanner({ kind: 'warning', text: liveGrade.summary });
      return;
    }

    const origin = demoRefLoaded[levelId] ? 'demo' : 'user';
    onCompleteLesson({
      lessonId: levelId,
      completedAt: new Date().toISOString(),
      origin,
      hintsUsed: hintsUsedMap[levelId] ?? 0,
      proofHash: buildProofHash(levelId, liveGrade.summary, liveGrade.score),
      summary: liveGrade.summary,
    });
    setSubmitBanner({
      kind: 'success',
      text:
        origin === 'demo'
          ? `参考方案通过真实引擎验算！（标记为演示参考，不覆盖个人独立通关证明）`
          : `通关成功！${liveGrade.summary}`,
    });
  }, [levelId, liveGrade, demoRefLoaded, hintsUsedMap, onCompleteLesson]);

  const handleLoadReference = useCallback(() => {
    if (unlockMode !== 'demo' || !isGradedLessonId(levelId)) return;

    let refResult: GradeResult;
    switch (levelId) {
      case 'N01': {
        const ref = createN01ReferenceSolution();
        updateLevelState('N01', ref, true);
        refResult = gradeN01(ref);
        break;
      }
      case 'N02': {
        const ref = createN02ReferenceSolution();
        updateLevelState('N02', ref, true);
        refResult = gradeN02(ref);
        break;
      }
      case 'N03': {
        const ref = createN03ReferenceSolution();
        updateLevelState('N03', ref, true);
        refResult = gradeN03(ref);
        break;
      }
      case 'N04': {
        const ref = createN04ReferenceSolution();
        updateLevelState('N04', ref, true);
        refResult = gradeN04(ref);
        break;
      }
      case 'N05': {
        const ref = createN05ReferenceSolution();
        updateLevelState('N05', ref, true);
        refResult = gradeN05(ref);
        break;
      }
      case 'N06': {
        const ref = createN06ReferenceSolution();
        updateLevelState('N06', ref, true);
        refResult = gradeN06(ref);
        break;
      }
      case 'N07': {
        const ref = createN07ReferenceSolution();
        updateLevelState('N07', ref, true);
        refResult = gradeN07(ref);
        break;
      }
      case 'N08': {
        const ref = createN08ReferenceSolution();
        updateLevelState('N08', ref, true);
        refResult = gradeN08(ref);
        break;
      }
    }

    // Only record demo completion after the real grader passes
    if (refResult.passed) {
      onCompleteLesson({
        lessonId: levelId,
        completedAt: new Date().toISOString(),
        origin: 'demo',
        hintsUsed: hintsUsedMap[levelId] ?? 0,
        proofHash: buildProofHash(levelId, `demo:${refResult.summary}`, refResult.score),
        summary: `演示参考：${refResult.summary}`,
      });
      setSubmitBanner({
        kind: 'success',
        text: `已载入官方参考方案并通过真实引擎核验（标记为演示参考）。`,
      });
    } else {
      setSubmitBanner({ kind: 'warning', text: refResult.summary });
    }
  }, [unlockMode, levelId, updateLevelState, onCompleteLesson, hintsUsedMap]);

  const handleResetLevel = useCallback(() => {
    if (!isGradedLessonId(levelId)) return;
    setSubmitBanner(null);
    switch (levelId) {
      case 'N01':
        updateLevelState('N01', createN01InitialState(), false);
        break;
      case 'N02':
        updateLevelState('N02', createN02InitialState(), false);
        break;
      case 'N03':
        updateLevelState('N03', createN03InitialState(), false);
        break;
      case 'N04':
        updateLevelState('N04', createN04InitialState(), false);
        break;
      case 'N05':
        updateLevelState('N05', createN05InitialState(), false);
        break;
      case 'N06':
        updateLevelState('N06', createN06InitialState(), false);
        break;
      case 'N07':
        updateLevelState('N07', createN07InitialState(), false);
        break;
      case 'N08':
        updateLevelState('N08', createN08InitialState(), false);
        break;
    }
  }, [levelId, updateLevelState]);

  const handleToggleHint = () => {
    setHintOpen((prev) => {
      const next = !prev;
      if (next && isGradedLessonId(levelId)) {
        setHintsUsedMap((m) => ({ ...m, [levelId]: (m[levelId] ?? 0) + 1 }));
      }
      return next;
    });
  };

  const progress = useMemo(
    () => computeTrackProgress(lessons, completions),
    [lessons, completions]
  );

  const currentIdx = lessons.findIndex((item) => item.id === levelId);
  const nextLesson =
    currentIdx >= 0 && currentIdx + 1 < lessons.length ? lessons[currentIdx + 1] : null;
  const activeCompletion = completions[levelId];

  return (
    <div className="cw-workbench" data-workbench="neural">
      {/* Left Pane: Lesson Navigation */}
      <aside className="cw-pane" aria-label="智能计算关卡列表">
        <div className="cw-card-header">
          <span className="cw-badge cw-badge-neural">Neural Track · 8 关 + 沙盒</span>
          <span className="cw-badge cw-mono">
            {progress.completed}/{progress.total}
          </span>
        </div>
        <h2 className="cw-card-title">从神经元到 Mini-GPT</h2>
        <div className="cw-progress-track" aria-label={`主线进度 ${progress.percent}%`}>
          <div
            className="cw-progress-fill cw-progress-fill-neural"
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        <div className="cw-lesson-list">
          {lessons.map((lesson) => {
            const unlocked = isLessonUnlocked(lesson, completions, unlockMode);
            const rec = completions[lesson.id];
            return (
              <button
                key={lesson.id}
                type="button"
                className="cw-lesson-item"
                disabled={!unlocked}
                data-active={lesson.id === levelId}
                data-track="neural"
                onClick={() => onSelectLesson(lesson.id)}
              >
                <span>
                  <strong className="cw-mono">{lesson.id}</strong> {lesson.title}
                </span>
                {rec ? (
                  <span
                    className={`cw-badge ${
                      rec.origin === 'user' ? 'cw-badge-success' : 'cw-badge-warning'
                    }`}
                  >
                    {rec.origin === 'user' ? '已通' : '演示'}
                  </span>
                ) : !unlocked ? (
                  <span className="cw-badge">锁</span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div style={{ marginTop: 'auto', paddingTop: 'var(--space-2)' }}>
          <button
            type="button"
            className="cw-btn"
            style={{ width: '100%' }}
            onClick={() => onNavigateStage('logic', 'L01')}
          >
            对照主线一：逻辑门电路 L01 →
          </button>
        </div>
      </aside>

      {/* Center Pane: Active Interactive Lab */}
      <section className="cw-canvas-pane cw-dot-grid" aria-label={`智能计算实验台 ${levelId}`}>
        <div className="cw-card cw-card-neural">
          <div className="nw-header-bar">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="cw-badge cw-badge-neural cw-mono">{activeLesson?.id}</span>
                <span className="cw-badge">{activeLesson?.courseRef}</span>
                {activeCompletion ? (
                  <span
                    className={`cw-badge ${
                      activeCompletion.origin === 'user' ? 'cw-badge-success' : 'cw-badge-warning'
                    }`}
                  >
                    {activeCompletion.origin === 'user' ? '已独立通关' : '演示参考已验算'}
                  </span>
                ) : null}
              </div>
              <h1 className="cw-card-title" style={{ marginTop: '6px' }}>
                {activeLesson?.title}
              </h1>
            </div>

            {isGradedLessonId(levelId) ? (
              <div className="nw-header-actions">
                {unlockMode === 'demo' ? (
                  <button
                    type="button"
                    className="cw-btn cw-btn-demo"
                    onClick={handleLoadReference}
                  >
                    载入官方参考方案
                  </button>
                ) : null}
                <button type="button" className="cw-btn" onClick={handleResetLevel}>
                  重置
                </button>
                <button
                  type="button"
                  className="cw-btn cw-btn-neural"
                  onClick={handleSubmitGrade}
                >
                  提交判题
                </button>
                {nextLesson && isLessonUnlocked(nextLesson, completions, unlockMode) ? (
                  <button
                    type="button"
                    className="cw-btn"
                    onClick={() => onSelectLesson(nextLesson.id)}
                  >
                    下一关 {nextLesson.id} →
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <p className="cw-card-desc">{guide.goal}</p>

          {isGradedLessonId(levelId) && demoRefLoaded[levelId] ? (
            <div className="nw-banner" data-kind="warning">
              当前草稿源自「演示模式官方参考方案」，提交判题将记录为演示参考（不伪造个人独立通关证明）；如需独立通关请先点击「重置」。
            </div>
          ) : null}

          {submitBanner ? (
            <div className="nw-banner" data-kind={submitBanner.kind} role="status">
              {submitBanner.text}
            </div>
          ) : null}
        </div>

        {/* Mount Active Level Lab */}
        {levelId === 'N01' ? (
          <N01Lab state={states.N01} onChange={(s) => updateLevelState('N01', s)} />
        ) : null}
        {levelId === 'N02' ? (
          <N02Lab state={states.N02} onChange={(s) => updateLevelState('N02', s)} />
        ) : null}
        {levelId === 'N03' ? (
          <N03Lab state={states.N03} onChange={(s) => updateLevelState('N03', s)} />
        ) : null}
        {levelId === 'N04' ? (
          <N04Lab state={states.N04} onChange={(s) => updateLevelState('N04', s)} />
        ) : null}
        {levelId === 'N05' ? (
          <N05Lab state={states.N05} onChange={(s) => updateLevelState('N05', s)} />
        ) : null}
        {levelId === 'N06' ? (
          <N06Lab state={states.N06} onChange={(s) => updateLevelState('N06', s)} />
        ) : null}
        {levelId === 'N07' ? (
          <N07Lab state={states.N07} onChange={(s) => updateLevelState('N07', s)} />
        ) : null}
        {levelId === 'N08' ? (
          <N08Lab state={states.N08} onChange={(s) => updateLevelState('N08', s)} />
        ) : null}
        {levelId === 'S-NEURAL' ? <NeuralSandboxLab /> : null}
      </section>

      {/* Right Pane: Real-time Grader Checklist, Steps/Hint & Course Contrast Card */}
      <aside className="cw-pane cw-pane-right" aria-label="实时判题与课程对照面板">
        {liveGrade ? (
          <section className="nw-subcard" aria-label="实时数学判题检查清单">
            <div className="nw-section-title">
              <span>实时判题进度</span>
              <span
                className={`cw-badge cw-mono ${
                  liveGrade.passed ? 'cw-badge-success' : 'cw-badge-warning'
                }`}
              >
                {liveGrade.score}%
              </span>
            </div>
            <div className="nw-checklist">
              {liveGrade.checks.map((c) => (
                <div key={c.id} className="nw-check-item" data-passed={c.passed}>
                  <span className="nw-check-icon">{c.passed ? '[✓]' : '[ ]'}</span>
                  <div>
                    <div style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>{c.label}</div>
                    <div className="nw-check-detail">{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="nw-subcard" aria-label="实验指引与提示">
          <div className="nw-section-title">
            <span>操作指引</span>
            <button type="button" className="cw-btn" onClick={handleToggleHint}>
              {hintOpen ? '隐藏提示' : '查看提示'}
            </button>
          </div>
          <ol
            style={{
              margin: 0,
              paddingLeft: '18px',
              fontSize: 'var(--text-xs)',
              color: 'var(--ink-secondary)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            {guide.steps.map((stepText, idx) => (
              <li key={idx}>{stepText}</li>
            ))}
          </ol>
          {hintOpen ? (
            <div className="nw-banner" data-kind="warning">
              <strong>教学提示：</strong> {guide.hint}
            </div>
          ) : null}
        </section>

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
      </aside>
    </div>
  );
}
