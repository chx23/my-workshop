/** Square-cut strokes on a 100-unit grid. Open terminals echo the signal paths. */
export function Title() {
  return (
    <h1 className="film-title">
      <span className="sr-only">像素之下</span>
      <svg viewBox="0 0 452 104" fill="none" stroke="currentColor" strokeWidth="8.2" strokeLinejoin="bevel" aria-hidden>
        <g transform="translate(1,0)">
          <path d="M25 5 15 27 2 44 M16 29V99 M52 5 41 19 27 30 M44 14H79L65 30 M32 50V31H92V50H32 M62 32V49L42 60 25 65" />
          <path d="M54 54 65 66V91L61 95H46 M62 63 43 75 26 80 M65 76 46 89 28 95 M95 57 77 68 M72 53 81 76 98 94" />
        </g>
        <g transform="translate(116,0)">
          <path d="M5 15H95 M12 29H88 M2 43H98 M50 3V42 M47 43 25 59H59 M71 48 39 74 M6 75 88 71 M77 59 96 80 M50 73V94L47 97H35 M30 82 7 96 M69 81 92 96" />
        </g>
        <g transform="translate(235,0)">
          <path d="M40 6 59 22 M6 33H88L35 79 M2 97 24 77 50 92H99" strokeWidth="10" />
        </g>
        <g transform="translate(351,0)">
          <path d="M1 14H99 M43 15V99 M54 40 93 66" strokeWidth="10" />
        </g>
        <path d="M326 32h8 M435 91h9" stroke="var(--gold)" strokeWidth="8" />
      </svg>
    </h1>
  );
}
