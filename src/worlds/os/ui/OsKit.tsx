import type { ReactNode } from 'react';
import { ChipPanel } from '../../../platform/ui/kit.tsx';
import './os.css';

/** Small building blocks shared by every os-world panel. */

export interface RoundItem {
  readonly label: ReactNode;
  readonly state: 'todo' | 'done' | 'fail';
}

/** `order` lists the round numbers in reading order when it is not simply 0, 1, 2. */
export function RoundPicker({ rounds, order = rounds.map((_, i) => i), value, onChange, disabled, testId }: { rounds: readonly RoundItem[]; order?: readonly number[]; value: number; onChange: (i: number) => void; disabled?: boolean; testId: string }) {
  return (
    <div className="os-rounds" role="tablist" aria-label="小题" data-testid={testId}>
      {order.map((i) => (
        <button type="button" role="tab" key={i} className="os-round" aria-selected={i === value} data-state={rounds[i].state} data-testid={`${testId}-${i}`} disabled={disabled} onClick={() => onChange(i)}>
          <span className="os-round__dot" aria-hidden />
          {rounds[i].label}
        </button>
      ))}
    </div>
  );
}

export function OsDock({ title, actions, children, testId }: { title: ReactNode; actions?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <ChipPanel className="os-dock" title={title} actions={actions} data-testid={testId} bodyClassName="os-dock__body">
      {children}
    </ChipPanel>
  );
}

/** The slim strip under a room: one or two rows of exact controls, no title. */
export function OsStrip({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <ChipPanel className="os-strip" aria-label={label} data-testid={testId} bodyClassName="os-dock__body">
      {children}
    </ChipPanel>
  );
}

export type Tone = 'gold' | 'cyan' | 'coral' | 'green' | 'dim';

export function Readout({ label, children, tone, testId }: { label: ReactNode; children: ReactNode; tone?: Tone; testId?: string }) {
  return (
    <div className="os-readout" data-tone={tone}>
      <span className="os-readout__label">{label}</span>
      <span className="os-readout__value mono" data-testid={testId}>
        {children}
      </span>
    </div>
  );
}

/** A row of mutually exclusive answer cards. */
export function ChoiceCards<T extends string | number>({ options, value, onChange, disabled, testId }: { options: readonly { value: T; label: ReactNode; note?: ReactNode }[]; value: T | null; onChange: (v: T) => void; disabled?: boolean; testId: string }) {
  return (
    <div className="os-choices" role="radiogroup" data-testid={testId}>
      {options.map((o) => (
        <button type="button" role="radio" key={String(o.value)} className="os-choice" aria-checked={o.value === value} disabled={disabled} data-testid={`${testId}-${o.value}`} onClick={() => onChange(o.value)}>
          <span className="os-choice__label">{o.label}</span>
          {o.note ? <span className="os-choice__note">{o.note}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Note({ tone, children, testId }: { tone?: 'coral' | 'green' | 'gold'; children: ReactNode; testId?: string }) {
  return (
    <p className="os-note" data-tone={tone} data-testid={testId}>
      {children}
    </p>
  );
}

/** Process colours shared by Gantt charts and scenes (violet is reserved for auto-solve). */
export const PROC_CSS = ['var(--gold)', 'var(--cyan)', 'var(--green)', 'var(--w-algo)', 'var(--w-ai)', 'var(--w-cpu)'];
