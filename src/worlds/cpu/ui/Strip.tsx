import type { ReactNode } from 'react';
import { ChipPanel } from '../../../platform/ui/kit.tsx';
import './cpu.css';

/** The thin strip under a machine that already shows everything: exact values and keyboard access. */
export function Strip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ChipPanel className="cs-strip" aria-label={label} data-testid="cpu-panel" bodyClassName="cs-strip__body">
      {children}
    </ChipPanel>
  );
}

export interface PickItem {
  readonly label: ReactNode;
  readonly state?: 'todo' | 'done' | 'fail';
  readonly testId: string;
}

/** One pill per question, with a lamp. */
export function Picks({ items, value, label, disabled, onChange }: { items: readonly PickItem[]; value: number; label: string; disabled?: boolean; onChange: (i: number) => void }) {
  return (
    <div className="cs-picks" role="tablist" aria-label={label}>
      {items.map((it, i) => (
        <button key={it.testId} type="button" role="tab" className="cs-pick" aria-selected={i === value} data-state={it.state ?? 'todo'} data-testid={it.testId} disabled={disabled} onClick={() => onChange(i)}>
          <span className="cs-pick__dot" aria-hidden />
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Readout({ label, tone = 'plain', testId, children }: { label: string; tone?: 'plain' | 'gold' | 'good' | 'bad'; testId?: string; children: ReactNode }) {
  return (
    <span className="cs-read" data-tone={tone}>
      <span className="cs-read__label">{label}</span>
      <span className="cs-read__value mono" data-testid={testId}>
        {children}
      </span>
    </span>
  );
}
