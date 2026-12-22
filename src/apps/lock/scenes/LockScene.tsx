import { useEffect, useRef } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { atScales, type LockAction, type LockState } from '../model.ts';
import { BenchStation } from './BenchStation.tsx';
import { ClosingStation } from './ClosingStation.tsx';
import { GuessStation } from './GuessStation.tsx';
import { HallStation } from './HallStation.tsx';
import { PLACES, placeOf, type Place } from './layout.ts';
import { Hall, Vault } from './Rooms.tsx';
import { VaultStation } from './VaultStation.tsx';

/** How long the verdict is left alone before the room turns to the last scene, in seconds. */
const PAUSE = 2.2;

export function LockScene({ state, dispatch, act, phase, autoPlaying, grade }: AppViewProps<LockState, LockAction>) {
  const place = placeOf(state, act);
  // a place is built when it is first visited and stays, so that walking back costs nothing
  const seen = useRef(new Set<Place>());
  seen.current.add(place);
  // whoever stands before the open door sees what is behind it
  if (place === 'hall') seen.current.add('vault');
  // a key that has passed is the one the last scene uses: it stays as it was judged
  const won = act === 'build' && Boolean(grade?.passed) && !autoPlaying && state.closing === 0;
  // nothing behind the wall is drawn while the door is shut
  const behind = place === 'vault' || place === 'bench' || state.closing > 0 || (act === 'play' && !atScales(state));
  const live = !autoPlaying && phase !== 'grading' && !won;
  const has = (p: Place) => seen.current.has(p);
  const props = (p: Place) => ({ state, dispatch, live: live && place === p });

  useEffect(() => {
    if (!won) return;
    const id = window.setTimeout(() => dispatch({ type: 'close' }), PAUSE * 1000);
    return () => window.clearTimeout(id);
    // `dispatch` is new on every render of the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);

  return (
    <group>
      <Hall />
      <group visible={behind}><Vault /></group>
      {has('hall') ? (
        <group position={[...PLACES.hall]}>{state.closing ? <ClosingStation {...props('hall')} /> : <HallStation {...props('hall')} />}</group>
      ) : null}
      {has('vault') ? <group position={[...PLACES.vault]} visible={behind}><VaultStation {...props('vault')} rule={act === 'inspect'} bare={place !== 'vault'} /></group> : null}
      {has('guess') ? <group position={[...PLACES.guess]}><GuessStation {...props('guess')} /></group> : null}
      {has('bench') ? <group position={[...PLACES.bench]}><BenchStation {...props('bench')} making={act === 'build'} /></group> : null}
    </group>
  );
}
