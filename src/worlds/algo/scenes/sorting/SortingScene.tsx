import { useEffect, useMemo, useState } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { createHashState, type HashAction, type HashState } from '../../levels/hashRuntime.ts';
import { createMergeState, mergedKeys, type MergeAction, type MergeState } from '../../levels/mergeRuntime.ts';
import { HashAct, hashWords } from './HashAct.tsx';
import { MergeAct, mergeWords } from './MergeAct.tsx';
import { Sorting } from './Sorting.tsx';

const IDLE = () => undefined;

/** The sorting line: two files become one, and the one goes on to the buckets. */
export function SortingScene({ dispatch, phase, autoPlaying, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const merge = useMemo(() => (acts[0]?.state as MergeState | undefined) ?? createMergeState(), [acts]);
  const hash = useMemo(() => (acts[1]?.state as HashState | undefined) ?? createHashState(), [acts]);
  const merged = useMemo(() => mergedKeys(merge), [merge]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const [nope, setNope] = useState<string | null>(null);
  useEffect(() => setNope(null), [index, merge, hash]);
  const refuse = (text: string) => {
    sfx('error', { gain: 0.5 });
    setNope(text);
  };
  const said = mergeWords(merge);
  return (
    <group>
      <Sorting />
      <MergeAct state={merge} dispatch={(index === 0 ? dispatch : IDLE) as (a: MergeAction) => void} refuse={refuse} on={index === 0} live={live && index === 0} station={index === 1 || handingOver ? 1 : 0} words={nope ?? said.text} bad={nope !== null || said.bad} />
      <HashAct state={hash} merged={merged} dispatch={(index === 1 ? dispatch : IDLE) as (a: HashAction) => void} refuse={refuse} on={index === 1} live={live && index === 1} closing={closing && index === 1} words={nope ?? hashWords(hash)} bad={nope !== null} />
    </group>
  );
}
