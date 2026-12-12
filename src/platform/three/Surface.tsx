import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { stageBridge } from './stageBridge.ts';
import { Surface, type StageProps } from './Stage.tsx';

type Frame = StageProps & { navId: number; slot: HTMLElement; id: number };
const Publish = createContext<(frame: Frame) => void>(() => {});
let sequence = 0;

/** One React portal target for the lifetime of the app. Moving the target (not
 * the React portal) preserves the renderer, GL context and studio environment. */
export function StageHost({ children }: { children: ReactNode }) {
  const [target] = useState(() => {
    const node = document.createElement('div');
    node.className = 'stage-mount';
    return node;
  });
  const [frame, publish] = useState<Frame>();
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

export function Stage(props: StageProps) {
  const publish = useContext(Publish);
  const slot = useRef<HTMLDivElement>(null);
  const [id] = useState(() => ++sequence);
  const [navId] = useState(() => stageBridge.currentNavId());
  useLayoutEffect(() => {
    publish({ ...props, id, navId, slot: slot.current! });
  }, [props, id, navId, publish]);
  return <div ref={slot} className="stage-slot" />;
}
