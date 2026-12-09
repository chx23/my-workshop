import { ArrowRight, Brain, Cpu, FlaskConical, Lock, Play, Unlock } from 'lucide-react';
import {
  ALL_LESSONS,
  ALL_SANDBOXES,
  STAGE_META,
  getStageLessons,
  getStageSandbox,
  getTrackItems,
} from '../catalog.ts';
import {
  computeTrackProgress,
  isLessonUnlocked,
  type CompletionRecord,
  type LessonMeta,
  type UnlockMode,
  type WorkbenchKind,
} from '../contracts.ts';
import { CourseContrastCard } from './CourseContrastCard.tsx';

export interface TrackHomeProps {
  readonly completions: Readonly<Record<string, CompletionRecord>>;
  readonly unlockMode: UnlockMode;
  readonly activeLessons: Readonly<Record<WorkbenchKind, string>>;
  readonly onOpenStage: (stage: WorkbenchKind, lessonId?: string) => void;
  readonly onToggleUnlockMode?: () => void;
}

function findNextRecommendedLesson(
  completions: Readonly<Record<string, CompletionRecord>>,
  unlockMode: UnlockMode
): LessonMeta | null {
  for (const lesson of ALL_LESSONS) {
    if (!completions[lesson.id] && isLessonUnlocked(lesson, completions, unlockMode)) {
      return lesson;
    }
  }
  return null;
}

function ComputingSchematicBg() {
  return (
    <svg
      className="cw-track-schematic"
      viewBox="0 0 220 120"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M18 32 H68 V46 H98 M18 62 H68 V54 H98 M136 50 H176 V28 H206 M156 50 V88 H206"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
      <path
        d="M98 34 H116 C128 34 136 41 136 50 C136 59 128 66 116 66 H98 Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="141" cy="50" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="18" cy="32" r="2.5" fill="currentColor" />
      <circle cx="18" cy="62" r="2.5" fill="currentColor" />
      <circle cx="156" cy="50" r="2.5" fill="currentColor" />
      <rect x="174" y="80" width="24" height="16" rx="2" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function NeuralSchematicBg() {
  return (
    <svg
      className="cw-track-schematic"
      viewBox="0 0 220 120"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M34 86 Q 82 20, 130 86 M34 86 Q 110 8, 186 86 M82 86 Q 134 32, 186 86 M82 86 Q 106 54, 130 86"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <line x1="20" y1="86" x2="200" y2="86" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
      <circle cx="34" cy="86" r="5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="82" cy="86" r="5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="130" cy="86" r="5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="186" cy="86" r="5" fill="currentColor" />
    </svg>
  );
}

export function TrackHome({
  completions,
  unlockMode,
  activeLessons,
  onOpenStage,
  onToggleUnlockMode,
}: TrackHomeProps) {
  const computingProgress = computeTrackProgress(getTrackItems('computing'), completions);
  const neuralProgress = computeTrackProgress(getTrackItems('neural'), completions);
  const overallProgress = computeTrackProgress(ALL_LESSONS, completions);
  const recommended = findNextRecommendedLesson(completions, unlockMode);

  const primaryCtaTarget: { stage: WorkbenchKind; lessonId: string; label: string } =
    overallProgress.completed === 0
      ? { stage: 'logic', lessonId: 'L01', label: '进入第一关 L01' }
      : recommended
        ? { stage: recommended.stage, lessonId: recommended.id, label: `继续学习 ${recommended.id}` }
        : { stage: 'neural', lessonId: 'S-NEURAL', label: '进入自由实验室 S-NEURAL' };

  const secondaryCtaTarget: { stage: WorkbenchKind; lessonId: string; label: string } =
    primaryCtaTarget.stage === 'neural'
      ? { stage: 'logic', lessonId: activeLessons.logic, label: `计算系统 ${activeLessons.logic}` }
      : { stage: 'neural', lessonId: activeLessons.neural, label: `智能计算 ${activeLessons.neural}` };

  return (
    <div className="cw-home" data-testid="track-home">
      {unlockMode === 'demo' ? (
        <section
          className="cw-demo-banner"
          role="status"
          aria-label="演示模式全解锁提示"
          data-testid="demo-mode-banner"
        >
          <div className="cw-demo-banner-main">
            <span className="cw-badge cw-badge-warning">
              <Unlock size={12} aria-hidden="true" />
              <span>演示模式全解锁</span>
            </span>
            <p className="cw-demo-banner-text">
              当前已开放全部 {ALL_LESSONS.length} 关与 {ALL_SANDBOXES.length}{' '}
              个自由沙盒直达；自动通关与演示参考记录均独立标记，不会覆盖个人独立通关证明。
            </p>
          </div>
          {onToggleUnlockMode ? (
            <button
              type="button"
              className="cw-btn cw-btn-demo"
              onClick={onToggleUnlockMode}
            >
              <Lock size={14} aria-hidden="true" />
              <span>切回闯关模式</span>
            </button>
          ) : null}
        </section>
      ) : null}

      <section className="cw-hero cw-dot-grid">
        <div className="cw-hero-top">
          <div className="cw-hero-copy">
            <h1 className="cw-hero-title">CS Workshop</h1>
            <p className="cw-hero-deck">计算系统与智能计算双主线实验工坊</p>
            <p className="cw-hero-sub">
              一条主线从 NAND 与非门一路构建到 CS-RISC-16 周期精确 CPU 与 Mini-C 四段可视化编译器；另一条主线从 M-P 神经元与反向传播一路装配到纯前端 Mini-GPT 自回归推理。每道关卡均在浏览器本地运行真实引擎判题。
            </p>
            <div className="cw-hero-cta-row">
              <button
                type="button"
                className={`cw-btn ${
                  primaryCtaTarget.stage === 'neural' ? 'cw-btn-neural' : 'cw-btn-computing'
                } cw-hero-cta-primary`}
                data-testid="hero-primary-cta"
                onClick={() => onOpenStage(primaryCtaTarget.stage, primaryCtaTarget.lessonId)}
              >
                <Play size={14} aria-hidden="true" />
                <span>{primaryCtaTarget.label}</span>
              </button>
              <button
                type="button"
                className="cw-btn"
                onClick={() => onOpenStage(secondaryCtaTarget.stage, secondaryCtaTarget.lessonId)}
              >
                <span>{secondaryCtaTarget.label}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
            <p className="cw-hero-footnote">
              清华大学《计算机科学基础》10240022-90 · {ALL_LESSONS.length} 关里程碑 +{' '}
              {ALL_SANDBOXES.length} 自由沙盒
            </p>
          </div>

          <aside className="cw-hero-metrics" aria-label="双主线学习进度遥测">
            <div className="cw-hero-metric-row">
              <span className="cw-hero-metric-label">全站总进度</span>
              <span className="cw-hero-metric-value cw-mono" data-testid="home-overall-progress">
                {overallProgress.completed}/{overallProgress.total} ({overallProgress.percent}%)
              </span>
            </div>
            <div
              className="cw-progress-track"
              role="progressbar"
              aria-label="全站关卡完成率"
              aria-valuenow={overallProgress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="cw-progress-fill cw-progress-fill-computing"
                style={{ width: `${overallProgress.percent}%` }}
              />
            </div>

            <div className="cw-hero-track-bars">
              <div className="cw-hero-track-row">
                <span className="cw-hero-track-name">计算系统</span>
                <div className="cw-progress-track cw-progress-track-thin">
                  <div
                    className="cw-progress-fill cw-progress-fill-computing"
                    style={{ width: `${computingProgress.percent}%` }}
                  />
                </div>
                <span className="cw-mono cw-hero-track-count">
                  {computingProgress.completed}/{computingProgress.total}
                </span>
              </div>
              <div className="cw-hero-track-row">
                <span className="cw-hero-track-name">智能计算</span>
                <div className="cw-progress-track cw-progress-track-thin">
                  <div
                    className="cw-progress-fill cw-progress-fill-neural"
                    style={{ width: `${neuralProgress.percent}%` }}
                  />
                </div>
                <span className="cw-mono cw-hero-track-count">
                  {neuralProgress.completed}/{neuralProgress.total}
                </span>
              </div>
            </div>

            <div className="cw-hero-metric-breakdown cw-mono" data-testid="home-origin-breakdown">
              <span className="cw-origin-stat">
                <span className="cw-legend-dot" data-state="user" /> 独立 {overallProgress.userCompleted}
              </span>
              <span className="cw-origin-stat">
                <span className="cw-legend-dot" data-state="auto" /> 自动 {overallProgress.autoCompleted}
              </span>
              <span className="cw-origin-stat">
                <span className="cw-legend-dot" data-state="demo" /> 演示 {overallProgress.demoCompleted}
              </span>
            </div>
          </aside>
        </div>
      </section>

      <section className="cw-track-banner-grid" aria-label="双主线进度总览">
        <article className="cw-card cw-card-computing cw-track-card" data-testid="track-card-computing">
          <ComputingSchematicBg />
          <div className="cw-card-header">
            <div>
              <span className="cw-track-label cw-track-label-computing">主线一 · Computing Track</span>
              <h2 className="cw-card-title" style={{ marginTop: '4px' }}>
                计算系统：门级 → CS-RISC-16 → Mini-C
              </h2>
            </div>
            <span className="cw-track-icon cw-track-icon-computing" aria-hidden="true">
              <Cpu size={19} />
            </span>
          </div>
          <p className="cw-card-desc">
            26 关递进里程碑 + 3 个自由沙盒。打通布尔代数、二进制补码溢出、时序电路、统一冯·诺依曼架构、栈帧递归、MMIO 显存与四段编译原理。
          </p>
          <div className="cw-progress-meta">
            <span className="cw-mono">
              已完成 {computingProgress.completed}/{computingProgress.total}（独立{' '}
              {computingProgress.userCompleted}
              {computingProgress.autoCompleted > 0
                ? ` · 自动 ${computingProgress.autoCompleted}`
                : ''}
              ）
            </span>
            <span className="cw-mono cw-progress-pct">{computingProgress.percent}%</span>
          </div>
          <div
            className="cw-progress-track"
            role="progressbar"
            aria-label="计算系统主线进度"
            aria-valuenow={computingProgress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="cw-progress-fill cw-progress-fill-computing"
              style={{ width: `${computingProgress.percent}%` }}
            />
          </div>
          <div className="cw-card-footer">
            <span className="cw-track-scope cw-mono">L01–L14 · R01–R06 · C01–C06</span>
            <button
              type="button"
              className="cw-btn cw-btn-computing"
              onClick={() => onOpenStage('logic', activeLessons.logic)}
            >
              <span>进入计算主线</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </article>

        <article className="cw-card cw-card-neural cw-track-card" data-testid="track-card-neural">
          <NeuralSchematicBg />
          <div className="cw-card-header">
            <div>
              <span className="cw-track-label cw-track-label-neural">主线二 · Neural Track</span>
              <h2 className="cw-card-title" style={{ marginTop: '4px' }}>
                智能计算：M-P 神经元 → Self-Attention → Mini-GPT
              </h2>
            </div>
            <span className="cw-track-icon cw-track-icon-neural" aria-hidden="true">
              <Brain size={19} />
            </span>
          </div>
          <p className="cw-card-desc">
            8 关纯前端真实张量与自动微分实验 + 1 个自由实验室。亲手跨越 XOR 线性不可分、观察反向传播梯度流、拆解 QKV 因果自注意力与自回归采样。
          </p>
          <div className="cw-progress-meta">
            <span className="cw-mono">
              已完成 {neuralProgress.completed}/{neuralProgress.total}（独立{' '}
              {neuralProgress.userCompleted}
              {neuralProgress.autoCompleted > 0 ? ` · 自动 ${neuralProgress.autoCompleted}` : ''}
              ）
            </span>
            <span className="cw-mono cw-progress-pct">{neuralProgress.percent}%</span>
          </div>
          <div
            className="cw-progress-track"
            role="progressbar"
            aria-label="智能计算主线进度"
            aria-valuenow={neuralProgress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="cw-progress-fill cw-progress-fill-neural"
              style={{ width: `${neuralProgress.percent}%` }}
            />
          </div>
          <div className="cw-card-footer">
            <span className="cw-track-scope cw-mono">N01–N08 · 2层2头因果 Transformer</span>
            <button
              type="button"
              className="cw-btn cw-btn-neural"
              onClick={() => onOpenStage('neural', activeLessons.neural)}
            >
              <span>进入智能主线</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </article>
      </section>

      <section className="cw-stage-section" aria-label="四阶段实验工坊入口">
        <div className="cw-stage-section-header">
          <h2 className="cw-section-heading">四阶段实验工坊与关卡直达</h2>
          <div className="cw-chip-legend" aria-label="关卡状态图例">
            <span className="cw-legend-item">
              <span className="cw-legend-dot" data-state="user" /> 独立通关
            </span>
            <span className="cw-legend-item">
              <span className="cw-legend-dot" data-state="auto" /> 自动通关
            </span>
            <span className="cw-legend-item">
              <span className="cw-legend-dot" data-state="demo" /> 演示参考
            </span>
            <span className="cw-legend-item">
              <span className="cw-legend-dot" data-state="pending" /> 已解锁
            </span>
            <span className="cw-legend-item">
              <span className="cw-legend-dot" data-state="locked" /> 需前置关
            </span>
          </div>
        </div>

        <div className="cw-stage-grid">
          {STAGE_META.map((stage) => {
            const lessons = getStageLessons(stage.id);
            const sandbox = getStageSandbox(stage.id);
            const progress = computeTrackProgress(lessons, completions);
            const isNeural = stage.track === 'neural';

            return (
              <article
                key={stage.id}
                className={`cw-card cw-stage-card ${isNeural ? 'cw-card-neural' : 'cw-card-computing'}`}
                data-stage-card={stage.id}
              >
                <div className="cw-card-header">
                  <div>
                    <span
                      className={`cw-badge cw-mono ${
                        isNeural ? 'cw-badge-neural' : 'cw-badge-computing'
                      }`}
                    >
                      {stage.lessonRange}
                    </span>
                    <h3 className="cw-card-title" style={{ marginTop: '6px' }}>
                      {stage.title}
                    </h3>
                  </div>
                  <span className="cw-badge cw-mono" data-testid={`stage-progress-${stage.id}`}>
                    {progress.completed}/{progress.total} ({progress.percent}%)
                  </span>
                </div>
                <p className="cw-card-desc">{stage.description}</p>
                <div
                  className="cw-progress-track"
                  role="progressbar"
                  aria-label={`${stage.title}进度`}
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
                <div className="cw-lesson-chips">
                  {lessons.map((lesson) => {
                    const unlocked = isLessonUnlocked(lesson, completions, unlockMode);
                    const record = completions[lesson.id];
                    const chipState = record ? record.origin : unlocked ? 'pending' : 'locked';
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        className="cw-chip"
                        data-testid={`lesson-chip-${lesson.id}`}
                        data-state={chipState}
                        data-locked={!unlocked}
                        data-track={stage.track}
                        aria-label={
                          unlocked
                            ? `${lesson.id} ${lesson.title}`
                            : `${lesson.id} ${lesson.title}（未解锁，需先完成 ${lesson.prerequisiteIds.join('、')}）`
                        }
                        title={
                          unlocked
                            ? `${lesson.id} · ${lesson.title}（${lesson.courseRef}）`
                            : `${lesson.id} · ${lesson.title}（需先完成 ${lesson.prerequisiteIds.join('、')}，或切换演示全解锁）`
                        }
                        onClick={() => onOpenStage(stage.id, lesson.id)}
                      >
                        {!unlocked ? <Lock size={10} aria-hidden="true" /> : null}
                        <span>{lesson.id}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="cw-stage-actions">
                  <button
                    type="button"
                    className={`cw-btn ${isNeural ? 'cw-btn-neural' : 'cw-btn-computing'}`}
                    onClick={() => onOpenStage(stage.id, activeLessons[stage.id])}
                  >
                    <span>打开工作台</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="cw-btn"
                    onClick={() => onOpenStage(stage.id, sandbox.id)}
                  >
                    <FlaskConical size={14} aria-hidden="true" />
                    <span>自由沙盒</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <CourseContrastCard
        title="双主线的统一视角：符号逻辑门 vs 可微神经元"
        courseRef="Ch1 × Ch10"
        accent="computing"
        leftTitle="计算系统主线（离散布尔逻辑）"
        leftBody={
          <p>
            L01–L02 用离散与非门严格构造 AND / OR / XOR，进一步叠加触发器、ALU、CS-RISC-16 指令集与 Mini-C 编译器，一切规则由程序员显式编码。
          </p>
        }
        rightTitle="智能计算主线（连续参数与梯度学习）"
        rightBody={
          <p>
            N01–N03 从单个 M-P 神经元实现 AND/OR/NAND 出发，通过隐藏层突破 XOR 线性不可分，再借反向传播与自注意力把规则转化为可学习的张量权重。
          </p>
        }
        takeaway="每道关卡均提供可随时停止的「自动通关」分步演示，演示结束后点击「提交判题」运行真实引擎验证并进入下一关。"
      />
    </div>
  );
}
