import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useEffect, type CSSProperties, type ReactNode } from 'react';

export const EASE = [0.16, 1, 0.3, 1] as const;

/** Segment label above a heading, e.g. 「03 · 现场演示」. */
export function Kicker({ children, color = 'var(--gold)' }: { children: ReactNode; color?: string }) {
  return (
    <motion.p
      className="kicker"
      style={{ color }}
      initial={{ opacity: 0, x: -24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.6, ease: EASE, delay: 0.15 }}
    >
      {children}
    </motion.p>
  );
}

/** A heading whose characters rise in one after another. Use `\n` for line breaks. */
export function Heading({
  text,
  size = 84,
  delay = 0.25,
  className = '',
  style,
}: {
  text: string;
  size?: number;
  delay?: number;
  className?: string;
  style?: CSSProperties;
}) {
  let i = 0;
  return (
    <h1 className={'heading ' + className} style={{ fontSize: size, ...style }} aria-label={text.replace(/\n/g, '')}>
      {text.split('\n').map((line, l) => (
        <span key={l} className="heading__line" aria-hidden>
          {[...line].map((ch, c) => (
            <motion.span
              key={c}
              className="heading__ch"
              initial={{ opacity: 0, y: '0.6em', filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.7, ease: EASE, delay: delay + i++ * 0.035 }}
            >
              {ch === ' ' ? ' ' : ch}
            </motion.span>
          ))}
        </span>
      ))}
    </h1>
  );
}

/** Shows its children from a given beat on, sliding in from a direction. */
export function Appear({
  show,
  children,
  delay = 0,
  from = 'up',
  className,
  style,
}: {
  show: boolean;
  children: ReactNode;
  delay?: number;
  from?: 'up' | 'left' | 'right' | 'down' | 'zoom' | 'none';
  className?: string;
  style?: CSSProperties;
}) {
  const offset = { up: { y: 36 }, down: { y: -36 }, left: { x: -48 }, right: { x: 48 }, zoom: { scale: 0.86 }, none: {} }[from];
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, ...offset }}
      animate={show ? { opacity: 1, x: 0, y: 0, scale: 1 } : { opacity: 0, ...offset }}
      transition={{ duration: show ? 0.75 : 0.3, ease: EASE, delay: show ? delay : 0 }}
    >
      {children}
    </motion.div>
  );
}

/** A number that counts up when shown. */
export function Count({ to, show, duration = 1.6, delay = 0, suffix = '' }: { to: number; show: boolean; duration?: number; delay?: number; suffix?: string }) {
  const v = useMotionValue(0);
  const text = useTransform(v, (n) => Math.round(n).toLocaleString('en-US') + suffix);
  useEffect(() => {
    if (!show) {
      v.set(0);
      return;
    }
    const c = animate(v, to, { duration, delay, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [show, to, duration, delay, v]);
  return <motion.span className="mono">{text}</motion.span>;
}

export interface CaptionText {
  readonly kicker: string;
  readonly title: string;
  readonly note?: string;
  readonly tag?: string;
}

/** The caption card laid over the live game during a demo. Swaps with a short slide per beat. */
export function Caption({ beat, text, style, band }: { beat: number | string; text: CaptionText; style?: CSSProperties; band?: boolean }) {
  return (
    <div className={band ? 'caption caption--band' : 'caption'} style={style}>
      <AnimatePresence mode="wait">
        <motion.div
          key={beat}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE, delay: 0.1 } }}
          exit={{ opacity: 0, y: -10, transition: { duration: 0.2 } }}
        >
          <p className="caption__kicker">
            {text.kicker}
            {text.tag && <span className="caption__tag">{text.tag}</span>}
          </p>
          <p className="caption__title">{text.title}</p>
          {text.note && <p className="caption__note">{text.note}</p>}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Plate with the game's cut-corner look. */
export function Plate({ children, className = '', style, accent }: { children: ReactNode; className?: string; style?: CSSProperties; accent?: string }) {
  return (
    <div className={'plate ' + className} style={{ ...(accent ? { ['--accent' as string]: accent } : {}), ...style }}>
      {children}
    </div>
  );
}

/** Page header used by every content scene: a short label, then the heading. */
export function Title({ kicker, text, size = 80, color }: { kicker: string; text: string; size?: number; color?: string }) {
  return (
    <header className="title">
      <Kicker color={color}>{kicker}</Kicker>
      <Heading text={text} size={size} />
    </header>
  );
}

/** A number whose digits roll into place like a mechanical counter. */
export function Odometer({ value, show, delay = 0, className = '' }: { value: string; show: boolean; delay?: number; className?: string }) {
  let d = 0;
  return (
    <span className={'odo mono ' + className} aria-label={value}>
      {[...value].map((ch, i) => {
        if (!/[0-9]/.test(ch))
          return (
            <span key={i} className="odo__sep" aria-hidden>
              {ch}
            </span>
          );
        const n = Number(ch);
        const k = d++;
        return (
          <span key={i} className="odo__digit" aria-hidden>
            <motion.span
              className="odo__strip"
              initial={{ y: '0em' }}
              // Spin through one full turn first, then stop on the digit.
              animate={{ y: show ? `${-(10 + n) * 1}em` : '0em' }}
              transition={{ duration: show ? 1.3 + k * 0.18 : 0.2, ease: [0.2, 0.9, 0.3, 1], delay: show ? delay + k * 0.06 : 0 }}
            >
              {Array.from({ length: 20 }, (_, j) => (
                <span key={j}>{j % 10}</span>
              ))}
            </motion.span>
          </span>
        );
      })}
    </span>
  );
}
