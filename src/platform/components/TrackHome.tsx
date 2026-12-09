import { ArrowRight, Brain, Cpu, FlaskConical, Lock, Sparkles, Unlock } from 'lucide-react';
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
              <Sparkles size={12} aria-hidden="true" />
            </span>
            <p className="cw-demo-banner-text">
              当前已解锁全部 {ALL_LESSONS.length} 关与 {ALL_SANDBOXES.length}{' '}
              个自由沙盒，并开放「载入官方参考解」用于课堂演示与复习；参考方案验算记为演示参考，不会覆盖个人独立通关证明。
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
            <span className="cw-badge cw-badge-computing">
              清华大学《计算机科学基础》10240022-90 · 全本地真实仿真
            </span>
            <h1 className="cw-hero-title">CS Workshop — 计算系统与智能计算双主线工坊</h1>
            <p className="cw-hero-sub">
              一条主线从 NAND 与非门一路构建到 CS-RISC-16 周期精确 CPU 与 Mini-C 四段可视化编译器；另一条主线从 M-P 神经元与反向传播一路拼装到纯前端 Mini-GPT 自回归推理。全部计算在浏览器本地真实运行。
            </p>
          </div>

          <aside className="cw-hero-metrics" aria-label="全站学习进度统计">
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
            <div className="cw-hero-metric-breakdown cw-mono">
              <span>独立通关 {overallProgress.userCompleted}</span>
              <span>演示参考 {overallProgress.demoCompleted}</span>
              <span>自由沙盒 {ALL_SANDBOXES.length}</span>
            </div>
          </aside>
        </div>
      </section>

      <section className="cw-track-banner-grid" aria-label="双主线进度总览">
        <article className="cw-card cw-card-computing cw-track-card" data-testid="track-card-computing">
          <div className="cw-card-header">
            <div>
              <span className="cw-badge cw-badge-computing">主线一 · Computing Track</span>
              <h2 className="cw-card-title" style={{ marginTop: '6px' }}>
                计算系统：门级 → CS-RISC-16 → Mini-C
              </h2>
            </div>
            <span className="cw-track-icon cw-track-icon-computing" aria-hidden="true">
              <Cpu size={20} />
            </span>
          </div>
          <p className="cw-card-desc">
            26 关递进里程碑 + 3 个自由沙盒。打通布尔代数、二进制补码溢出、时序电路、统一冯·诺依曼架构、栈帧递归、MMIO 显存与编译原理。
          </p>
          <div className="cw-progress-meta">
            <span className="cw-mono">
              已完成 {computingProgress.completed}/{computingProgress.total}（独立{' '}
              {computingProgress.userCompleted}）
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
            <span className="cw-badge cw-badge-computing-secondary">翡翠绿 · 钢蓝信号通路</span>
            <button
              type="button"
              className="cw-btn cw-btn-computing"
              onClick={() => onOpenStage('logic', activeLessons.logic)}
            >
              <span>进入计算主线</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </article>

        <article className="cw-card cw-card-neural cw-track-card" data-testid="track-card-neural">
          <div className="cw-card-header">
            <div>
              <span className="cw-badge cw-badge-neural">主线二 · Neural Track</span>
              <h2 className="cw-card-title" style={{ marginTop: '6px' }}>
                智能计算：M-P 神经元 → Self-Attention → Mini-GPT
              </h2>
            </div>
            <span className="cw-track-icon cw-track-icon-neural" aria-hidden="true">
              <Brain size={20} />
            </span>
          </div>
          <p className="cw-card-desc">
            8 关纯前端真实张量与自动微分实验 + 1 个自由实验室。亲手跨越 XOR 线性不可分、观察反向传播梯度流、拆解 QKV 因果自注意力与自回归采样。
          </p>
          <div className="cw-progress-meta">
            <span className="cw-mono">
              已完成 {neuralProgress.completed}/{neuralProgress.total}（独立{' '}
              {neuralProgress.userCompleted}）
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
            <span className="cw-badge cw-badge-neural-secondary">神经琥珀 · 深靛蓝注意力弧</span>
            <button
              type="button"
              className="cw-btn cw-btn-neural"
              onClick={() => onOpenStage('neural', activeLessons.neural)}
            >
              <span>进入智能主线</span>
              <ArrowRight size={15} aria-hidden="true" />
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
                    <span className={`cw-badge ${isNeural ? 'cw-badge-neural' : 'cw-badge-computing'}`}>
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
                <div className="cw-actions" style={{ marginTop: 'auto', paddingTop: '6px' }}>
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
        courseRef="Ch1 × Ch10 跨章对照"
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
        takeaway="提示：顶栏可随时切换「演示全解锁模式」用于课堂演示或复习直达任意关卡，不影响个人独立通关记录。"
      />
    </div>
  );
}
