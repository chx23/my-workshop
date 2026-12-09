import { ArrowRight, Brain, Cpu, FlaskConical } from 'lucide-react';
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
}

export function TrackHome({
  completions,
  unlockMode,
  activeLessons,
  onOpenStage,
}: TrackHomeProps) {
  const computingProgress = computeTrackProgress(getTrackItems('computing'), completions);
  const neuralProgress = computeTrackProgress(getTrackItems('neural'), completions);
  const overallProgress = computeTrackProgress(ALL_LESSONS, completions);

  return (
    <div className="cw-home">
      <section className="cw-hero">
        <div className="cw-card-header">
          <div>
            <span className="cw-badge cw-badge-computing" style={{ marginBottom: '8px' }}>
              清华大学《计算机科学基础》10240022-90 · 全本地真实仿真
            </span>
            <h1 className="cw-hero-title">CS Workshop — 计算系统与智能计算双主线工坊</h1>
          </div>
          <span className="cw-badge cw-mono">
            总进度 {overallProgress.completed}/{overallProgress.total} ({overallProgress.percent}%) · {ALL_SANDBOXES.length} 沙盒
          </span>
        </div>
        <p className="cw-hero-sub">
          一条主线从 NAND 与非门一路构建到 CS-RISC-16 周期精确 CPU 与 Mini-C 四段可视化编译器；另一条主线从 M-P 神经元与反向传播一路拼装到纯前端 Mini-GPT 自回归推理。全部计算在浏览器本地真实运行。
        </p>
      </section>

      <section className="cw-track-banner-grid" aria-label="双主线进度总览">
        <article className="cw-card cw-card-computing">
          <div className="cw-card-header">
            <div>
              <span className="cw-badge cw-badge-computing">主线一 · Computing Track</span>
              <h2 className="cw-card-title" style={{ marginTop: '6px' }}>
                计算系统：门级 → CS-RISC-16 → Mini-C
              </h2>
            </div>
            <Cpu size={22} color="var(--computing-primary)" />
          </div>
          <p className="cw-card-desc">
            26 关递进里程碑 + 3 个自由沙盒。打通布尔代数、二进制补码溢出、时序电路、统一冯·诺依曼架构、栈帧递归、MMIO 显存与编译原理。
          </p>
          <div className="cw-progress-track" aria-label="计算系统主线进度">
            <div
              className="cw-progress-fill cw-progress-fill-computing"
              style={{ width: `${computingProgress.percent}%` }}
            />
          </div>
          <div className="cw-card-header" style={{ alignItems: 'center' }}>
            <span className="cw-mono" style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>
              已完成 {computingProgress.completed}/{computingProgress.total}（独立 {computingProgress.userCompleted}）
            </span>
            <button
              type="button"
              className="cw-btn cw-btn-computing"
              onClick={() => onOpenStage('logic', activeLessons.logic)}
            >
              <span>进入计算主线</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </article>

        <article className="cw-card cw-card-neural">
          <div className="cw-card-header">
            <div>
              <span className="cw-badge cw-badge-neural">主线二 · Neural Track</span>
              <h2 className="cw-card-title" style={{ marginTop: '6px' }}>
                智能计算：M-P 神经元 → Self-Attention → Mini-GPT
              </h2>
            </div>
            <Brain size={22} color="var(--neural-primary)" />
          </div>
          <p className="cw-card-desc">
            8 关纯前端真实张量与自动微分实验 + 1 个自由实验室。亲手跨越 XOR 线性不可分、观察反向传播梯度流、拆解 QKV 因果自注意力与自回归采样。
          </p>
          <div className="cw-progress-track" aria-label="智能计算主线进度">
            <div
              className="cw-progress-fill cw-progress-fill-neural"
              style={{ width: `${neuralProgress.percent}%` }}
            />
          </div>
          <div className="cw-card-header" style={{ alignItems: 'center' }}>
            <span className="cw-mono" style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>
              已完成 {neuralProgress.completed}/{neuralProgress.total}（独立 {neuralProgress.userCompleted}）
            </span>
            <button
              type="button"
              className="cw-btn cw-btn-neural"
              onClick={() => onOpenStage('neural', activeLessons.neural)}
            >
              <span>进入智能主线</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </article>
      </section>

      <section className="cw-stage-grid" aria-label="四阶段实验工坊入口">
        {STAGE_META.map((stage) => {
          const lessons = getStageLessons(stage.id);
          const sandbox = getStageSandbox(stage.id);
          const progress = computeTrackProgress(lessons, completions);
          const isNeural = stage.track === 'neural';

          return (
            <article
              key={stage.id}
              className={`cw-card ${isNeural ? 'cw-card-neural' : 'cw-card-computing'}`}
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
                <span className="cw-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                  {progress.completed}/{progress.total}
                </span>
              </div>
              <p className="cw-card-desc">{stage.description}</p>
              <div className="cw-progress-track">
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
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      className="cw-chip"
                      disabled={!unlocked}
                      data-state={record ? record.origin : 'pending'}
                      title={`${lesson.id} · ${lesson.title}（${lesson.courseRef}）`}
                      onClick={() => onOpenStage(stage.id, lesson.id)}
                    >
                      {lesson.id}
                    </button>
                  );
                })}
              </div>
              <div className="cw-actions" style={{ marginTop: 'auto', paddingTop: '4px' }}>
                <button
                  type="button"
                  className={`cw-btn ${isNeural ? 'cw-btn-neural' : 'cw-btn-computing'}`}
                  onClick={() => onOpenStage(stage.id, activeLessons[stage.id])}
                >
                  <span>打开工作台</span>
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  className="cw-btn"
                  onClick={() => onOpenStage(stage.id, sandbox.id)}
                >
                  <FlaskConical size={14} />
                  <span>自由沙盒</span>
                </button>
              </div>
            </article>
          );
        })}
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
