import { LAST, MARK, STROKES } from './strokes.ts';

/** The word mark on a flat page. In the hall it hangs in the air, one cube a pixel (exhibits/Letters.tsx). */
export function Title() {
  return (
    <h1 className="film-title">
      <span className="sr-only">像素之下</span>
      <svg viewBox={`0 0 ${MARK.w} ${MARK.h}`} fill="none" stroke="currentColor" strokeLinejoin="bevel" aria-hidden>
        {STROKES.map((s) => (
          <g key={s.x} transform={`translate(${s.x},0)`} strokeWidth={s.width}>
            {s.d.map((d) => <path key={d} d={d} />)}
          </g>
        ))}
        <rect x={LAST.x - 5} y={LAST.y - 5} width={10} height={10} fill="var(--gold)" stroke="none" />
      </svg>
    </h1>
  );
}
