import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import type { BootAction, BootState } from '../model.ts';
import { BuildStation } from './BuildStation.tsx';
import { Case } from './Case.tsx';
import { PLACES, placeOf, type Place } from './layout.ts';
import { MoverStation } from './MoverStation.tsx';
import { PlayStation } from './PlayStation.tsx';
import { SwapStation } from './SwapStation.tsx';

export function BootScene({ state, dispatch, act, phase, autoPlaying }: AppViewProps<BootState, BootAction>) {
  const clock = useRef(-1);
  const { busy } = state;
  useFrame((_, dt) => {
    if (!busy) clock.current = -1;
    else clock.current = clock.current < 0 ? 0 : clock.current + Math.min(dt, 0.1);
  }, -1);
  const place = placeOf(state, act);
  const seen = useRef(new Set<Place>());
  seen.current.add(place);
  const has = (p: Place) => seen.current.has(p);
  const live = !autoPlaying && phase !== 'grading';
  const props = (p: Place) => ({ state, dispatch, live: live && place === p, active: place === p, clock });
  return (
    <group>
      <Case />
      {has('play') ? <group position={[PLACES.play, 0, 0]}><PlayStation {...props('play')} /></group> : null}
      {has('mover') ? <group position={[PLACES.mover, 0, 0]}><MoverStation {...props('mover')} /></group> : null}
      {has('swap') ? <group position={[PLACES.swap, 0, 0]}><SwapStation {...props('swap')} /></group> : null}
      {has('build') ? <group position={[PLACES.build, 0, 0]}><BuildStation {...props('build')} /></group> : null}
    </group>
  );
}
