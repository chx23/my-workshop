import { useEffect, useRef, useState } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { clipOf, forgetClip, type SoundAction, type SoundState } from '../model.ts';
import { SWEEP_SECONDS } from '../scenes/layout.ts';
import { listen as openMicrophone, MicError } from './microphone.ts';
import { start, stop } from './player.ts';

/**
 * Connects the state to the machines outside React: the loudspeaker follows `listen`, the comb takes
 * its time, and the microphone is opened only after the player has read what will happen and agreed.
 * A demonstration sends the same endings from its own script.
 */
export function useStudio({ state, dispatch, autoPlaying, phase, grade }: AppViewProps<SoundState, SoundAction>) {
  const now = useRef({ state, dispatch });
  now.current = { state, dispatch };
  const send = (a: SoundAction) => now.current.dispatch(a);

  const n = state.listen?.n;
  const [ended, setEnded] = useState(-1);
  useEffect(() => {
    if (n === undefined) return stop();
    setEnded(-1);
    let end = 0;
    // a fader pushed through several stops is played once, where it comes to rest
    const begin = window.setTimeout(() => {
      const clip = clipOf(now.current.state);
      if (!clip) return;
      start(clip);
      end = window.setTimeout(() => setEnded(n), clip.seconds * 1000 + 60);
    }, 110);
    return () => {
      window.clearTimeout(begin);
      window.clearTimeout(end);
      stop();
    };
  }, [n, autoPlaying]);
  // any action puts a failed verdict away: the end of a sound must not take it from under the reader's eyes
  const wait = autoPlaying || phase === 'grading' || (grade !== null && !grade.passed);
  useEffect(() => {
    if (!wait && ended === n) send({ type: 'heard' });
  }, [wait, ended, n]);

  const { sweeping, mic } = state;
  useEffect(() => {
    if (!sweeping || autoPlaying) return;
    const id = window.setTimeout(() => send({ type: 'tick' }), stageBridge.motionReduced() ? 60 : SWEEP_SECONDS[sweeping] * 1000);
    return () => window.clearTimeout(id);
  }, [sweeping, autoPlaying]);

  useEffect(() => {
    if (mic !== 'on') return;
    const leave = new AbortController();
    openMicrophone(leave.signal).then(
      (samples) => leave.signal.aborted || send({ type: 'spoken', samples }),
      (e: unknown) => leave.signal.aborted || send({ type: 'mic', to: { failed: e instanceof MicError ? e.message : '话筒没能打开。用现成的音色也能玩。' } })
    );
    return () => leave.abort();
  }, [mic]);

  useEffect(() => {
    const hide = () => {
      if (!document.hidden) return;
      stop();
      setEnded(-1);
      send({ type: 'hush' });
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', stop);
      stop();
      forgetClip();
    };
  }, []);
}
