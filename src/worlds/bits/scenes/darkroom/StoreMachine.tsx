import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { PushButton, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { RUN_LENGTH, STORAGE_BY_ID, checkTower, formatLatency, humanScale, runAccesses, type StorageId } from '../../engine/storage.ts';
import { D06_CACHE, D06_ROUNDS, d06RoundState, type D06Action, type D06State } from '../../levels/D06.runtime.ts';
import { Building, widthOf, type FloorLook } from './Building.tsx';
import { FilmDesk, FilmTable, ShelfNote, useLaying } from './FilmDesk.tsx';
import { packedFilm, rawFilm } from './films.ts';
import { BUILDING_Z, CONTROL, DESK_AT, FLOOR, SIDE_X, floorY, swapsBetween } from './geometry.ts';
import { Hoist } from './Hoist.tsx';
import { BEAM } from './layout.ts';
import { Negative } from './Negative.tsx';
import { LIT, LitPlate } from './parts.tsx';
import { Queue, QueueRack, Shaft, usePlayback } from './Requests.tsx';
import { TimeRuler, TimeTable, TimeTape } from './TimeDesk.tsx';

/* ---------------- the machine ---------------- */

const film = new THREE.CylinderGeometry(0.4, 0.4, 0.22, 44).rotateX(Math.PI / 2);
const filmHub = new THREE.CylinderGeometry(0.16, 0.16, 0.26, 28).rotateX(Math.PI / 2);
/** The packed picture, wound up in its can. */
export function Reel() {
  return (
    <group>
      <mesh geometry={film} material={material('brass', '#e0b566')} castShadow />
      <mesh geometry={film} material={material('plastic', '#10151b')} scale={[0.86, 0.86, 1.06]} />
      <mesh geometry={filmHub} material={LIT.amber} />
    </group>
  );
}

const REEL_AT = [0.75, 0.02, 1.02] as const;
/** Where in the room the film stands: at the left of its floor. */
export const homeSpot = (s: D06State, x: number) => [x + FLOOR.right - widthOf(s.home) + REEL_AT[0], floorY(s.order.indexOf(s.home)) + REEL_AT[1], BUILDING_Z + REEL_AT[2]] as const;

export interface StoreProps {
  readonly x: number;
  readonly state: D06State;
  readonly index: number;
  readonly live: boolean;
  readonly closing: boolean;
  /** The packed film has arrived from the sorting table. */
  readonly stored: boolean;
  readonly grade: GradeResult | null;
  /** Field width chosen on the sorting table. */
  readonly rleBits: number;
  readonly send: (a: D06Action) => void;
}

export function StoreMachine({ x, state, index, live, closing, stored, grade, rleBits, send }: StoreProps) {
  const { round, order, timed, hitRate } = state;
  const here = index === 2;
  const queueing = here && round === 1 && !closing;
  const measured = state.runs[state.runs.length - 1] === hitRate;
  const run = useMemo(() => (measured ? runAccesses(hitRate, D06_CACHE.hitNs, D06_CACHE.missNs) : null), [measured, hitRate]);
  const { playing, tenth } = usePlayback(run, state.sent);

  // someone walks down with a stopwatch: each floor gives up its number in turn
  const walked = useLaying(timed ? FLOOR.count : 0, `${timed}`, 2.6);
  const visit = timed && walked < FLOOR.count ? walked : null;
  const tower = checkTower(order);
  const bad = timed && walked >= FLOOR.count && !tower.ok ? tower.firstBad : -1;
  const looks = useMemo(() => {
    const out: Partial<Record<StorageId, FloorLook>> = {};
    if (closing) for (const id of order) out[id] = { note: STORAGE_BY_ID[id].volatile ? '断电就没了' : '断电还在', tone: id === state.home ? 'hit' : 'plain' };
    else if (round === 0 && bad >= 0) for (const i of [bad, bad + 1]) out[order[i]] = { tone: 'bad' };
    return out;
  }, [closing, order, round, bad, state.home]);

  const move = (from: number, to: number) => {
    for (const i of swapsBetween(from, to)) send({ type: 'swap', index: i });
  };
  const deskIn = queueing || (closing && here);
  const films = useMemo(() => [rawFilm(state.pixels, `原来的图，一格一位，共 ${state.pixels.length} 位`), packedFilm(state.pixels, rleBits, `卷成游程，每组 1 + ${rleBits} 位`)], [state.pixels, rleBits]);

  return (
    <group position={[x, 0, 0]}>
      <group position={[0, 0, BUILDING_Z]}>
        <Building
          order={order}
          live={live && (round === 0 || closing)}
          timed={closing || timed}
          looks={looks}
          onMove={move}
          onTap={closing ? (id) => (sfx('relay', { pitch: 0.8 }), send({ type: 'place', id })) : undefined}
          home={stored ? { id: state.home, thing: <group position={[REEL_AT[0] - widthOf(state.home) / 2, REEL_AT[1], REEL_AT[2]]}><Reel /></group> } : undefined}
        />
        {/* the rock it stands on */}
        <Block mat="granite" tint="#8b8782" size={[FLOOR.max + 2.1, FLOOR.base - 0.04, 3.2]} position={[FLOOR.right - FLOOR.max / 2 + 0.6, FLOOR.base / 2 - 0.02, 0]} bevel={0.1} />
        <LitPlate position={[FLOOR.right - FLOOR.max / 2 + 0.6, 0.9, 1.66]} width={7} height={0.5} lines={[{ text: timed ? (tower.ok ? '越往下，越慢、越大、越便宜' : tower.reason) : '拖动楼层换位置，或者先后点两层', size: 0.42 }]} />
      </group>
      <Shaft playing={playing} order={order} visit={visit} />

      <Hoist down={!here || (round === 0 && !closing)}>
        <HumanBoard order={order} known={walked} timed={timed} />
      </Hoist>
      <Hoist down={queueing}>
        <QueueRack>
          <Queue playing={playing} waiting={!run || tenth < 10} />
        </QueueRack>
      </Hoist>
      <Hoist down={here && closing}>
        <group position={[SIDE_X + 0.1, BEAM.y - 2.55, BEAM.z]}>
          <Negative pixels={state.pixels} size={3.3} onPaint={closing ? (i) => send({ type: 'paint', index: i }) : undefined} />
        </group>
      </Hoist>

      {/* the same picture, from the first minute: it is what the building is for */}
      <Hoist down={here && !closing}>
        <group position={[-9.1, 5.7, BEAM.z]}>
          <Negative pixels={state.pixels} size={1.75} />
          <LitPlate
            position={[0, -1.76, 0.1]}
            width={3.3}
            height={0.94}
            lines={[
              { text: '上一幕卷好的图', size: 0.4 },
              { text: timed ? `取一次要 ${formatLatency(STORAGE_BY_ID[state.home].latencyNs)}` : `先放在${STORAGE_BY_ID[state.home].name}`, size: 0.4, color: '#e9d9b6' },
            ]}
          />
        </group>
      </Hoist>

      <group position={[SIDE_X, 0, 0.7]}>
        <Block mat="iron" size={[3.4, 1.5, 1.4]} position={[0, 0.72, 0]} rotation={[0.14, 0, 0]} bevel={0.08} />
        <PushButton position={[0, 1.48, 0.1]} rotation={[0.14, 0, 0]} radius={0.44} color="#c8391e" lit={!timed} disabled={!live || round !== 0 || closing} onPress={() => send({ type: 'time' })} />
        <LitPlate position={[0, 0.9, 0.78]} width={2.9} height={0.44} lines={[{ text: timed ? '再走一趟' : '逐层计时', size: 0.4 }]} />
      </group>

      <Trolley on={!deskIn} side={-1}>
        <TimeRuler order={order} known={timed ? walked : 0} />
      </Trolley>
      <Trolley on={deskIn}>
        <FilmDesk position={DESK_AT} shelf={closing ? <ClosingShelf state={state} /> : <RateShelf state={state} live={live && queueing} running={tenth < 10} send={send} />}>
          {closing ? (
            <FilmTable films={films} shown={films[1].cells.length} />
          ) : (
            <>
              <TimeTable state={state} run={run} tenth={tenth} />
              <TimeTape run={run} playing={playing} />
            </>
          )}
        </FilmDesk>
      </Trolley>
      {closing ? null : (
        <CardBoard position={[-8.9, 2.2, 0]} rotation={[-0.2, 0.3, 0]} cards={D06_ROUNDS.map((label, i) => ({ label, state: d06RoundState(state, i, grade) }))} value={round} live={live} onPick={(i) => send({ type: 'selectRound', index: i })} />
      )}
    </group>
  );
}

/** The viewing desk is on wheels: it rolls up to the building when there is something to lay on it. */
function Trolley({ on, side = 1, children }: { on: boolean; side?: 1 | -1; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(on ? 0 : 1, 22, 8.6);
  useFrame(() => {
    ref.current!.position.x = k.current * 16.5 * side;
    ref.current!.visible = k.current < 0.985;
  });
  return <group ref={ref}>{children}</group>;
}

/** The same waits on a human scale. */
function HumanBoard({ order, known, timed }: { order: readonly StorageId[]; known: number; timed: boolean }) {
  return (
    <group position={[SIDE_X, 4.55, BEAM.z]}>
      <LitPlate
        position={[0, 0, 0]}
        width={3.9}
        height={3.9}
        lines={[
          { text: '要是寄存器只要 1 秒', size: 0.42, color: '#e9d9b6' },
          ...order.map((id, i) => ({ text: timed && i < known ? `${STORAGE_BY_ID[id].name}　${humanScale(STORAGE_BY_ID[id].latencyNs)}` : `${STORAGE_BY_ID[id].name}　？`, size: 0.5, color: timed && i < known ? '#ffc65a' : '#7d725f' })),
        ]}
      />
      {[-1.4, 1.4].map((s) => (
        <mesh key={s} material={material('steel')} position={[s, 2.32, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.6, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function RateShelf({ state, live, running, send }: { state: D06State; live: boolean; running: boolean; send: (a: D06Action) => void }) {
  const set = (value: number) => send({ type: 'setHitRate', value: Math.max(0, Math.min(100, value)) });
  return (
    <group>
      <Slider position={[CONTROL.rate.x, 0, 0.05]} length={CONTROL.rate.length} steps={101} value={state.hitRate / 100} disabled={!live} onChange={(v) => set(Math.round(v * 100))} />
      <ShelfNote x={CONTROL.rate.x} text={`命中率 ${state.hitRate}%`} lit />
      <PushButton position={[CONTROL.less, 0, 0.05]} radius={0.22} color="#8a8272" disabled={!live || state.hitRate === 0} onPress={() => set(state.hitRate - 1)} />
      <ShelfNote x={CONTROL.less} text="减 1" />
      <PushButton position={[CONTROL.more, 0, 0.05]} radius={0.22} color="#8a8272" disabled={!live || state.hitRate === 100} onPress={() => set(state.hitRate + 1)} />
      <ShelfNote x={CONTROL.more} text="加 1" />
      <PushButton position={[CONTROL.send, 0, 0.05]} radius={0.32} color="#c8391e" lit={!running} disabled={!live} onPress={() => send({ type: 'send' })} />
      <ShelfNote x={CONTROL.send} text={running ? '正在送' : `送出 ${RUN_LENGTH} 次`} />
    </group>
  );
}

function ClosingShelf({ state }: { state: D06State }) {
  const l = STORAGE_BY_ID[state.home];
  return (
    <group>
      <ShelfNote x={-2.9} text={`住在${l.name}，取一次要 ${formatLatency(l.latencyNs)}`} lit />
      <ShelfNote x={3.1} text="点楼层搬家，点图板改像素" />
    </group>
  );
}
