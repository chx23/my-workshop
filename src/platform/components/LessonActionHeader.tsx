import type { ReactNode } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Info,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  AUTO_SOLVE_SPEEDS,
  type AutoSolveController,
  type AutoSolveSpeed,
} from '../autoSolve.ts';
import { getNextLessonTarget, type NextLessonTarget } from '../catalog.ts';
import {
  isLessonUnlocked,
  type CompletionOrigin,
  type CompletionRecord,
  type LessonMeta,
  type UnlockMode,
} from '../contracts.ts';

export interface SubmissionBannerState {
  readonly kind: 'pass' | 'fail' | 'info';
  readonly title: string;
  readonly detail?: string;
  readonly metrics?: readonly string[];
}

export interface LessonActionHeaderProps {
  readonly lesson: LessonMeta;
  readonly completions: Readonly<Record<string, CompletionRecord>>;
  readonly unlockMode: UnlockMode;
  readonly nextTarget?: NextLessonTarget | null;
  readonly autoSolve?: Pick<
    AutoSolveController,
    'status' | 'stepIndex' | 'totalSteps' | 'stepLabel' | 'progressPercent'
  > &
    Partial<
      Pick<
        AutoSolveController,
        'speed' | 'setSpeed' | 'isPaused' | 'togglePause' | 'pause' | 'resume'
      >
    >;
  readonly onAutoSolve?: () => void;
  readonly onStopAutoSolve?: () => void;
  readonly onReset: () => void;
  readonly onSubmit?: () => void;
  readonly onNextLesson?: (target: NextLessonTarget) => void;
  readonly submitLabel?: string;
  readonly submitDisabled?: boolean;
  readonly submitBusy?: boolean;
  readonly autoSolveDisabled?: boolean;
  readonly statusBadge?: ReactNode;
  readonly submission?: SubmissionBannerState | null;
  readonly extraActions?: ReactNode;
}

function originPill(origin: CompletionOrigin): { label: string; className: string } {
  switch (origin) {
    case 'user':
      return { label: '✓ 独立通关', className: 'cw-badge cw-badge-success' };
    case 'auto':
      return { label: '✦ 自动通关', className: 'cw-badge cw-badge-autosolve' };
    case 'demo':
      return { label: '◈ 演示参考', className: 'cw-badge cw-badge-warning' };
  }
}

export function LessonActionHeader({
  lesson,
  completions,
  unlockMode,
  nextTarget,
  autoSolve,
  onAutoSolve,
  onStopAutoSolve,
  onReset,
  onSubmit,
  onNextLesson,
  submitLabel = '提交判题',
  submitDisabled = false,
  submitBusy = false,
  autoSolveDisabled = false,
  statusBadge,
  submission,
  extraActions,
}: LessonActionHeaderProps) {
  const isSandbox = lesson.kind === 'sandbox';
  const isNeural = lesson.track === 'neural';
  const resolvedNextTarget =
    nextTarget === undefined ? getNextLessonTarget(lesson.id) : nextTarget;

  const currentCompletion = completions[lesson.id];
  const currentCompleted = Boolean(currentCompletion);
  const nextUnlocked = resolvedNextTarget
    ? isLessonUnlocked(resolvedNextTarget.lesson, completions, unlockMode) ||
      (resolvedNextTarget.isCrossStage && currentCompleted)
    : false;

  const isRunning = autoSolve?.status === 'running';
  const isReadyToSubmit = autoSolve?.status === 'ready_to_submit';
  const isCancelled = autoSolve?.status === 'cancelled';
  const isPaused = Boolean(isRunning && autoSolve?.isPaused);
  const currentSpeed: AutoSolveSpeed = autoSolve?.speed ?? 1;
  const handleSelectSpeed = autoSolve?.setSpeed;
  const handleTogglePause =
    autoSolve?.togglePause ?? (isPaused ? autoSolve?.resume : autoSolve?.pause);

  const nextBtnLabel = resolvedNextTarget
    ? resolvedNextTarget.isCrossStage
      ? `进入下一阶段：${resolvedNextTarget.lesson.id}`
      : `下一关：${resolvedNextTarget.lesson.id}`
    : '';

  const bannerNextLabel = resolvedNextTarget
    ? resolvedNextTarget.isCrossStage
      ? `进入下一阶段 ${resolvedNextTarget.lesson.id}`
      : `进入下一关 ${resolvedNextTarget.lesson.id}`
    : '';

  const completionBadge = currentCompletion ? originPill(currentCompletion.origin) : null;
  const displayStep = autoSolve
    ? Math.min(autoSolve.stepIndex + 1, Math.max(1, autoSolve.totalSteps))
    : 0;

  return (
    <header
      className="cw-action-header"
      data-track={lesson.track}
      data-lesson-id={lesson.id}
      data-testid="lesson-action-header"
    >
      <div className="cw-action-header-top">
        <div className="cw-action-header-info">
          <div className="cw-action-header-headline">
            <span
              className={`cw-badge cw-badge-compact cw-mono ${
                isNeural ? 'cw-badge-neural' : 'cw-badge-computing'
              }`}
              data-testid="lesson-id-pill"
            >
              {lesson.id}
            </span>
            <h1 className="cw-action-header-title" title={lesson.title}>
              {lesson.title}
            </h1>
            <span className="cw-action-course-sep" aria-hidden="true">
              ·
            </span>
            <span className="cw-action-course-ref" title={lesson.courseRef}>
              {lesson.courseRef}
            </span>
            {completionBadge ? (
              <span
                className={`${completionBadge.className} cw-badge-compact`}
                data-testid="lesson-origin-badge"
              >
                {completionBadge.label}
              </span>
            ) : null}
            {statusBadge ? <span className="cw-action-status-slot">{statusBadge}</span> : null}
          </div>
          <p className="cw-action-header-goal" title={lesson.subtitle}>
            {lesson.subtitle}
          </p>
        </div>

        <div className="cw-action-header-controls">
          {extraActions}

          {!isSandbox && onAutoSolve ? (
            isRunning ? (
              <div className="cw-autosolve-control-pair">
                <button
                  type="button"
                  className="cw-btn cw-btn-sm cw-btn-autosolve"
                  data-testid="auto-solve-btn"
                  data-running="true"
                  data-paused={isPaused ? 'true' : undefined}
                  disabled
                  aria-busy={!isPaused}
                >
                  {isPaused ? (
                    <Pause size={13} aria-hidden="true" />
                  ) : (
                    <Loader2 size={13} className="cw-spin-icon" aria-hidden="true" />
                  )}
                  <span>{isPaused ? '已暂停' : '演示中...'}</span>
                </button>
                <button
                  type="button"
                  className="cw-btn cw-btn-sm cw-btn-autosolve-stop"
                  data-testid="auto-solve-stop-btn"
                  onClick={onStopAutoSolve}
                  title="停止自动演示并保留当前状态以继续手动编辑"
                >
                  <Square size={11} aria-hidden="true" />
                  <span>停止</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="cw-btn cw-btn-sm cw-btn-autosolve"
                data-testid="auto-solve-btn"
                disabled={autoSolveDisabled}
                onClick={onAutoSolve}
                title="平滑分步演示本题解题过程，完成后点击「提交判题」验证通过"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>自动通关</span>
              </button>
            )
          ) : null}

          <button
            type="button"
            className="cw-btn cw-btn-sm"
            data-testid="lesson-reset-btn"
            onClick={onReset}
            title="恢复本关初始状态"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>重置</span>
          </button>

          {!isSandbox && onSubmit ? (
            <button
              type="button"
              className={`cw-btn cw-btn-sm ${isNeural ? 'cw-btn-neural' : 'cw-btn-computing'} cw-submit-cta`}
              data-testid="submit-grade-btn"
              data-ready-pulse={isReadyToSubmit ? 'true' : undefined}
              disabled={submitDisabled || submitBusy || isRunning}
              onClick={onSubmit}
            >
              {submitBusy ? (
                <Loader2 size={13} className="cw-spin-icon" aria-hidden="true" />
              ) : (
                <CheckCircle2 size={13} aria-hidden="true" />
              )}
              <span>{submitLabel}</span>
            </button>
          ) : null}

          {resolvedNextTarget && onNextLesson ? (
            <button
              type="button"
              className={`cw-btn cw-btn-sm cw-btn-next${
                currentCompleted && nextUnlocked ? ' cw-btn-next-ready' : ''
              }`}
              data-testid="next-lesson-btn"
              data-cross-stage={resolvedNextTarget.isCrossStage ? 'true' : 'false'}
              disabled={!nextUnlocked}
              onClick={() => onNextLesson(resolvedNextTarget)}
              title={
                nextUnlocked
                  ? `前往 ${resolvedNextTarget.lesson.id} · ${resolvedNextTarget.lesson.title}`
                  : `通过本关后解锁 ${resolvedNextTarget.lesson.id}`
              }
            >
              <span>{nextBtnLabel}</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {autoSolve && (isRunning || isReadyToSubmit || isCancelled) ? (
        <div
          className="cw-autosolve-bar"
          data-testid="auto-solve-bar"
          data-status={autoSolve.status}
          data-paused={isRunning && isPaused ? 'true' : 'false'}
          role="status"
          aria-live="polite"
        >
          {isRunning ? (
            <>
              <div className="cw-autosolve-bar-row">
                <span className="cw-autosolve-step-chip cw-mono">
                  步骤 {displayStep}/{Math.max(1, autoSolve.totalSteps)}
                </span>
                <span className="cw-autosolve-narration" title={autoSolve.stepLabel}>
                  {autoSolve.stepLabel}
                </span>

                <div className="cw-autosolve-bar-actions">
                  <div className="cw-autosolve-speed-group" role="group" aria-label="演示倍速">
                    {AUTO_SOLVE_SPEEDS.map((speedValue) => {
                      const active = currentSpeed === speedValue;
                      return (
                        <button
                          key={speedValue}
                          type="button"
                          className="cw-autosolve-speed-btn cw-mono"
                          data-testid={`auto-solve-speed-${speedValue}`}
                          data-active={active ? 'true' : 'false'}
                          aria-pressed={active}
                          disabled={!handleSelectSpeed}
                          onClick={() => handleSelectSpeed?.(speedValue)}
                          title={`将演示速度切换为 ${speedValue}x`}
                        >
                          {speedValue}x
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className={`cw-btn cw-btn-xs cw-btn-autosolve-pause${isPaused ? ' is-paused' : ''}`}
                    data-testid="auto-solve-pause-btn"
                    data-paused={isPaused ? 'true' : 'false'}
                    aria-pressed={isPaused}
                    disabled={!handleTogglePause}
                    onClick={() => handleTogglePause?.()}
                    title={isPaused ? '继续播放自动演示' : '暂停自动演示以便观察当前步骤'}
                  >
                    {isPaused ? (
                      <Play size={11} aria-hidden="true" />
                    ) : (
                      <Pause size={11} aria-hidden="true" />
                    )}
                    <span>{isPaused ? '继续' : '暂停'}</span>
                  </button>

                  {onStopAutoSolve ? (
                    <button
                      type="button"
                      className="cw-btn cw-btn-autosolve-stop cw-btn-xs"
                      data-testid="auto-solve-bar-stop-btn"
                      onClick={onStopAutoSolve}
                    >
                      <Square size={10} aria-hidden="true" />
                      <span>停止</span>
                    </button>
                  ) : null}
                </div>
              </div>
              <div
                className="cw-autosolve-progress-track"
                role="progressbar"
                aria-label="自动通关演示进度"
                aria-valuenow={autoSolve.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="cw-autosolve-progress-fill"
                  style={{ width: `${autoSolve.progressPercent}%` }}
                />
              </div>
            </>
          ) : isReadyToSubmit ? (
            <div className="cw-autosolve-bar-row">
              <Sparkles size={14} className="cw-autosolve-ready-icon" aria-hidden="true" />
              <span
                className="cw-autosolve-ready-text"
                title="自动解题演示完成 — 请点击「提交判题」运行真实引擎验证并进入下一关"
              >
                自动解题演示完成 — 请点击「提交判题」运行真实引擎验证并进入下一关
              </span>
            </div>
          ) : (
            <div className="cw-autosolve-bar-row">
              <Info size={14} aria-hidden="true" />
              <span
                className="cw-autosolve-cancelled-text"
                title="已停止自动演示 — 可直接在当前进度上继续手动编辑，或重新点击「自动通关」"
              >
                已停止自动演示 — 可直接在当前进度上继续手动编辑，或重新点击「自动通关」
              </span>
            </div>
          )}
        </div>
      ) : null}

      {submission ? (
        <div
          className="cw-submission-banner"
          data-testid="submission-banner"
          data-kind={submission.kind}
          role={submission.kind === 'fail' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <div className="cw-submission-banner-main">
            <span className="cw-submission-banner-icon" aria-hidden="true">
              {submission.kind === 'pass' ? (
                <CheckCircle2 size={15} />
              ) : submission.kind === 'fail' ? (
                <AlertCircle size={15} />
              ) : (
                <Info size={15} />
              )}
            </span>
            <div className="cw-submission-banner-copy">
              <strong className="cw-submission-banner-title">{submission.title}</strong>
              {submission.detail ? (
                <span className="cw-submission-banner-detail" title={submission.detail}>
                  {submission.detail}
                </span>
              ) : null}
            </div>
            {submission.metrics && submission.metrics.length > 0 ? (
              <div className="cw-submission-metrics">
                {submission.metrics.map((metric, idx) => (
                  <span key={`${metric}-${idx}`} className="cw-submission-metric cw-mono">
                    {metric}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {submission.kind === 'pass' && resolvedNextTarget && onNextLesson && nextUnlocked ? (
            <button
              type="button"
              className={`cw-btn ${isNeural ? 'cw-btn-neural' : 'cw-btn-computing'} cw-btn-xs cw-submission-next-btn`}
              data-testid="banner-next-lesson-btn"
              onClick={() => onNextLesson(resolvedNextTarget)}
            >
              <span>{bannerNextLabel}</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
