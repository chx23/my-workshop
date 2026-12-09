import { STAGE_META } from '../catalog.ts';
import type { WorkbenchKind } from '../contracts.ts';

export interface WorkbenchFallbackProps {
  readonly stage: WorkbenchKind;
}

export function WorkbenchFallback({ stage }: WorkbenchFallbackProps) {
  const meta = STAGE_META.find((item) => item.id === stage);
  const track = meta?.track ?? (stage === 'neural' ? 'neural' : 'computing');

  return (
    <div
      className="cw-loading-shell cw-dot-grid"
      data-track={track}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className={`cw-loading-card ${track === 'neural' ? 'cw-card-neural' : 'cw-card-computing'}`}>
        <div className="cw-loading-spinner" data-track={track} aria-hidden="true" />
        <div className="cw-loading-copy">
          <span className={`cw-badge ${track === 'neural' ? 'cw-badge-neural' : 'cw-badge-computing'}`}>
            {meta?.lessonRange ?? stage}
          </span>
          <h2 className="cw-card-title">正在载入 {meta?.title ?? '实验工作台'}…</h2>
          <p className="cw-card-desc">
            正在按需加载本地仿真引擎与可视化模块，首次进入后会由浏览器缓存加速。
          </p>
        </div>
      </div>
    </div>
  );
}
