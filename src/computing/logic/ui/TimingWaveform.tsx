import type { Port, Signal, SimulationFrame } from '../../../worlds/logic/engine/contracts.ts';

export function TimingWaveform({
  frames,
  inputs,
  outputs,
}: {
  frames: SimulationFrame[];
  inputs: readonly Port[];
  outputs: readonly Port[];
}) {
  if (!frames.length) {
    return (
      <p className="cw-card-desc" style={{ margin: '6px 0' }}>
        改变输入信号或点击“时钟单步”，即可在此观察各信号随周期推进的实时波形。
      </p>
    );
  }

  const rows = [
    ...inputs.map((port) => ({ ...port, direction: 'input' as const })),
    ...outputs.map((port) => ({ ...port, direction: 'output' as const })),
  ];
  const cellW = 50;
  const rowH = 24;
  const width = Math.max(frames.length * cellW, 240);
  const height = (rows.length + 1) * rowH;

  const valueAt = (row: (typeof rows)[number], index: number): Signal | undefined =>
    row.direction === 'input' ? frames[index].inputs[row.id] : frames[index].outputs[row.id];

  return (
    <div className="lw-waveform" aria-label="时序波形视图" data-testid="timing-waveform">
      <div className="lw-waveform-labels">
        <div>
          <strong>沿/周期</strong>
        </div>
        {rows.map((row) => (
          <div key={`${row.direction}-${row.id}`}>
            <strong>{row.label}</strong>
            <span style={{ color: 'var(--ink-muted)' }}>{row.bits}b</span>
          </div>
        ))}
      </div>
      <div className="lw-waveform-scroll">
        <svg width={width} height={height} role="img" aria-label="数字电路时序波形">
          {frames.map((frame, index) => (
            <g key={index}>
              <line
                x1={index * cellW}
                x2={index * cellW}
                y1={rowH - 2}
                y2={height}
                className={frame.tick ? 'lw-wf-edge' : 'lw-wf-obs'}
              />
              <text x={index * cellW + cellW / 2} y={16} textAnchor="middle" className="lw-wf-text">
                {frame.tick ? '↑' : '·'}C{frame.cycle}
              </text>
            </g>
          ))}

          {rows.map((row, rowIndex) => (
            <g key={`${row.direction}-${row.id}`}>
              {frames.map((_frame, index) => {
                const sig = valueAt(row, index);
                const x = index * cellW;
                const y = (rowIndex + 1) * rowH;
                if (row.bits === 1 && typeof sig === 'number') {
                  const highY = 5;
                  const lowY = 19;
                  const curY = sig === 1 ? highY : lowY;
                  const prevSig = index > 0 ? valueAt(row, index - 1) : sig;
                  const prevY = prevSig === 1 ? highY : lowY;
                  return (
                    <path
                      key={index}
                      d={`M${x},${y + prevY} V${y + curY} H${x + cellW}`}
                      className="lw-wf-bit"
                    />
                  );
                }
                const label =
                  sig === undefined
                    ? 'X'
                    : row.bits === 16 && typeof sig === 'number'
                      ? sig.toString(16).toUpperCase().padStart(4, '0')
                      : String(sig);
                return (
                  <g key={index}>
                    <rect
                      x={x + 2}
                      y={y + 3}
                      width={cellW - 4}
                      height={18}
                      rx={3}
                      className={typeof sig === 'string' || sig === undefined ? 'lw-wf-unknown' : 'lw-wf-bus'}
                    />
                    <text x={x + cellW / 2} y={y + 15} textAnchor="middle" className="lw-wf-text">
                      {label}
                    </text>
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
