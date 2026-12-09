import type { ReactNode } from 'react';
import type { TrackId, WorkbenchKind } from '../contracts.ts';

export interface WorkbenchLayoutProps {
  readonly dataWorkbench: WorkbenchKind;
  readonly track?: TrackId;
  readonly left: ReactNode;
  readonly center: ReactNode;
  readonly right: ReactNode;
  readonly className?: string;
}

/**
 * Standardized 3-column Zero-Scroll Desktop Cockpit shell (DESIGN.md v2):
 * Desktop >= 1200px: locked 100dvh cockpit with 232px left rail | minmax(0, 1fr) center hero | 320px right inspector.
 * Collapses cleanly below 1200px to single-column auto-height flow with zero horizontal overflow.
 */
export function WorkbenchLayout({
  dataWorkbench,
  track,
  left,
  center,
  right,
  className,
}: WorkbenchLayoutProps) {
  const resolvedTrack: TrackId = track ?? (dataWorkbench === 'neural' ? 'neural' : 'computing');

  return (
    <div
      className={`cw-wb-layout${className ? ` ${className}` : ''}`}
      data-workbench={dataWorkbench}
      data-track={resolvedTrack}
    >
      <aside className="cw-wb-left" aria-label="关卡导航与工具栏">
        {left}
      </aside>
      <section className="cw-wb-center">{center}</section>
      <aside className="cw-wb-right" aria-label="观测诊断与课程对照">
        {right}
      </aside>
    </div>
  );
}
