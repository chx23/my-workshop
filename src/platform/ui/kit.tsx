import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react';
import { create } from 'zustand';
import './ui.css';

/* ---------------- Button ---------------- */

type ButtonVariant = 'default' | 'primary' | 'auto' | 'quiet';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly icon?: ReactNode;
  readonly iconOnly?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = 'default', size = 'md', icon, iconOnly, className, children, type, ...rest }: ButtonProps) {
  const cls = [
    'btn',
    variant !== 'default' ? `btn--${variant}` : '',
    size !== 'md' ? `btn--${size}` : '',
    iconOnly ? 'btn--icon' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type ?? 'button'} className={cls} {...rest}>
      {icon}
      {iconOnly ? null : children}
    </button>
  );
}

/* ---------------- ChipPanel ---------------- */

export interface ChipPanelProps {
  readonly title?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly strong?: boolean;
  readonly large?: boolean;
  readonly bodyClassName?: string;
  readonly 'data-testid'?: string;
  readonly 'aria-label'?: string;
}

/**
 * Keyboard users must be able to scroll an overflowing region that holds nothing focusable
 * (WCAG 2.1.1): such a body gets tabIndex=0 while it overflows.
 */
function useScrollFocusable<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const sync = () => {
      const overflows = el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
      const hasFocusable = el.querySelector('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (overflows && !hasFocusable) el.tabIndex = 0;
      else el.removeAttribute('tabindex');
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    const mo = new MutationObserver(sync);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);
  return ref;
}

export function ChipPanel({ title, actions, children, className, style, strong, large, bodyClassName, ...rest }: ChipPanelProps) {
  const bodyRef = useScrollFocusable<HTMLDivElement>();
  return (
    <section
      className={['chip', strong ? 'chip--strong' : '', large ? 'chip--lg' : '', className ?? ''].filter(Boolean).join(' ')}
      style={style}
      data-testid={rest['data-testid']}
      aria-label={rest['aria-label'] ?? (typeof title === 'string' ? title : undefined)}
    >
      {title || actions ? (
        <header className="chip__head">
          {title ? <h2 className="chip__title">{title}</h2> : <span style={{ flex: 1 }} />}
          {actions}
        </header>
      ) : null}
      <div ref={bodyRef} className={['chip__body', bodyClassName ?? ''].filter(Boolean).join(' ')}>
        {children}
      </div>
    </section>
  );
}

/* ---------------- Segmented ---------------- */

export interface SegmentedProps<T extends string | number> {
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: ReactNode; readonly testId?: string }[];
  readonly onChange: (value: T) => void;
  readonly 'aria-label': string;
  /** Onboarding anchor (see platform/guide). */
  readonly 'data-guide'?: string;
}

export function Segmented<T extends string | number>({ value, options, onChange, ...rest }: SegmentedProps<T>) {
  return (
    <div className="seg" role="group" aria-label={rest['aria-label']} data-guide={rest['data-guide']}>
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          className="seg__opt"
          aria-pressed={opt.value === value}
          data-testid={opt.testId}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Slider ---------------- */

export interface SliderProps {
  readonly label: ReactNode;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly onChange: (value: number) => void;
  readonly format?: (value: number) => string;
  readonly disabled?: boolean;
  readonly accent?: string;
  readonly testId?: string;
}

export function Slider({ label, value, min, max, step = 1, onChange, format, disabled, accent, testId }: SliderProps) {
  const id = useId();
  const fill = max === min ? 0 : ((value - min) / (max - min)) * 100;
  return (
    <div className="slider" style={{ ['--fill' as string]: `${fill}%`, ...(accent ? { ['--accent' as string]: accent } : {}) }}>
      <label className="slider__label" htmlFor={id}>
        {label}
      </label>
      <output className="slider__value" htmlFor={id}>
        {format ? format(value) : value}
      </output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/* ---------------- Toggle ---------------- */

export function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; testId?: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} data-testid={testId} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle__track" aria-hidden />
      {label}
    </label>
  );
}

/* ---------------- Tabs ---------------- */

export interface TabsProps<T extends string> {
  readonly value: T;
  readonly tabs: readonly { readonly value: T; readonly label: ReactNode; readonly testId?: string }[];
  readonly onChange: (value: T) => void;
  readonly 'aria-label': string;
  /** Onboarding anchor (see platform/guide). */
  readonly 'data-guide'?: string;
}

export function Tabs<T extends string>({ value, tabs, onChange, ...rest }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState<{ x: number; w: number } | null>(null);
  // one underline that glides to the selected tab
  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el) return;
    setInk({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value, tabs]);
  return (
    <div ref={list} className="tabs" role="tablist" aria-label={rest['aria-label']} data-guide={rest['data-guide']}>
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          className="tabs__tab"
          aria-selected={t.value === value}
          data-testid={t.testId}
          onClick={() => onChange(t.value)}
        >
          {t.label}
        </button>
      ))}
      {ink ? <span className="tabs__ink" aria-hidden style={{ transform: `translateX(${ink.x}px)`, width: ink.w }} /> : null}
    </div>
  );
}

/**
 * Glass panels catch a soft highlight that follows the pointer (one passive listener for the
 * whole app; positions are written as CSS variables on the panel under the pointer).
 */
export function installGlassLight(): () => void {
  let last: HTMLElement | null = null;
  const move = (e: PointerEvent) => {
    const chip = (e.target as Element | null)?.closest?.('.chip') as HTMLElement | null;
    if (last && last !== chip) last.style.removeProperty('--mx');
    last = chip;
    if (!chip) return;
    const r = chip.getBoundingClientRect();
    chip.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
    chip.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
  };
  window.addEventListener('pointermove', move, { passive: true });
  return () => window.removeEventListener('pointermove', move);
}

/* ---------------- Stat ---------------- */

export function Stat({ label, value, accent, testId }: { label: ReactNode; value: ReactNode; accent?: string; testId?: string }) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value" data-testid={testId} style={accent ? { color: accent } : undefined}>
        {value}
      </span>
    </div>
  );
}

/* ---------------- Toasts ---------------- */

export type ToastTone = 'info' | 'success' | 'error';

interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly tone: ToastTone;
  readonly action?: { readonly label: string; readonly run: () => void };
}

interface ToastStore {
  readonly items: readonly ToastItem[];
  push(message: string, tone?: ToastTone, action?: ToastItem['action']): void;
  dismiss(id: number): void;
}

let toastSeq = 0;

export const useToasts = create<ToastStore>((set, get) => ({
  items: [],
  push(message, tone = 'info', action) {
    const id = (toastSeq += 1);
    set({ items: [...get().items.slice(-2), { id, message, tone, action }] });
    window.setTimeout(() => get().dismiss(id), action ? 7000 : 3800);
  },
  dismiss(id) {
    set({ items: get().items.filter((t) => t.id !== id) });
  },
}));

export function toast(message: string, tone: ToastTone = 'info', action?: ToastItem['action']): void {
  useToasts.getState().push(message, tone, action);
}

export function ToastHost() {
  const items = useToasts((s) => s.items);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast chip chip--strong toast--${t.tone}`} data-testid="app-toast" role="status">
          <span>{t.message}</span>
          {t.action ? (
            <Button
              size="sm"
              data-testid="toast-action-btn"
              onClick={() => {
                t.action?.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Modal ---------------- */

export function Modal({
  title,
  children,
  onClose,
  actions,
  testId,
  wide = false,
}: {
  title: string;
  wide?: boolean;
  children: ReactNode;
  onClose: () => void;
  actions: ReactNode;
  testId?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={wide ? 'modal modal--wide' : 'modal'} data-testid={testId}>
        <ChipPanel title={title} strong large>
          <div className="muted" style={{ fontSize: 'var(--t-sm)' }}>
            {children}
          </div>
          <div className="modal__actions">{actions}</div>
        </ChipPanel>
      </div>
    </div>
  );
}
