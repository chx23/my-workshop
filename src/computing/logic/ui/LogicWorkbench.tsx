import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import { isLessonUnlocked, type TrackWorkbenchProps } from '../../../platform/contracts.ts';

export function LogicWorkbench({
  lessons,
  activeLessonId,
  onSelectLesson,
  unlockMode,
  completions,
}: TrackWorkbenchProps) {
  const activeLesson = lessons.find((item) => item.id === activeLessonId) ?? lessons[0];

  return (
    <div className="cw-workbench" data-workbench="logic">
      <aside className="cw-pane" aria-label="门级电路关卡列表">
        <span className="cw-badge cw-badge-computing">Computing · Stage 1</span>
        <h2 className="cw-card-title">真门级里程碑（14 关 + 沙盒）</h2>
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
            Stage 0 挂载桩已就绪：Wave 1 `author-logic` 将在此挂载 DigitalJS + 编译型网表求值器、Web Worker 判题与诊断画布。
          </p>
        </div>
      </section>

      <aside className="cw-pane cw-pane-right">
        <CourseContrastCard
          title="Carry vs 有符号溢出 V"
          courseRef="Ch1 p42–44"
          accent="computing"
          leftTitle="无符号进位 Carry (C)"
          leftBody={<p>反映最高位向外产生的无符号进位或借位，例如 8 位无符号 255 + 1 = 0 (C=1)。</p>}
          rightTitle="有符号补码溢出 V"
          rightBody={<p>同号相加得到异号结果时 V=1，例如 8 位补码 127 + 1 = -128 (C=0, V=1)。</p>}
        />
      </aside>
    </div>
  );
}
