import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { sfx } from '../../../platform/audio/sfx.ts';
import { PROBE_NAME, PROBES, type SoundAction, type SoundState } from '../model.ts';
import { RIG_AT } from './layout.ts';

/** Three lamps on top of the screen, one for each thing to take apart. Press one to walk there. */
export function Signs({ state, live, dispatch }: { state: SoundState; live: boolean; dispatch: (a: SoundAction) => void }) {
  return (
    <group position={[RIG_AT[0], RIG_AT[1] + 3.08, RIG_AT[2] - 0.2]}>
      {PROBES.map((p, i) => (
        <Lamp key={p} x={(i - 1) * 3.02} text={`${state.shown[p] ? '✓ ' : ''}${PROBE_NAME[p]}`} on={state.probe === p} live={live} onPress={() => dispatch({ type: 'probe', probe: p })} />
      ))}
    </group>
  );
}
function Lamp({ x, text, on, live, onPress }: { x: number; text: string; on: boolean; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live && !on);
  return (
    <group position={[x, 0, 0]} {...handlers} onClick={live && !on ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPress())) : undefined}>
      <Block mat="brass" size={[2.82, 0.72, 0.36]} bevel={0.07} />
      {/* lit from behind: the studio lamp close by must not wash the words out */}
      <mesh position={[0, 0, 0.183]}>
        <planeGeometry args={[2.62, 0.52]} />
        <meshBasicMaterial color={on ? '#7a3208' : hot ? '#3d2716' : '#1d120a'} toneMapped={false} />
      </mesh>
      <Engraving glow text={text} height={0.44} weight={700} color={on ? '#fff0d2' : hot ? '#f0cf9c' : '#c9a97c'} position={[0, 0, 0.19]} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="blackSteel" size={[0.1, 0.4, 0.1]} position={[s * 0.9, -0.45, 0]} bevel={0.02} cast={false} />
      ))}
    </group>
  );
}
