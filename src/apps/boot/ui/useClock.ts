import { useEffect, useRef } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { SECONDS, type BootAction, type BootState } from '../model.ts';

/** Ends what takes time. A demonstration sends the same endings from its own script. */
export function useClock({ state: { busy, n }, dispatch, autoPlaying }: AppViewProps<BootState, BootAction>) {
  const send = useRef(dispatch);
  send.current = dispatch;
  useEffect(() => {
    if (!busy || autoPlaying) return;
    const id = window.setTimeout(() => send.current({ type: 'tick' }), stageBridge.motionReduced() ? 80 : SECONDS[busy] * 1000);
    return () => window.clearTimeout(id);
  }, [busy, n, autoPlaying]);
}
