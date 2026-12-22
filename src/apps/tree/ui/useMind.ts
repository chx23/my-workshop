import { useEffect, useRef, useState } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { ask, stop } from '../mind.ts';
import { duelOf, thoughtOf, type TreeAction, type TreeState } from '../model.ts';
import { growSeconds, LINE_SECONDS } from '../scenes/layout.ts';

/** How long a search takes to spread over the dome before the machine moves. */
export const growthMs = (nodes: number) => (stageBridge.motionReduced() ? 350 : (growSeconds(nodes) + LINE_SECONDS) * 1000);

/**
 * Hands every question in the state to the worker and brings back the news. During a demonstration
 * the questions are asked just the same, so that the script finds the answers ready.
 */
export function useMind({ state, dispatch, autoPlaying, phase }: AppViewProps<TreeState, TreeAction>) {
  const now = useRef(dispatch);
  now.current = dispatch;
  const { job } = state;
  const [ready, setReady] = useState<typeof job>(null);
  useEffect(() => {
    if (!job) return;
    let alive = true;
    const q = ask(job);
    // without a worker the answer is worked out on the spot when it is needed
    q.answer.then(() => alive && setReady(job), () => alive && setReady(job));
    return () => {
      alive = false;
      q.cancel();
    };
  }, [job]);
  // the page ignores everybody while it shows a script or checks an answer
  const wait = autoPlaying || phase === 'grading';
  useEffect(() => {
    if (!wait && job && ready === job) now.current({ type: 'settle' });
  }, [wait, job, ready]);

  const growing = state.stage === 'growing' ? state.seen : state.duel === 'growing' ? state.keep : null;
  const nodes = growing === null ? 0 : (state.stage === 'growing' ? thoughtOf(state) : duelOf(state))!.last;
  useEffect(() => {
    if (growing === null || wait) return;
    const id = window.setTimeout(() => now.current({ type: 'land' }), growthMs(nodes));
    return () => window.clearTimeout(id);
  }, [growing, nodes, wait]);

  useEffect(() => stop, []);
}
