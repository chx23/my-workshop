import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import type { SoundAction, SoundState } from '../model.ts';
import { AliasStation } from './AliasStation.tsx';
import { BuildStation } from './BuildStation.tsx';
import { MixStation } from './MixStation.tsx';
import { NoiseStation } from './NoiseStation.tsx';
import { PLACES, placeOf, type Place } from './layout.ts';
import { PlayStation } from './PlayStation.tsx';
import { Studio } from './Studio.tsx';

export function SoundScene({ state, dispatch, act, phase, autoPlaying }: AppViewProps<SoundState, SoundAction>) {
  const place = placeOf(state, act);
  const sweep = useRef(-1);
  const { sweeping } = state;
  // runs before the parts of the scene that read the clock
  useFrame((_, dt) => {
    if (!sweeping) sweep.current = -1;
    else sweep.current = sweep.current < 0 ? 0 : sweep.current + Math.min(dt, 0.1);
  }, -1);
  const seen = useRef(new Set<Place>());
  seen.current.add(place);
  const live = !autoPlaying && phase !== 'grading';
  const has = (p: Place) => seen.current.has(p);
  const props = (p: Place) => ({ state, dispatch, live: live && place === p, active: place === p, sweep });
  return (
    <group>
      <Studio />
      {has('play') ? <group position={[PLACES.play, 0, 0]}><PlayStation {...props('play')} /></group> : null}
      {has('alias') ? <group position={[PLACES.alias, 0, 0]}><AliasStation {...props('alias')} /></group> : null}
      {has('noise') ? <group position={[PLACES.noise, 0, 0]}><NoiseStation {...props('noise')} /></group> : null}
      {has('mix') ? <group position={[PLACES.mix, 0, 0]}><MixStation {...props('mix')} /></group> : null}
      {has('build') ? <group position={[PLACES.build, 0, 0]}><BuildStation {...props('build')} /></group> : null}
    </group>
  );
}
