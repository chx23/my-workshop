import { prettySymbol, type Production } from '../engine/grammar.ts';

const ROW_H = 34;
const BOX_H = 22;
const GAP = 14;
const RAIL = 22;

function boxWidth(sym: string): number {
  return 16 + [...sym].length * 7.4;
}

/**
 * Railroad diagram of one non-terminal: every alternative is a track from left to right;
 * rectangles are non-terminals, rounded boxes are terminals (the course's syntax diagram).
 */
export function SyntaxDiagram({ name, alts, nonterminals }: { name: string; alts: readonly Production[]; nonterminals: ReadonlySet<string> }) {
  if (alts.length === 0) {
    return (
      <figure className="mc-rr">
        <figcaption className="mc-rr__name">{name}</figcaption>
        <p className="mc-empty">还没有任何规则，{name} 什么也推不出来。</p>
      </figure>
    );
  }
  const rows = alts.map((p) => {
    let x = RAIL + 10;
    const boxes = p.rhs.map((sym) => {
      const w = boxWidth(prettySymbol(sym));
      const b = { sym, x, w, nt: nonterminals.has(sym) };
      x += w + GAP;
      return b;
    });
    return { id: p.id, boxes, end: x - GAP };
  });
  const inner = Math.max(...rows.map((r) => r.end));
  const width = inner + RAIL + 10;
  const height = rows.length * ROW_H + 6;
  const y0 = ROW_H / 2 + 2;
  return (
    <figure className="mc-rr">
      <figcaption className="mc-rr__name">{name}</figcaption>
      <svg className="mc-rr__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${name} 的语法图`}>
        {rows.map((r, i) => {
          const y = y0 + i * ROW_H;
          const curveIn = i === 0 ? `M0 ${y0} H${RAIL + 10}` : `M0 ${y0} H8 Q${RAIL} ${y0} ${RAIL} ${y0 + 10} V${y - 10} Q${RAIL} ${y} ${RAIL + 10} ${y}`;
          const curveOut =
            i === 0 ? `M${r.end} ${y} H${width}` : `M${r.end} ${y} H${inner + 2} Q${inner + 12} ${y} ${inner + 12} ${y - 10} V${y0 + 10} Q${inner + 12} ${y0} ${inner + 20} ${y0} H${width}`;
          return (
            <g key={r.id}>
              <path className="mc-rr__rail" d={curveIn} />
              <path className="mc-rr__rail" d={curveOut} />
              {r.boxes.map((b, k) => (
                <g key={k}>
                  {k > 0 ? <path className="mc-rr__rail" d={`M${r.boxes[k - 1].x + r.boxes[k - 1].w} ${y} H${b.x}`} /> : null}
                  <rect className={b.nt ? 'mc-rr__nt' : 'mc-rr__t'} x={b.x} y={y - BOX_H / 2} width={b.w} height={BOX_H} rx={b.nt ? 3 : BOX_H / 2} />
                  <text className={b.nt ? 'mc-rr__ntext' : 'mc-rr__ttext'} x={b.x + b.w / 2} y={y + 4} textAnchor="middle">
                    {prettySymbol(b.sym)}
                  </text>
                </g>
              ))}
              {r.boxes.length === 0 ? <path className="mc-rr__rail" d={`M${RAIL + 10} ${y} H${inner}`} /> : null}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
