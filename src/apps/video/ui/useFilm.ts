import { useEffect, useRef, useState } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import type { VideoAction, VideoState } from '../model.ts';
import { runSeconds } from '../scenes/layout.ts';

/**
 * A run of the film ends by itself. The scene moves the pictures on; this only says when the last
 * one is through. A demonstration sends the same ending from its own script.
 */
export function useFilm({ state, dispatch, autoPlaying, phase, grade }: AppViewProps<VideoState, VideoAction>) {
  const now = useRef({ state, dispatch });
  now.current = { state, dispatch };
  const { run } = state;
  const [ended, setEnded] = useState<number | null>(null);
  useEffect(() => {
    if (run === null || autoPlaying) return;
    const id = window.setTimeout(() => setEnded(run), runSeconds(now.current.state) * 1000);
    return () => window.clearTimeout(id);
  }, [run, autoPlaying]);
  // any action puts a failed verdict away: the end of a film must not take it from under the reader's eyes
  const wait = autoPlaying || phase === 'grading' || (grade !== null && !grade.passed);
  useEffect(() => {
    if (!wait && run !== null && ended === run) now.current.dispatch({ type: 'ran' });
  }, [wait, run, ended]);

  useEffect(() => {
    const hide = () => {
      if (document.hidden && now.current.state.run !== null) now.current.dispatch({ type: 'halt' });
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
}
