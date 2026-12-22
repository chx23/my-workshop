import type { ReactNode } from 'react';
import { ChipPanel } from '../../../platform/ui/kit.tsx';
import './bits.css';

/** Small building blocks shared by every bits-world panel. */

export interface BitTogglesProps {
  readonly pattern: number;
  readonly bits: number;
  readonly onToggle: (bit: number) => void;
  readonly disabled?: boolean;
  /** Field sizes from the left, e.g. [1, 3, 4] for S1E3M4. */
  readonly groups?: readonly number[];
  /** Caption under each bit, leftmost first (defaults to place values). */
  readonly captions?: readonly ReactNode[];
  /** Tone per group, e.g. ['sign', 'exp', 'man']. */
  readonly tones?: readonly string[];
  readonly testId: string;
}

/** A row of chunky bit keys. Bit n−1 is on the left. */
export function BitToggles({ pattern, bits, onToggle, disabled, groups, captions, tones, testId }: BitTogglesProps) {
  const sizes = groups ?? [bits];
  let index = 0;
  return (
    <div className="bk-bits" data-testid={testId}>
      {sizes.map((size, g) => (
        <div className="bk-bits__group" key={g} data-tone={tones?.[g]}>
          {Array.from({ length: size }, () => {
            const pos = index;
            index += 1;
            const bit = bits - 1 - pos;
            const on = ((pattern >> bit) & 1) === 1;
            return (
              <button
                type="button"
                key={bit}
                className="bk-bit"
                data-on={on}
                aria-pressed={on}
                data-testid={`${testId}-${bit}`}
                disabled={disabled}
                onClick={() => onToggle(bit)}
              >
                <span className="sr-only">第 {bit} 位</span>
                <span className="bk-bit__val mono">{on ? 1 : 0}</span>
                <span className="bk-bit__cap mono">{captions ? captions[pos] : 2 ** bit}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export interface RoundItem {
  readonly label: ReactNode;
  /** null = not attempted, true = answered, false = flagged by the last grade. */
  readonly state: 'todo' | 'done' | 'fail';
}

/** Round chooser: one pill per sub-task, with a status dot. */
export function RoundPicker({ rounds, value, onChange, disabled, testId }: { rounds: readonly RoundItem[]; value: number; onChange: (i: number) => void; disabled?: boolean; testId: string }) {
  return (
    <div className="bk-rounds" role="tablist" aria-label="小题" data-testid={testId}>
      {rounds.map((r, i) => (
        <button
          type="button"
          role="tab"
          key={i}
          className="bk-round"
          aria-selected={i === value}
          data-state={r.state}
          data-testid={`${testId}-${i}`}
          disabled={disabled}
          onClick={() => onChange(i)}
        >
          <span className="bk-round__dot" aria-hidden />
          {r.label}
        </button>
      ))}
    </div>
  );
}

/** The strip under a scene that already shows everything: exact values and keyboard access, no title. */
export function BitsStrip({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <ChipPanel className="bk-strip" aria-label={label} data-testid={testId} bodyClassName="bk-dock__body">
      {children}
    </ChipPanel>
  );
}

/** The standard bits-world dock: one glass strip with a title row and free content. */
export function BitsDock({ title, actions, children, testId }: { title: ReactNode; actions?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <ChipPanel className="bk-dock" title={title} actions={actions} data-testid={testId} bodyClassName="bk-dock__body">
      {children}
    </ChipPanel>
  );
}

/** A labelled read-out, e.g. 十进制 85. */
export function Readout({ label, children, tone, testId }: { label: ReactNode; children: ReactNode; tone?: 'gold' | 'cyan' | 'coral' | 'green' | 'dim'; testId?: string }) {
  return (
    <div className="bk-readout" data-tone={tone}>
      <span className="bk-readout__label">{label}</span>
      <span className="bk-readout__value mono" data-testid={testId}>
        {children}
      </span>
    </div>
  );
}
