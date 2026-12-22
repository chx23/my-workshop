import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import { Block, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { TONE_IDS, TONE_NAME } from '../engine/wave.ts';
import { perSecond, PLAY_BITS, PLAY_RATES, slideNote, take, teethOf, thousands, type SoundAction, type SoundState } from '../model.ts';
import { Console, Fader, Key, Plate } from './desk.tsx';
import { RIG, RIG_AT, ROOM, SWEEP_SECONDS } from './layout.ts';
import { Microphone } from './Microphone.tsx';
import { Readout, Rig } from './Rig.tsx';
import { Scope } from './Scope.tsx';
import { OnAir, Spot } from './Studio.tsx';
import { packRadius, TapeReel } from './TapeReel.tsx';

type Go = (a: SoundAction) => void;
const MIC = [-6.3, 4.35, -2.9] as const;
const TAPE_Y = RIG_AT[1] + RIG.tape;

export function readout(s: SoundState): DisplayLine[] {
  if (s.sweeping) return [{ text: '正在录音', size: 0.44, color: '#ff8b6e' }, { text: '量一下高度，记一个数', size: 0.31, color: '#e3cfae' }];
  if (s.mic === 'ask') return [{ text: '录 2 秒你的声音', size: 0.44 }, { text: '只留在本机内存，不上传', size: 0.31, color: '#e3cfae' }];
  if (s.mic === 'on') return [{ text: '正在听', size: 0.44, color: '#ff8b6e' }, { text: '两秒就好', size: 0.31, color: '#e3cfae' }];
  if (typeof s.mic === 'object') return [{ text: '话筒没有打开', size: 0.44, color: '#ff8b6e' }, { text: '用现成的音色也能玩', size: 0.31, color: '#e3cfae' }];
  const slide = slideNote(s);
  if (slide) return [{ text: slide[0], size: 0.4 }, { text: slide[1], size: 0.31, color: '#e3cfae' }];
  if (!s.taped) return [s.source === 'mic' ? { text: '你的声音，其中 4 毫秒', size: 0.44 } : { text: '捏一捏这根弦', size: 0.44 }, { text: '再按录音', size: 0.31, color: '#e3cfae' }];
  return [
    { text: `一秒 ${thousands(perSecond(s))} 字节`, size: 0.44 },
    { text: `信噪比 ${take(s).db.toFixed(1)} 分贝`, size: 0.31, color: '#e3cfae' },
  ];
}

/** The tape from the last roller to the wound pack, seen from the front as a narrow band. */
function Leader({ from, reel, fill }: { from: readonly [number, number, number]; reel: readonly [number, number, number]; fill: number }) {
  // touches the pack on its far side
  const r = packRadius(fill), dx = reel[0] - from[0], dz = reel[2] - r - from[2];
  const len = Math.hypot(dx, dz);
  return <Block mat="plastic" tint="#3a2014" size={[len, 0.52, 0.02]} position={[from[0] + dx / 2, from[1], from[2] + dz / 2]} rotation={[0, -Math.atan2(dz, dx), 0]} bevel={0.005} cast={false} />;
}

export function PlayStation({ state, dispatch, live, active, sweep }: { state: SoundState; dispatch: Go; live: boolean; active: boolean; sweep: RefObject<number> }) {
  const { sweeping, taped, listen, mic } = state;
  const pace = useRef(0);
  const sounding = listen?.what === 'digital';
  const lines = useMemo(() => readout(state), [state]);
  // the more bytes a second, the more tape
  const fill = taped || sweeping ? 0.25 + 0.75 * Math.sqrt(perSecond(state) / 48_000) : 0.12;
  const reel = [7.35, TAPE_Y, -0.75] as const;
  useFrame(() => {
    pace.current = sweeping ? 1.5 : sounding ? 3.4 : 0;
  });
  const codes = taped || sweeping === 'string' ? take(state).codes : null;
  const at = (list: readonly number[], v: number) => list.indexOf(v) / (list.length - 1);
  const pick = <T extends number>(list: readonly T[], v: number) => list[Math.round(v * (list.length - 1))];
  const free = live && !sweeping && mic !== 'on';
  return (
    <group>
      <Spot position={[MIC[0] + 0.35, 8.2, MIC[2] + 0.7]} drop={9.6} spread={2.5} />
      <Microphone position={[...MIC]} rotation={[0.05, 0.5, 0]} live={state.source === 'mic'} />
      <Rig shape={state.shape} teeth={teethOf(state)} bits={state.bits} codes={codes} sweep={sweep} seconds={SWEEP_SECONDS.string} live={free} running={sounding} onBend={(shape) => dispatch({ type: 'bend', shape, root: state.root })} />
      <OnAir position={[RIG_AT[0], 6.5, ROOM.wall + 0.72]} lit={sweeping !== null} />

      {/* the recorder: one open reel on its cabinet, fed by the tape under the string */}
      <group position={[7.35, 0, -0.75]}>
        <Block mat="walnut" tint="#c0a68c" size={[3.5, TAPE_Y - 0.6 - ROOM.floor, 3.2]} position={[0, (TAPE_Y - 0.6 + ROOM.floor) / 2, 0]} bevel={0.08} />
        <Block mat="aluminium" tint="#b4b8bb" size={[3.3, 0.14, 3.0]} position={[0, TAPE_Y - 0.54, 0]} bevel={0.04} />
        <mesh material={material('steel')} position={[0, TAPE_Y - 0.4, 0]}>
          <cylinderGeometry args={[0.3, 0.34, 0.2, 32]} />
        </mesh>
      </group>
      <TapeReel position={[...reel]} fill={fill} pace={pace} />
      <Leader from={[RIG_AT[0] + RIG.width / 2 + 0.34, TAPE_Y, RIG_AT[2] + 0.2]} reel={reel} fill={fill} />
      <Readout lines={lines} />

      <Scope position={[-5.35, 0, 1.75]} rotation={[0, 0.34, 0]} scale={0.86} active={active} />

      <Console width={12} x={3.15}>
        {TONE_IDS.map((id, i) => (
          <Key key={id} position={id === 'slide' ? [4.63, 0, -0.32] : [-1.95 + i * 1.62, 0, -1.2]} width={id === 'slide' ? 1.68 : 1.48} text={TONE_NAME[id]} on={state.source === id} disabled={!free} onPress={() => dispatch({ type: 'tone', id })} />
        ))}
        <Key position={[-1.95 + 4 * 1.62 + 0.1, 0, -1.2]} width={1.68} text="我的声音" on={mic !== 'off' || state.source === 'mic'} color="#ff5b46" disabled={!free} onPress={() => dispatch({ type: 'mic', to: mic === 'ask' ? 'off' : 'ask' })} />
        <Fader position={[-1.75, 0, 0.42]} length={1.6} value={at(PLAY_RATES, state.rate)} steps={PLAY_RATES.length} disabled={!free} onChange={(v) => dispatch({ type: 'rate', value: pick(PLAY_RATES, v) })} />
        <Plate lit text={`每秒量 ${thousands(state.rate)} 次`} position={[0.1, 0.06, 0.62]} width={2.75} />
        <Fader position={[2.5, 0, 0.42]} length={1.6} value={at(PLAY_BITS, state.bits)} steps={PLAY_BITS.length} color="#3f9fc0" disabled={!free} onChange={(v) => dispatch({ type: 'bits', value: pick(PLAY_BITS, v) })} />
        <Plate lit text={`分 ${2 ** state.bits} 级`} position={[3.92, 0.06, 0.62]} width={1.8} />
        <Key position={[7.3, 0, -1.2]} width={1.9} text={mic === 'ask' ? '开始' : '录音'} on={sweeping !== null || mic === 'on'} color="#ff5b46" disabled={!free} onPress={() => dispatch(mic === 'ask' ? { type: 'mic', to: 'on' } : { type: 'record' })} />
        <Key position={[7.3, 0, -0.32]} width={1.9} text="放原声" on={listen?.what === 'original'} disabled={!free} onPress={() => dispatch({ type: 'listen', what: 'original' })} />
        <Key position={[7.3, 0, 0.56]} width={1.9} text="放数字声" on={sounding} color="#5fe3f2" disabled={!free || !taped} onPress={() => dispatch({ type: 'listen', what: 'digital' })} />
      </Console>
    </group>
  );
}
