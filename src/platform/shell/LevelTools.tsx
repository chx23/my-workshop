import { useRef } from 'react';
import { useStageCamera } from '../three/Stage.tsx';
import type { StageProps } from '../three/Stage.tsx';

export function LevelTools({
  camera,
  collapsed,
  onToggle,
  workspace,
  editor,
  onIntro,
}: {
  camera: StageProps['camera'];
  collapsed: boolean;
  onToggle: () => void;
  /** Plays the opening again, in lessons that have one. */
  onIntro?: () => void;
  workspace: boolean;
  /** The button that opens and folds the workspace, in lessons that can do without it. */
  editor?: { readonly name: string; readonly open: boolean; readonly toggle: () => void };
}) {
  const slider = useRef<HTMLDivElement>(null);
  const resize = (left: number) => {
    const page = slider.current!.closest('main')!;
    const width = Math.min(54, Math.max(30, (left / page.clientWidth) * 100));
    page.style.setProperty('--dock-w', width + '%');
    slider.current!.setAttribute('aria-valuenow', String(Math.round(width)));
  };
  return (
    <>
      <div className="level-tools" role="group" aria-label="观察选项">
        <button
          type="button"
          className="instrument-button"
          aria-label="恢复默认视角"
          title="恢复默认视角"
          onClick={() => useStageCamera.getState().focus(camera.position, camera.target)}
        >
          <svg viewBox="0 0 20 20" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M2 7V2h5m6 0h5v5m0 6v5h-5m-6 0H2v-5" />
            <circle cx="10" cy="10" r="3" />
          </svg>
        </button>
        {onIntro ? (
          <button type="button" className="instrument-button" aria-label="观看开场讲解" title="观看开场讲解" data-testid="play-intro" onClick={onIntro}>
            <svg viewBox="0 0 20 20" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M6 3.5v13l10-6.5z" /></svg>
          </button>
        ) : null}
        {editor ? (
          <button type="button" className="instrument-button" data-guide="level-editor" data-testid="editor-toggle" aria-expanded={editor.open} aria-controls="workspace" title={`${editor.name}：和三维里是同一份，也可以全用键盘操作`} onClick={editor.toggle}>
            {editor.open ? `收起${editor.name}` : editor.name}
          </button>
        ) : null}
        <button type="button" className="instrument-button" aria-expanded={!collapsed} aria-controls="task-panel" onClick={onToggle}>
          {collapsed ? '展开任务' : '收起任务'}
        </button>
      </div>
      {workspace && editor?.open !== false && (
        <div
          tabIndex={0}
          ref={slider}
          className="dock-divider"
          role="separator"
          aria-label="调整工作区宽度"
          aria-orientation="vertical"
          aria-valuenow={38}
          aria-valuemin={30}
          aria-valuemax={54}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(e.clientX);
          }}
          onDoubleClick={() => resize(window.innerWidth * 0.38)}
          onKeyDown={(e) => {
            const left = e.currentTarget.getBoundingClientRect().x + 11;
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              resize(left + (e.key === 'ArrowLeft' ? -32 : 32));
            }
          }}
        />
      )}
    </>
  );
}
