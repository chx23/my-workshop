import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import { isLessonUnlocked, type TrackWorkbenchProps } from '../../../platform/contracts.ts';

export function RiscWorkbench({
  lessons,
  activeLessonId,
  onSelectLesson,
  unlockMode,
  completions,
}: TrackWorkbenchProps) {
  const activeLesson = lessons.find((item) => item.id === activeLessonId) ?? lessons[0];

  return (
    <div className="cw-workbench" data-workbench="risc">
      <aside className="cw-pane" aria-label="CS-RISC-16 关卡列表">
        <span className="cw-badge cw-badge-computing">Computing · Stage 2</span>
        <h2 className="cw-card-title">CS-RISC-16 微架构与汇编</h2>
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
                data-track="computing"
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
        <div className="cw-card cw-card-computing">
          <div className="cw-card-header">
            <div>
              <span className="cw-badge cw-badge-computing cw-mono">{activeLesson?.id}</span>
              <h1 className="cw-card-title" style={{ marginTop: '6px' }}>
                {activeLesson?.title}
              </h1>
            </div>
            <span className="cw-badge">{activeLesson?.courseRef}</span>
          </div>
          <p className="cw-card-desc">{activeLesson?.subtitle}</p>
          <p className="cw-card-desc">
            Stage 0 挂载桩已就绪：Wave 1 `author-cpu` 将在此挂载 CS-RISC-16 周期精确数据通路、汇编器、栈帧观测与 16×16 MMIO 像素显存。
          </p>
        </div>
      </section>

      <aside className="cw-pane cw-pane-right">
        <CourseContrastCard
          title="统一冯·诺依曼 4096 字映射"
          courseRef="Ch2 / Appendix C"
          accent="computing"
          leftTitle="代码 / 数据 / 栈"
          leftBody={<p className="cw-mono">0x000–0x5FF Code · 0x600–0x9FF Data · 0xA00–0xDFF Stack (SP=0xDFF)</p>}
          rightTitle="MMIO 外设端口"
          rightBody={<p className="cw-mono">0xE00 OutNum · 0xE01 OutChar · 0xE02 In · 0xF00–0xFFF 16×16 显存</p>}
        />
      </aside>
    </div>
  );
}
