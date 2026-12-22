/** The word mark 「像素之下」, drawn: square-cut strokes on a grid of 452 × 104. Open terminals echo the signal paths. */
export const MARK = { w: 452, h: 104 } as const;
export const STROKES: readonly { readonly x: number; readonly width: number; readonly d: readonly string[] }[] = [
  {
    x: 1,
    width: 8.2,
    d: [
      'M25 5 15 27 2 44 M16 29V99 M52 5 41 19 27 30 M44 14H79L65 30 M32 50V31H92V50H32 M62 32V49L42 60 25 65',
      'M54 54 65 66V91L61 95H46 M62 63 43 75 26 80 M65 76 46 89 28 95 M95 57 77 68 M72 53 81 76 98 94',
    ],
  },
  { x: 116, width: 8.2, d: ['M5 15H95 M12 29H88 M2 43H98 M50 3V42 M47 43 25 59H59 M71 48 39 74 M6 75 88 71 M77 59 96 80 M50 73V94L47 97H35 M30 82 7 96 M69 81 92 96'] },
  { x: 235, width: 10, d: ['M40 6 59 22 M6 33H88L35 79 M2 97 24 77 50 92H99'] },
  { x: 351, width: 10, d: ['M1 14H99 M43 15V99 M54 40 93 66'] },
];
/** The end of the last stroke, where the one gold pixel comes to rest. */
export const LAST = { x: 351 + 90, y: 64 } as const;
