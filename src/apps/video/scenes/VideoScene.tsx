import { useRef } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { enter, type VideoAction, type VideoState } from '../model.ts';
import { BuildStation } from './BuildStation.tsx';
import { InspectStation } from './InspectStation.tsx';
import { PLACES, placeOf, type Place } from './layout.ts';
import { PlayStation } from './PlayStation.tsx';
import { Room } from './Room.tsx';

/** One sound stage. A table that was visited stays as it was left. */
export function VideoScene({ state, dispatch, act, phase, autoPlaying }: AppViewProps<VideoState, VideoAction>) {
  const place = placeOf(act), left = useRef<Partial<Record<Place, VideoState>>>({});
  // the act and its state may arrive one draw apart: a table only ever sees a state that was made for it
  if (placeOf(state.act) === place || !left.current[place]) left.current[place] = placeOf(state.act) === place ? state : enter(state, act);
  const live = !autoPlaying && phase !== 'grading';
  const has = (p: Place) => left.current[p] !== undefined;
  const props = (p: Place) => ({ state: left.current[p]!, dispatch, live: live && place === p, active: place === p });
  return (
    <group>
      <Room />
      {has('play') ? <group position={[PLACES.play, 0, 0]}><PlayStation {...props('play')} /></group> : null}
      {has('inspect') ? <group position={[PLACES.inspect, 0, 0]}><InspectStation {...props('inspect')} /></group> : null}
      {has('build') ? <group position={[PLACES.build, 0, 0]}><BuildStation {...props('build')} /></group> : null}
    </group>
  );
}
