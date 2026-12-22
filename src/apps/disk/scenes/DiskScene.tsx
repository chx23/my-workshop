import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { DiskAction, DiskState } from '../model.ts';
import { BuildStation } from './BuildStation.tsx';
import { clock } from './clock.ts';
import { forgeDisk } from './forge.ts';
import { InspectStation } from './InspectStation.tsx';
import { PLACES, placeOf, type Place } from './layout.ts';
import { PlayStation } from './PlayStation.tsx';
import { Room } from './Room.tsx';

export function DiskScene({ state, dispatch, act, phase, autoPlaying }: AppViewProps<DiskState, DiskAction>) {
  const place = placeOf(act);
  const parts = useParts(forgeDisk);
  // before everything that reads the clock
  useFrame((_, dt) => clock.frame(dt, stageBridge.motionReduced()), -1);
  const visited = useRef(new Set<Place>());
  visited.current.add(place);
  // a trial may be given up at any time; everything else is one thing after another
  const live = !autoPlaying && phase !== 'grading' && (!state.run || state.run.what === 'trial');
  const props = (p: Place) => ({ state, dispatch, parts, live: live && place === p, active: place === p });
  return (
    <group>
      <Room parts={parts} />
      {visited.current.has('play') ? <group position={[PLACES.play, 0, 0]}><PlayStation {...props('play')} /></group> : null}
      {visited.current.has('inspect') ? <group position={[PLACES.inspect, 0, 0]}><InspectStation {...props('inspect')} /></group> : null}
      {visited.current.has('build') ? <group position={[PLACES.build, 0, 0]}><BuildStation {...props('build')} /></group> : null}
    </group>
  );
}
