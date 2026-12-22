import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Crank } from '../../../platform/three/kit/handling.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { changed, CUT, FRAMES, movie, PIXELS, rawBytes } from '../engine/movie.ts';
import { claimNote, percent, thousands, type VideoAction, type VideoState } from '../model.ts';
import { Cinema } from './Cinema.tsx';
import { Desk, Key, Plate } from './desk.tsx';
import { endOf, filmHeight, LONG, poseAt, STRIP_Y } from './layout.ts';
import { bar, Tags } from './Marks.tsx';
import { fillPictures, fillSheet, makeSheet } from './sheet.ts';
import { Slate, type SlateLine } from './Slate.tsx';
import { Band, Gate, sightPlane, Strip, useSight } from './Strip.tsx';
import { useRoll, useShown } from './useRoll.ts';

export interface StationProps {
  readonly state: VideoState;
  readonly dispatch: (a: VideoAction) => void;
  /** Hands may touch it. */
  readonly live: boolean;
  /** The player stands here. */
  readonly active: boolean;
}

function sheets() {
  const pictures = makeSheet(), less = makeSheet(), film = movie();
  fillPictures(pictures, film);
  // white where a pixel differs from the picture before, black where it is the same
  fillSheet(less, FRAMES, (i, p) => (i && film[i][p] !== film[i - 1][p] ? 255 : 0));
  return { pictures, less };
}
const END = endOf(LONG), HIGH = filmHeight(LONG);

/** One second on a reel. A hand takes the end of the film and walks away with it. */
export function PlayStation({ state: s, dispatch, live, active }: StationProps) {
  const { pictures, less } = useParts(sheets);
  const roll = useRoll(s, active);
  const [held, setHeld] = useState<number | null>(null);
  const pull = useSpring(held ?? s.out, held === null ? 90 : 420, held === null ? 17 : 36);
  const out = useRef(s.out), offset = useRef(0), turned = useRef(0);
  useFrame(() => {
    turned.current += (pull.current - out.current) * 0.7;
    out.current = Math.max(1, Math.min(FRAMES, pull.current));
    offset.current = FRAMES - out.current;
  }, -1);
  const mode = s.view === 'less' ? 1 : 0;
  const look = (i: number) => {
    const at = i - (FRAMES - s.out);
    if (at >= 0) dispatch({ type: 'look', at });
  };
  const at = useShown(s, roll), n = changed(at), note = claimNote(s);
  const lines: SlateLine[] =
    s.view === 'less' && at > 0
      ? [
          { text: `和第 ${at} 张比` },
          { text: '变了', value: `${thousands(n)} 个像素`, tone: at === CUT ? '#f08a74' : '#66cdd6' },
          { text: '占整张的', value: percent(n, PIXELS), tone: at === CUT ? '#f08a74' : '#66cdd6', big: true },
          ...(note ? [{ text: note.text, tone: note.right ? '#8fdc9b' : '#e8bf6e' }] : []),
        ]
      : [
          { text: '96 × 72 × 8 位 ÷ 8' },
          { text: '一张', value: `${thousands(rawBytes(1))} 字节` },
          { text: `${s.out} 张`, value: `${thousands(rawBytes(s.out))} 字节`, tone: '#e8bf6e' },
          ...(note?.right && s.run === null ? [{ text: note.text, tone: '#8fdc9b' }] : []),
        ];
  const crank = useRef(0);
  return (
    <group>
      <Cinema pictures={pictures} less={less} mode={mode} masked now={roll.now} running={s.run !== null} turns={roll.turns} />
      <Slate head={`第 ${at + 1} 张`} lines={lines} runs={active ? s.runs : 0} />
      <Strip track={LONG} out={out} pictures={pictures} less={less} mode={mode} masked now={roll.now} free />
      <Band track={LONG} live={live && s.out > 1} onPick={look} />
      <Gate track={LONG} now={roll.now} offset={offset} />
      <Numbers out={s.out} />
      <Supply out={s.out} turned={turned} />
      <Clamp out={out} live={live} held={held !== null} onHold={setHeld} onPull={(to) => dispatch({ type: 'pull', to })} fresh={s.out < 2} />
      <Rail />
      <Desk width={15.4}>
        <Crank
          position={[-5.9, 0.02, 0.25]}
          radius={0.8}
          angle={(s.at / 6) * Math.PI * 2}
          disabled={!live || s.out < 2}
          onTurn={(d) => {
            crank.current += (d / (Math.PI * 2)) * 6;
            const step = Math.trunc(crank.current);
            if (!step) return;
            crank.current -= step;
            dispatch({ type: 'look', at: s.at + step });
          }}
          onRelease={() => (crank.current = 0)}
        />
        <Plate text="手柄" position={[-4.25, 0.06, 0.4]} width={0.95} />
        <Key position={[-1.0, 0, 0.1]} text={s.run === null ? '放映' : '停'} width={1.5} on={s.run !== null} call={!s.watched && s.out === FRAMES} disabled={!live || s.out < 2} onPress={() => dispatch({ type: s.run === null ? 'run' : 'halt' })} />
        <Key position={[1.75, 0, 0.1]} text="看画面" width={1.75} on={s.view === 'picture'} disabled={!live} onPress={() => dispatch({ type: 'view', view: 'picture' })} />
        <Key position={[3.85, 0, 0.1]} text="看变化" width={1.75} on={s.view === 'less'} color="#57e3f0" call={s.watched && s.view === 'picture'} disabled={!live || s.out < 2} onPress={() => dispatch({ type: 'view', view: 'less' })} />
        <Key position={[6.25, 0, 0.1]} text="就是这一张" width={2.3} on={s.claim === CUT} color="#8fdc9b" disabled={!live || s.view === 'picture' || s.at < 1 || s.run !== null} onPress={() => dispatch({ type: 'claim' })} />
      </Desk>
    </group>
  );
}

/** The number of every fifth picture, printed on the margin under the film. */
function Numbers({ out }: { out: number }) {
  const tags = Array.from({ length: FRAMES }, (_, i) => {
    const at = i - (FRAMES - out);
    return at >= 0 && (at === 0 || (at + 1) % 5 === 0) ? { text: String(at + 1), tone: '#c7d0d3' } : {};
  });
  return <Tags track={LONG} tags={tags} y={STRIP_Y - HIGH / 2 - 0.42} />;
}

/** The feed plate: the rest of the second, wound on its core, lying on a turning plate. */
function Supply({ out, turned }: { out: number; turned: { readonly current: number } }) {
  const p = poseAt(END), g = useRef<THREE.Group>(null), pack = useRef<THREE.Mesh>(null);
  const r = useSpring(Math.sqrt(0.36 ** 2 + (1.06 ** 2 - 0.36 ** 2) * (1 - out / FRAMES)), 80, 18);
  useFrame(() => {
    g.current!.rotation.y = -turned.current;
    pack.current!.scale.set(r.current, 1, r.current);
  });
  const low = -HIGH / 2 - 0.1;
  return (
    <group position={[p.x + 0.16, STRIP_Y, p.z]} rotation={[0, p.yaw, 0]}>
      <mesh material={material('steel')} castShadow position={[0, 0, -0.1]}>
        <cylinderGeometry args={[0.11, 0.11, HIGH + 0.2, 24]} />
      </mesh>
      <group position={[0.1, 0, -1.2]}>
        <group ref={g}>
          <mesh material={material('aluminium')} position={[0, low, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[1.22, 1.22, 0.07, 64]} />
          </mesh>
          <mesh material={material('blackSteel')} castShadow>
            <cylinderGeometry args={[0.34, 0.34, HIGH + 0.1, 32]} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <Block key={i} mat="brass" size={[0.52, 0.05, 0.07]} position={[0, HIGH / 2 + 0.07, 0]} rotation={[0, (i * Math.PI) / 3, 0]} bevel={0.02} cast={false} />
          ))}
        </group>
        <mesh ref={pack} material={material('plastic', '#3a1f0d')} castShadow>
          <cylinderGeometry args={[1, 1, HIGH * 0.96, 72]} />
        </mesh>
        <mesh material={material('steel')} position={[0, low - 1.5, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.2, 2.9, 24]} />
        </mesh>
      </group>
      <Block mat="blackSteel" size={[0.3, 0.12, 1.5]} position={[0.03, low - 0.12, -0.6]} bevel={0.04} />
    </group>
  );
}

/** The curved rail on which the clamp is pulled. */
function Rail() {
  const g = useParts(() => bar(LONG, 0.72, 0.84, -0.09, 0.09, 0.3));
  return (
    <group>
      <mesh geometry={g} material={material('steel')} castShadow receiveShadow />
      {[-0.98, -0.33, 0.33, 0.98].map((k) => {
        const p = poseAt(k * END);
        return <Block key={k} mat="blackSteel" size={[0.16, 4.1, 0.16]} position={[p.x, -1.35, p.z]} bevel={0.04} />;
      })}
    </group>
  );
}

/** The brass clamp at the end of the film. Pull it and the reel gives way. */
function Clamp({ out, live, held, fresh, onHold, onPull }: { out: { readonly current: number }; live: boolean; held: boolean; fresh: boolean; onHold: (n: number | null) => void; onPull: (n: number) => void }) {
  const g = useRef<THREE.Group>(null), root = useRef<THREE.Group>(null), arrow = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live), sight = useSight();
  const along = () => END - out.current * LONG.pitch;
  useFrame(({ clock }) => {
    const p = poseAt(along());
    g.current!.position.set(p.x, STRIP_Y, p.z);
    g.current!.rotation.y = p.yaw;
    arrow.current!.visible = fresh && live && !held;
    arrow.current!.position.x = -0.75 - 0.12 * Math.sin(clock.elapsedTime * 3);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const r = root.current!, grip = sight(r, e.point).s - along();
    let sent = -1;
    start(e, {
      plane: sightPlane(r),
      move(p) {
        const n = Math.max(1, Math.min(FRAMES, (END - (sight(r, p).s - grip)) / LONG.pitch)), to = Math.round(n);
        onHold(n);
        if (to === sent) return;
        if (sent > 0) sfx('tick', { gain: 0.4, pitch: 0.8 + to / 60 });
        onPull((sent = to));
      },
      finish: () => onHold(null),
    });
  };
  return (
    <group ref={root}>
      <group ref={g}>
        <group {...handlers} onPointerDown={live ? down : undefined}>
          <mesh visible={false} position={[-0.1, 0, 0.3]}>
            <boxGeometry args={[1.1, HIGH + 0.9, 0.6]} />
          </mesh>
          <Block mat="brass" tint={hot || held ? '#f0c983' : undefined} size={[0.2, HIGH + 0.22, 0.2]} position={[-0.06, 0, 0]} bevel={0.05} />
          <Block mat="steel" size={[0.16, HIGH * 0.8, 0.26]} position={[0.04, 0, 0]} bevel={0.04} />
          <mesh position={[-0.06, HIGH / 2 + 0.3, 0]} castShadow>
            <sphereGeometry args={[0.17, 24, 18]} />
            <meshPhysicalMaterial color="#d8542c" emissive="#d8542c" emissiveIntensity={hot || held ? 0.7 : 0.15} roughness={0.35} clearcoat={1} />
          </mesh>
        </group>
        <mesh material={material('steel')} position={[-0.06, -HIGH / 2 - 0.95, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 1.75, 16]} />
        </mesh>
        <Block mat="blackSteel" size={[0.5, 0.2, 0.34]} position={[-0.06, 0.86 - STRIP_Y, 0]} bevel={0.05} />
        <group ref={arrow} position={[-0.7, 0, 0.1]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <coneGeometry args={[0.2, 0.4, 3]} />
            <meshBasicMaterial color="#ffd27a" toneMapped={false} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
