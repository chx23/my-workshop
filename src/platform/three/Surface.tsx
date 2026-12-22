import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { curtain } from './curtain.ts';
import { stageBridge } from './stageBridge.ts';
import { Surface, type StageProps } from './Stage.tsx';

type Frame = StageProps & { navId: number; slot: HTMLElement; id: number; crown: number };
const Publish = createContext<(frame: Frame) => void>(() => {});
let sequence = 0;
const continued = new Map<string, number>();
/** Stages that name the same continuity key count as one: the live scene survives the page behind it. */
function continuedId(key: string): number {
  const known = continued.get(key);
  if (known !== undefined) return known;
  continued.set(key, ++sequence);
  return sequence;
}

/** One React portal target for the lifetime of the app. Moving the target (not
 * the React portal) preserves the renderer, GL context and studio environment. */
export function StageHost({ children }: { children: ReactNode }) {
  const [target] = useState(() => {
    const node = document.createElement('div');
    node.className = 'stage-mount';
    return node;
  });
  const [frame, show] = useState<Frame>();
  const shown = useRef<Frame>(undefined);
  const next = useRef<Frame>(undefined);
  /** Another place waits for one more frame of this one, which then covers its arrival. */
  const [publish] = useState(() => (f: Frame) => {
    const here = shown.current;
    if (!here || here.id === f.id || stageBridge.motionReduced() || document.hidden || here.quality !== f.quality) {
      if (next.current) curtain.forget();
      next.current = undefined;
      show((shown.current = f));
      return;
    }
    const asked = next.current !== undefined;
    next.current = f;
    // the surface moves to the new page at once, still showing the old place
    if (here.slot !== f.slot) show((shown.current = { ...here, slot: f.slot }));
    if (asked) return;
    curtain.ask(() => {
      const to = next.current;
      next.current = undefined;
      if (to) show((shown.current = to));
    });
  });
  const parking = useRef<HTMLDivElement>(null);
  const slot = frame?.slot;
  useLayoutEffect(() => {
    if (!slot) return;
    slot.appendChild(target);
    return () => {
      parking.current?.appendChild(target);
    };
  }, [target, slot]);
  // A lazy module may take longer than the outgoing camera move. Keep the
  // previous scene visible but inert until the next slot claims the surface.
  useLayoutEffect(() => {
    if (slot && !slot.isConnected) parking.current?.appendChild(target);
  });
  return (
    <Publish.Provider value={publish}>
      <div className="stage-parking" ref={parking} inert aria-hidden />
      {children}
      {frame && createPortal(<Surface {...frame} />, target)}
    </Publish.Provider>
  );
}

export function Stage({ continuity, ...props }: StageProps & { continuity?: string }) {
  const publish = useContext(Publish);
  const slot = useRef<HTMLDivElement>(null);
  const [own] = useState(() => ++sequence);
  const id = continuity === undefined ? own : continuedId(continuity);
  const [navId] = useState(() => stageBridge.currentNavId());
  const crown = useRef(-1);
  useLayoutEffect(() => {
    // how much of the surface lies under the top bar, above the picture the room was framed for
    if (crown.current < 0) crown.current = parseFloat(getComputedStyle(slot.current!).getPropertyValue('--stage-crown')) || 0;
    publish({ ...props, id, navId, slot: slot.current!, crown: crown.current });
  });
  return <div ref={slot} className="stage-slot" />;
}
