import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

/** Everything is laid out on a 1920 × 1080 canvas and scaled to fit the screen. */
export const W = 1920;
export const H = 1080;

const ScaleContext = createContext(1);
export const useStageScale = () => useContext(ScaleContext);

export function Stage({ children, hideCursor }: { children: ReactNode; hideCursor: boolean }) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <ScaleContext.Provider value={scale}>
      <div className="viewport" data-hide-cursor={hideCursor}>
        <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
          {children}
        </div>
      </div>
    </ScaleContext.Provider>
  );
}
