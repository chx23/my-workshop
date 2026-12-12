import type { ReactNode } from 'react';

const values = Array.from({ length: 16 }, (_, n) => <option key={n} value={n}>{n}</option>);

/** Keyboard equivalent of picking a cell in the 16 × 16 memory-mapped display. */
export function PixelCoordinates({ index, onPick, disabled, children }: {
  index: number | null;
  onPick: (index: number) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const x = (index ?? 0) % 16, y = (index ?? 0) >> 4;
  return (
    <div className="field" role="group" aria-label="定位像素" style={{ minWidth: 0 }}>
      <div className="row mono" style={{ flexWrap: 'wrap' }}>
        {(['x', 'y'] as const).map(axis => (
          <label key={axis}>
            {axis.toUpperCase()}{' '}
            <select
              aria-label={axis === 'x' ? '像素横坐标' : '像素纵坐标'}
              data-testid={'pixel-' + axis}
              disabled={disabled}
              value={index === null ? '' : axis === 'x' ? x : y}
              onChange={e => {
                const value = Number(e.target.value);
                onPick(axis === 'x' ? 16 * y + value : 16 * value + x);
              }}
            >
              <option value="" disabled>–</option>
              {values}
            </select>
          </label>
        ))}
        {index !== null && <strong style={{ color: 'var(--cyan)' }}>0x{(0xf00 + index).toString(16).toUpperCase()}</strong>}
      </div>
      {children}
    </div>
  );
}
