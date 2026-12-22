/**
 * First-run guide: a three-card welcome, then one spotlight tour per kind of page.
 * The spotlight dims everything, lights one real control and explains it in one sentence.
 * It waits until the page can be played (no travel, no lesson intro, no demo running),
 * skips steps whose control is not on this page, and can be left at any time with Esc.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GUIDE_KEYS, usePrefs } from '../audio/prefs.ts';
import { useOpening } from '../exhibits/opening.ts';
import type { Route } from '../router.ts';
import { useTransitionState } from '../transition/runtime.ts';
import { Button, Modal } from '../ui/kit.tsx';
import { SPOTS, WELCOME, type GuidePage, type SpotStep } from './steps.ts';
import './guide.css';

function pageOf(route: Route): GuidePage | null {
  if (route.name === 'map') return route.view ? null : 'home';
  return route.name === 'app' ? null : route.name;
}

const anchorEl = (name: string) => document.querySelector<HTMLElement>(`[data-guide="${name}"]`);
const visible = (el: HTMLElement | null) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};

/** The page is ready for a tour: nothing is travelling, and a lesson is in plain play. */
function pageReady(page: GuidePage): boolean {
  if (page !== 'level') return true;
  const main = document.querySelector<HTMLElement>('[data-testid="level-page"]');
  return !!main && main.dataset.phase === 'play' && main.dataset.auto !== 'true' && main.dataset.passed !== 'true';
}

export function GuideHost({ route }: { route: Route }) {
  const guide = usePrefs((s) => s.guide);
  const markGuide = usePrefs((s) => s.markGuide);
  const opening = useOpening((s) => s.mode) !== 'none';
  const travelling = useTransitionState((s) => s.phase) !== 'idle' || opening;
  const page = pageOf(route);
  // Steps are resolved for one page visit; a tour found for another route never renders here.
  const [found, setFound] = useState<{ key: string; steps: readonly SpotStep[] } | null>(null);
  const routeKey = JSON.stringify(route);
  const steps = found?.key === routeKey ? found.steps : null;

  const skipAll = useCallback(() => {
    for (const k of GUIDE_KEYS) markGuide(k);
    setFound(null);
  }, [markGuide]);

  // Leaving the page drops its tour (it comes back next visit); replaying the guide re-resolves it.
  useEffect(() => setFound(null), [routeKey, guide.welcome]);

  const wantWelcome = !guide.welcome && page !== null && !travelling;
  const wantSpots = guide.welcome && page !== null && !guide[page] && !travelling && steps === null;

  // Wait for the page to settle, then resolve which of its steps are actually on screen.
  useEffect(() => {
    if (!wantSpots || !page) return;
    let settledAt = 0;
    const id = window.setInterval(() => {
      const present = SPOTS[page].filter((s) => visible(anchorEl(s.anchor)) && !(s.unless && visible(anchorEl(s.unless))));
      if (!pageReady(page) || present.length === 0) {
        settledAt = 0;
        return;
      }
      settledAt ||= performance.now();
      if (performance.now() - settledAt < 700) return; // let the arrival finish
      window.clearInterval(id);
      setFound({ key: routeKey, steps: present });
    }, 150);
    return () => window.clearInterval(id);
  }, [wantSpots, page, routeKey]);

  if (wantWelcome) return <Welcome onDone={() => markGuide('welcome')} onSkip={skipAll} />;
  if (steps && page && !guide[page])
    return <Spotlight key={routeKey} steps={steps} onDone={() => markGuide(page)} onSkip={skipAll} />;
  return null;
}

/* ---------------- keyboard containment ---------------- */

/** While the guide is open, keys stay inside it: Tab cycles its buttons, Esc leaves, nothing reaches the page. */
function useContainKeys(root: React.RefObject<HTMLElement | null>, onEscape: () => void) {
  const esc = useRef(onEscape);
  esc.current = onEscape;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const box = root.current;
      if (!box) return;
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        esc.current();
        return;
      }
      const inside = e.target instanceof Node && box.contains(e.target);
      if (e.key === 'Tab') {
        const items = [...box.querySelectorAll<HTMLElement>('button:not(:disabled)')];
        if (!items.length) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length;
        items[next].focus();
        return;
      }
      if (!inside) {
        e.preventDefault();
        if (e.key === 'Enter') box.querySelector<HTMLElement>('[data-guide-primary]')?.click();
      }
    };
    // A page may move focus on arrival (a list, the stage); focus belongs to the guide while it is open.
    const onFocus = (e: FocusEvent) => {
      const box = root.current;
      if (!box || (e.target instanceof Node && box.contains(e.target))) return;
      box.querySelector<HTMLElement>('[data-guide-primary]')?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus, true);
    };
  }, [root]);
}

/** Put focus on the primary button whenever the content changes, and give it back on close. */
function useFocusPrimary(primary: React.RefObject<HTMLButtonElement | null>, dep: unknown) {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
  }, [primary, dep]);
}

/* ---------------- welcome ---------------- */

function Welcome({ onDone, onSkip }: { onDone: () => void; onSkip: () => void }) {
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  useContainKeys(root, onSkip);
  useFocusPrimary(primary, at);
  const card = WELCOME[at];
  const last = at === WELCOME.length - 1;
  return (
    <div ref={root} className="guide">
      <Modal
        testId="guide-welcome"
        title={card.title}
        // Esc is handled by useContainKeys; a stray click on the backdrop must not skip the whole guide.
        onClose={() => undefined}
        actions={
          <>
            <Button variant="quiet" size="sm" onClick={onSkip} data-testid="guide-skip">
              跳过引导
            </Button>
            {at > 0 ? (
              <Button size="sm" onClick={() => setAt(at - 1)}>
                上一页
              </Button>
            ) : null}
            <Button ref={primary} data-guide-primary variant="primary" size="sm" onClick={() => (last ? onDone() : setAt(at + 1))} data-testid="guide-next">
              {last ? '开始探索' : '下一页'}
            </Button>
          </>
        }
      >
        <div className="guide-welcome" aria-live="polite">
          {card.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <ol className="guide-pages" aria-label={`第 ${at + 1} 页，共 ${WELCOME.length} 页`}>
            {WELCOME.map((c, i) => (
              <li key={c.title} data-on={i === at} aria-hidden />
            ))}
          </ol>
        </div>
      </Modal>
    </div>
  );
}

/* ---------------- spotlight ---------------- */

type Box = { top: number; left: number; width: number; height: number };
const PAD = 6;
const GAP = 14;
const EDGE = 10;

function place(hole: Box, card: { w: number; h: number }, vw: number, vh: number): { top: number; left: number } {
  const clampX = (x: number) => Math.min(Math.max(x, EDGE), vw - card.w - EDGE);
  const clampY = (y: number) => Math.min(Math.max(y, EDGE), vh - card.h - EDGE);
  const cx = hole.left + hole.width / 2 - card.w / 2;
  const cy = hole.top + hole.height / 2 - card.h / 2;
  if (hole.top + hole.height + GAP + card.h <= vh - EDGE) return { top: hole.top + hole.height + GAP, left: clampX(cx) };
  if (hole.top - GAP - card.h >= EDGE) return { top: hole.top - GAP - card.h, left: clampX(cx) };
  if (hole.left + hole.width + GAP + card.w <= vw - EDGE) return { top: clampY(cy), left: hole.left + hole.width + GAP };
  if (hole.left - GAP - card.w >= EDGE) return { top: clampY(cy), left: hole.left - GAP - card.w };
  // The control fills the screen (the 3D stage): sit in its middle, clear of the panels at its edges.
  return { top: clampY(cy), left: clampX(cx) };
}

function Spotlight({ steps, onDone, onSkip }: { steps: readonly SpotStep[]; onDone: () => void; onSkip: () => void }) {
  const [at, setAt] = useState(0);
  const [hole, setHole] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const step = steps[at];
  const last = at === steps.length - 1;
  useContainKeys(root, onSkip);
  // The card is hidden until it has a position, and a hidden button cannot take focus.
  useFocusPrimary(primary, pos ? at : -1);

  // Follow the control while the tour is open (panels may still be easing into place).
  useEffect(() => {
    let raf = 0;
    let prev = '';
    const tick = () => {
      const el = anchorEl(step.anchor);
      if (el) {
        const r = el.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const top = Math.max(r.top - PAD, 0);
        const left = Math.max(r.left - PAD, 0);
        const next = { top, left, width: Math.min(r.right + PAD, vw) - left, height: Math.min(r.bottom + PAD, vh) - top };
        const key = `${next.top|0},${next.left|0},${next.width|0},${next.height|0}`;
        if (key !== prev) {
          prev = key;
          setHole(next);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step.anchor]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!hole || !card) return;
    setPos(place(hole, { w: card.offsetWidth, h: card.offsetHeight }, window.innerWidth, window.innerHeight));
  }, [hole, at]);

  return (
    <div ref={root} className="guide guide--spot">
      <div className="guide-blocker" aria-hidden onMouseDown={(e) => e.preventDefault()} />
      {hole ? <div className="guide-hole" aria-hidden style={hole} /> : null}
      <div
        ref={cardRef}
        className="guide-card chip chip--strong"
        data-testid="guide-spotlight"
        data-step={step.anchor}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-card-title"
        aria-describedby="guide-card-body"
        style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}
      >
        <p className="guide-card__count mono">
          {at + 1}/{steps.length}
        </p>
        <h2 id="guide-card-title" className="guide-card__title">
          {step.title}
        </h2>
        <p id="guide-card-body" className="guide-card__body">
          {step.body}
        </p>
        <div className="guide-card__actions">
          <Button variant="quiet" size="sm" onClick={onSkip} data-testid="guide-skip">
            跳过全部
          </Button>
          <Button ref={primary} data-guide-primary variant="primary" size="sm" onClick={() => (last ? onDone() : setAt(at + 1))} data-testid="guide-next">
            {last ? '知道了' : '下一步'}
          </Button>
        </div>
      </div>
    </div>
  );
}
