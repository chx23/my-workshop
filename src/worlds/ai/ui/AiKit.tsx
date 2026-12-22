import type { ReactNode } from 'react';
import { ChipPanel } from '../../../platform/ui/kit.tsx';
import './ai.css';

/** Small building blocks shared by every ai-world panel. */

export interface RoundItem {
  readonly label: ReactNode;
  readonly state: 'todo' | 'done' | 'fail';
}

/** Round chooser: one pill per sub-task, with a status dot. */
export function RoundPicker({ rounds, value, onChange, disabled, testId }: { rounds: readonly RoundItem[]; value: number; onChange: (i: number) => void; disabled?: boolean; testId: string }) {
  return (
    <div className="ak-rounds" role="tablist" aria-label="小题" data-testid={testId}>
      {rounds.map((r, i) => (
        <button
          type="button"
          role="tab"
          key={i}
          className="ak-round"
          aria-selected={i === value}
          data-state={r.state}
          data-testid={`${testId}-${i}`}
          disabled={disabled}
          onClick={() => onChange(i)}
        >
          <span className="ak-round__dot" aria-hidden />
          {r.label}
        </button>
      ))}
    </div>
  );
}

/** The standard ai-world dock: one glass strip with a title row and free content. */
export function AiDock({ title, actions, children, testId }: { title: ReactNode; actions?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <ChipPanel className="ak-dock" title={title} actions={actions} data-testid={testId} bodyClassName="ak-dock__body">
      {children}
    </ChipPanel>
  );
}

/** A slim strip for chapters whose room carries the controls: the same actions, from the keyboard. */
export function AiStrip({ label, children, testId = 'ai-panel' }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <ChipPanel className="ak-strip" aria-label={label} data-testid={testId} bodyClassName="ak-dock__body">
      {children}
    </ChipPanel>
  );
}

export function Readout({ label, children, tone, testId }: { label: ReactNode; children: ReactNode; tone?: 'gold' | 'cyan' | 'coral' | 'green' | 'dim' | 'pink'; testId?: string }) {
  return (
    <div className="ak-readout" data-tone={tone}>
      <span className="ak-readout__label">{label}</span>
      <span className="ak-readout__value mono" data-testid={testId}>
        {children}
      </span>
    </div>
  );
}

/** Option buttons that look like the platform Segmented control but can be disabled. */
export function Choice<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
  label,
  testId,
}: {
  value: T | null;
  options: readonly { readonly value: T; readonly label: ReactNode; readonly tone?: 'good' | 'bad' }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
  testId: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label} data-testid={testId}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className="seg__opt"
          aria-pressed={o.value === value}
          data-tone={o.tone}
          data-testid={`${testId}-${o.value}`}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
