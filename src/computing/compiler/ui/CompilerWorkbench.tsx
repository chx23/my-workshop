import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import { isLessonUnlocked, type TrackWorkbenchProps } from '../../../platform/contracts.ts';

export function CompilerWorkbench({
  lessons,
  activeLessonId,
  onSelectLesson,
  unlockMode,
  completions,
}: TrackWorkbenchProps) {
  const activeLesson = lessons.find((item) => item.id === activeLessonId) ?? lessons[0];

  return (
    <div className="cw-workbench" data-workbench="compiler">
      <aside className="cw-pane" aria-label="Mini-C 编译器关卡列表">
        <span className="cw-badge cw-badge-computing">Computing · Stage 3</span>
        <h2 className="cw-card-title">Mini-C 四段可视化编译器</h2>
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
            Stage 0 挂载桩已就绪：Wave 2 `author-compiler` 将在此挂载 Mini-C 词法、交互式解析树 AST、CS-RISC-16 代码生成与实时调用栈帧面板。
          </p>
        </div>
      </section>

      <aside className="cw-pane cw-pane-right">
        <CourseContrastCard
          title="值传递 vs 引用传递"
          courseRef="Ch5 p51–60"
          accent="computing"
          leftTitle="按值传递（int x）"
          leftBody={<p>调用方复制实参数值压入栈帧，被调函数修改形参仅影响自身栈槽。</p>}
          rightTitle="按引用传递（ref int x）"
          rightBody={<p>调用方传入变量地址 &amp;var，函数内经 LDR/STR 间接读写调用方原始内存槽。</p>}
        />
      </aside>
    </div>
  );
}
