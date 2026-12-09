import type { ReactNode } from 'react';
import type { TrackId } from '../contracts.ts';

export interface CourseContrastCardProps {
  readonly title: string;
  readonly courseRef: string;
  readonly accent?: TrackId;
  readonly leftTitle: string;
  readonly leftBody: ReactNode;
  readonly rightTitle: string;
  readonly rightBody: ReactNode;
  readonly takeaway?: ReactNode;
}

export function CourseContrastCard({
  title,
  courseRef,
  accent = 'computing',
  leftTitle,
  leftBody,
  rightTitle,
  rightBody,
  takeaway,
}: CourseContrastCardProps) {
  return (
    <section
      className="cw-contrast-card"
      data-accent={accent}
      aria-label={`课程对照：${title}`}
    >
      <div className="cw-card-header cw-contrast-header">
        <h3 className="cw-contrast-title">{title}</h3>
        <span
          className={`cw-badge cw-mono ${
            accent === 'neural' ? 'cw-badge-neural' : 'cw-badge-computing'
          }`}
        >
          {courseRef}
        </span>
      </div>
      <div className="cw-contrast-grid">
        <div className="cw-contrast-col">
          <h4>{leftTitle}</h4>
          <div className="cw-contrast-body">{leftBody}</div>
        </div>
        <div className="cw-contrast-col">
          <h4>{rightTitle}</h4>
          <div className="cw-contrast-body">{rightBody}</div>
        </div>
      </div>
      {takeaway ? <div className="cw-contrast-takeaway">{takeaway}</div> : null}
    </section>
  );
}
