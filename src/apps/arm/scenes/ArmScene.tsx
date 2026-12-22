import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import type { AppViewProps } from '../../../platform/apps.ts';
import type { ArmAction, ArmState } from '../model.ts';
import { EXAM } from '../engine/exam.ts';
import { ARM_AT, examAt, placeOf, PLACES, type Place } from './layout.ts';
import { BuildStation } from './BuildStation.tsx';
import { GalaxyStation } from './GalaxyStation.tsx';
import { LensStation } from './LensStation.tsx';
import { followRound, PlayStation } from './PlayStation.tsx';
import { RobotArm, type ArmOrder } from './RobotArm.tsx';
import { Shop } from './Shop.tsx';
import type { RoundClock } from './ThinkTree.tsx';

export function ArmScene({ state, dispatch, act, phase, autoPlaying }: AppViewProps<ArmState, ArmAction>) {
  const place = placeOf(state, act);
  const clock = useRef<RoundClock>({ stage: 'idle', t: 0, moved: -1 });
  const order = useRef<ArmOrder>({ tip: new THREE.Vector3(3.9, 3.4, -1.4), base: PLACES[place] + ARM_AT[place][0], light: 0, pace: 6 });
  const { run, exam } = state;
  // runs before the parts of the scene that read the clock
  useFrame((_, dt) => {
    const c = clock.current;
    const stage = run?.stage ?? 'idle';
    if (c.stage !== stage || c.moved !== (run?.moved ?? -1)) {
      c.stage = stage;
      c.moved = run?.moved ?? -1;
      c.t = 0;
    } else c.t += Math.min(dt, 0.1);
    const o = order.current;
    o.base = PLACES[place] + ARM_AT[place][0];
    if (place === 'play') followRound(state, c, o);
    else {
      const testing = place === 'build' && exam?.running;
      o.light = testing ? 1 : place === 'lens' ? 0.3 : 0;
      o.pace = testing ? 13 : 5;
      if (testing) {
        const [x, , z] = examAt(Math.min(EXAM.length - 1, exam.rounds.length));
        o.tip.set(PLACES.build + x, 1.9, z);
      } else if (place === 'lens') o.tip.set(PLACES.lens - 2.4, 5.2, -0.4);
      else if (place === 'build') o.tip.set(PLACES.build + 6.6, 2.4, -2.9);
      else o.tip.set(o.base + 1.2, 3.4, -1.4);
    }
  }, -1);
  const seen = useRef(new Set<Place>());
  seen.current.add(place);
  const live = !autoPlaying && phase !== 'grading';
  return (
    <group>
      <Shop />
      <RobotArm order={order} />
      <PlayStation state={state} dispatch={dispatch} clock={clock} live={live && act === 'play'} />
      {/* each place is built when the player first gets there and then stays */}
      {seen.current.has('lens') ? <group position={[PLACES.lens, 0, 0]}><LensStation state={state} dispatch={dispatch} live={live && place === 'lens'} /></group> : null}
      {seen.current.has('galaxy') ? <group position={[PLACES.galaxy, 0, 0]}><GalaxyStation state={state} dispatch={dispatch} live={live && place === 'galaxy'} /></group> : null}
      {seen.current.has('build') ? <group position={[PLACES.build, 0, 0]}><BuildStation state={state} dispatch={dispatch} live={live && place === 'build'} /></group> : null}
    </group>
  );
}
