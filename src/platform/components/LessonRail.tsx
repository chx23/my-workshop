import type { ReactNode } from 'react';
import { FlaskConical, Lock } from 'lucide-react';
import { STAGE_META } from '../catalog.ts';
import {
  computeTrackProgress,
  isLessonUnlocked,
  type CompletionOrigin,
  type CompletionRecord,
  type LessonMeta,
  type UnlockMode,
  type WorkbenchKind,
} from '../contracts.ts';

export interface LessonRailProps {
  readonly stage: WorkbenchKind;
  readonly lessons: readonly LessonMeta[];
  readonly activeLessonId: string;
  readonly completions: Readonly<Record<string, CompletionRecord>>;
  readonly unlockMode: UnlockMode;
  readonly onSelectLesson: (lessonId: string) => void;
  readonly stageTitle?: string;
  readonly stageSubtitle?: string;
  readonly extraContent?: ReactNode;
}

type RailItemState = CompletionOrigin | 'pending' | 'locked';

function renderStatusGlyph(state: RailItemState): ReactNode {
  switch (state) {
    case 'user':
      return (
        <span className="cw-rail-glyph" data-state="user" aria-hidden="true">
          ✓
        </span>
      );
    case 'auto':
      return (
        <span className="cw-rail-glyph" data-state="auto" aria-hidden="true">
          ✦
        </span>
      );
    case 'demo':
      return (
        <span className="cw-rail-glyph" data-state="demo" aria-hidden="true">
          ◈
        </span>
      );
    case 'locked':
      return (
        <span className="cw-rail-glyph" data-state="locked" aria-hidden="true">
          <Lock size={12} />
        </span>
      );
    case 'pending':
    default:
      return (
        <span className="cw-rail-glyph" data-state="pending" aria-hidden="true">
          ○
        </span>
      );
  }
}

function originShortLabel(origin: CompletionOrigin): string {
  switch (origin) {
    case 'user':
      return '已通';
    case 'auto':
      return '自动';
    case 'demo':
      return '演示';
  }
}

function originLongLabel(origin: CompletionOrigin): string {
  switch (origin) {
    case 'user':
      return '独立通关';
    case 'auto':
      return '自动通关';
    case 'demo':
      return '演示参考';
  }
}

export function LessonRail({
  stage,
  lessons,
  activeLessonId,
  completions,
  unlockMode,
  onSelectLesson,
  stageTitle,
  stageSubtitle,
  extraContent,
}: LessonRailProps) {
  const stageMeta = STAGE_META.find((item) => item.id === stage);
  const track = stageMeta?.track ?? (stage === 'neural' ? 'neural' : 'computing');
  const isNeural = track === 'neural';

  const gradedLessons = lessons.filter((item) => item.kind === 'lesson');
  const sandboxItem = lessons.find((item) => item.kind === 'sandbox') ?? null;
  const progress = computeTrackProgress(gradedLessons, completions);

  return (
    <div className="cw-rail" data-stage={stage} data-track={track} data-testid={`lesson-rail-${stage}`}>
      <header className="cw-rail-header">
        <div className="cw-rail-title-row">
          <h2 className="cw-rail-title">{stageTitle ?? stageMeta?.title ?? stage}</h2>
          <span
            className={`cw-badge cw-mono ${isNeural ? 'cw-badge-neural' : 'cw-badge-computing'}`}
            data-testid={`rail-progress-${stage}`}
          >
            {progress.completed}/{progress.total}
          </span>
        </div>
        {stageSubtitle ?? stageMeta?.lessonRange ? (
          <p className="cw-rail-subtitle">{stageSubtitle ?? stageMeta?.lessonRange}</p>
        ) : null}
        <div
          className="cw-progress-track cw-rail-progress"
          role="progressbar"
          aria-label={`${stageTitle ?? stageMeta?.title ?? stage}阶段进度`}
          aria-valuenow={progress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`cw-progress-fill ${
              isNeural ? 'cw-progress-fill-neural' : 'cw-progress-fill-computing'
            }`}
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </header>

      <nav className="cw-rail-list" aria-label="阶段关卡列表">
        {gradedLessons.map((lesson) => {
          const unlocked = isLessonUnlocked(lesson, completions, unlockMode);
          const rec = completions[lesson.id];
          const isActive = lesson.id === activeLessonId;
          const state: RailItemState = rec ? rec.origin : unlocked ? 'pending' : 'locked';

          return (
            <button
              key={lesson.id}
              type="button"
              className="cw-lesson-item cw-rail-item"
              data-testid={`rail-lesson-${lesson.id}`}
              data-lesson-id={lesson.id}
              data-active={isActive}
              data-state={state}
              data-locked={!unlocked}
              data-track={lesson.track}
              aria-current={isActive ? 'step' : undefined}
              aria-disabled={!unlocked || undefined}
              title={
                unlocked
                  ? `${lesson.id} · ${lesson.title}${rec ? `（${originLongLabel(rec.origin)}）` : ''}`
                  : `${lesson.id} · ${lesson.title}（需先完成 ${lesson.prerequisiteIds.join('、')}）`
              }
              onClick={() => onSelectLesson(lesson.id)}
            >
              <span className="cw-rail-item-main">
                {renderStatusGlyph(state)}
                <span className="cw-rail-item-id cw-mono">{lesson.id}</span>
                <span className="cw-rail-item-title">{lesson.title}</span>
              </span>
              {rec ? (
                <span
                  className={`cw-rail-tag ${
                    rec.origin === 'user'
                      ? 'cw-rail-tag-user'
                      : rec.origin === 'auto'
                        ? 'cw-rail-tag-auto'
                        : 'cw-rail-tag-demo'
                  }`}
                >
                  {originShortLabel(rec.origin)}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {extraContent ? <div className="cw-rail-extra">{extraContent}</div> : null}

      {sandboxItem ? (
        <div className="cw-rail-footer">
          <button
            type="button"
            className="cw-lesson-item cw-rail-sandbox"
            data-testid={`rail-lesson-${sandboxItem.id}`}
            data-lesson-id={sandboxItem.id}
            data-active={sandboxItem.id === activeLessonId}
            data-track={sandboxItem.track}
            aria-current={sandboxItem.id === activeLessonId ? 'step' : undefined}
            onClick={() => onSelectLesson(sandboxItem.id)}
          >
            <span className="cw-rail-item-main">
              <span className="cw-rail-sandbox-icon" aria-hidden="true">
                <FlaskConical size={14} />
              </span>
              <span className="cw-rail-sandbox-copy">
                <span className="cw-rail-item-title">{sandboxItem.title}</span>
                <span className="cw-rail-sandbox-id cw-mono">{sandboxItem.id}</span>
              </span>
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
