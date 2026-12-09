import { CourseContrastCard } from '../../platform/components/CourseContrastCard.tsx';
import { isLessonUnlocked, type TrackWorkbenchProps } from '../../platform/contracts.ts';

export function NeuralWorkbench({
  lessons,
  activeLessonId,
  onSelectLesson,
  unlockMode,
  completions,
}: TrackWorkbenchProps) {
  const activeLesson = lessons.find((item) => item.id === activeLessonId) ?? lessons[0];

  return (
    <div className="cw-workbench" data-workbench="neural">
      <aside className="cw-pane" aria-label="智能计算关卡列表">
        <span className="cw-badge cw-badge-neural">Neural Track · 8 关 + 沙盒</span>
        <h2 className="cw-card-title">从神经元到 Mini-GPT</h2>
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
                data-active={lesson.id === activeLesson?.id}
                data-track="neural"
                onClick={() => onSelectLesson(lesson.id)}
              >
                <span>
                  <strong className="cw-mono">{lesson.id}</strong> {lesson.title}
                </span>
                {rec ? (
                  <span className={`cw-badge ${rec.origin === 'user' ? 'cw-badge-success' : 'cw-badge-warning'}`}>
                    {rec.origin === 'user' ? '已通' : '演示'}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </aside>

      <section className="cw-canvas-pane cw-dot-grid">
        <div className="cw-card cw-card-neural">
          <div className="cw-card-header">
            <div>
              <span className="cw-badge cw-badge-neural cw-mono">{activeLesson?.id}</span>
              <h1 className="cw-card-title" style={{ marginTop: '6px' }}>
                {activeLesson?.title}
              </h1>
            </div>
            <span className="cw-badge">{activeLesson?.courseRef}</span>
          </div>
          <p className="cw-card-desc">{activeLesson?.subtitle}</p>
          <p className="cw-card-desc">
            Stage 0 挂载桩已就绪：Wave 1 `author-neural` 将在此挂载纯前端张量、自动微分梯度流、QKV 自注意力与 2 层 2 头 Mini-GPT 推理实验室。
          </p>
        </div>
      </section>

      <aside className="cw-pane cw-pane-right">
        <CourseContrastCard
          title="单层感知机 vs 深度残差注意力"
          courseRef="Ch10 深度学习"
          accent="neural"
          leftTitle="线性超平面（M-P 神经元）"
          leftBody={<p>单条直线可完美分割 AND / OR / NAND，但无法分割二维平面上的 XOR。</p>}
          rightTitle="MLP → Residual + Self-Attention"
          rightBody={<p>非线性隐藏层弯曲特征空间，残差旁路与因果自注意力支撑现代大语言模型推理。</p>}
        />
      </aside>
    </div>
  );
}
