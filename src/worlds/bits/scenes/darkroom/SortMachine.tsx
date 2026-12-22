import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Crank, Slider } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { COURSE_RLE_IMAGE, huffmanCodes, rleEncode } from '../../engine/compression.ts';
import { D05_PUZZLES, RLE_CHOICES, RLE_ROUND, d05RoundLabel, d05RoundState, optimalCost, type D05Action, type D05State } from '../../levels/D05.runtime.ts';
import { FilmDesk, FilmTable, ShelfNote, useLaying } from './FilmDesk.tsx';
import { forestFilms, packedFilm, rawFilm, wasteOf } from './films.ts';
import { Forest } from './Forest.tsx';
import { CONTROL, DESK_AT, stripAt } from './geometry.ts';
import { Hoist } from './Hoist.tsx';
import { BEAM } from './layout.ts';
import { Negative } from './Negative.tsx';
import { LitPlate } from './parts.tsx';

const RAW = COURSE_RLE_IMAGE.length;

const STRIP = 4.1;
/** One test strip per field width. Its length is the size of the packed picture. */
function TestStrip({ k, index, tried, current, live, onPick }: { k: number; index: number; tried: boolean; current: boolean; live: boolean; onPick: () => void }) {
  const total = useMemo(() => rleEncode(COURSE_RLE_IMAGE, k).totalBits, [k]);
  const { hot, handlers } = useHot(live && !current);
  const film = useRef<THREE.Group>(null);
  const long = useSpring(tried ? total / RAW : 0, 60, 12);
  const out = useSpring(current ? 1 : hot ? 0.5 : 0, 200, 20);
  const plate = useRef<THREE.Group>(null);
  useFrame(() => {
    film.current!.scale.y = Math.max(0.001, long.current);
    film.current!.visible = long.current > 0.01;
    plate.current!.position.z = stripAt(index)[2] + out.current * 0.28;
  });
  return (
    <group ref={plate} position={[...stripAt(index)]} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="brass" tint={current ? '#ffdf94' : hot ? '#e9c583' : undefined} size={[0.86, 0.5, 0.2]} bevel={0.05} />
      <Engraving glow text={`${k} 位`} height={0.4} weight={700} color={current ? '#2a1806' : '#ffe9bd'} position={[0, 0, 0.105]} />
      <mesh material={material('steel')} position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 0.5, 8]} />
      </mesh>
      <mesh visible={false} position={[0, -STRIP / 2, 0]}>
        <boxGeometry args={[0.9, STRIP + 0.4, 0.3]} />
      </mesh>
      <group ref={film} position={[0, -0.25, 0]}>
        <group position={[0, -STRIP / 2, 0]}>
          <Block mat="plastic" tint="#0d1116" size={[0.62, STRIP, 0.03]} bevel={0.01} />
          <Painting
            lit
            width={0.56}
            height={STRIP}
            px={90}
            position={[0, 0, 0.018]}
            deps={[total]}
            draw={(c, w, h) => {
              c.fillStyle = '#131920';
              c.fillRect(0, 0, w, h);
              for (let i = 0; i < total; i += 1) {
                const y = (i * h) / total;
                c.fillStyle = i % (k + 1) === 0 ? '#e8c36a' : '#54718c';
                c.fillRect(w * 0.2, y + 1.2, w * 0.6, h / total - 2.4);
              }
            }}
          />
        </group>
      </group>
      {tried ? (
        <group position={[0, -0.25 - (STRIP * total) / RAW - 0.27, 0.03]}>
          <Block mat="paper" tint="#e2c688" size={[0.66, 0.42, 0.05]} bevel={0.02} />
          <Engraving text={String(total)} mono height={0.42} weight={700} color="#1c1206" position={[0, 0, 0.03]} />
        </group>
      ) : null}
    </group>
  );
}

export function SortMachine({ x, state, index, live, grade, send }: { x: number; state: D05State; index: number; live: boolean; grade: GradeResult | null; send: (a: D05Action) => void }) {
  const { round, rleBits, wound } = state;
  const isRle = round === RLE_ROUND;
  const puzzle = D05_PUZZLES[Math.min(round, D05_PUZZLES.length - 1)];
  const roots = state.forests[Math.min(round, D05_PUZZLES.length - 1)];
  const films = useMemo(() => {
    if (!isRle) return forestFilms(puzzle, roots, optimalCost(puzzle));
    const raw = rawFilm(COURSE_RLE_IMAGE, `原来的图，一行接一行：一格一位，共 ${RAW} 位`);
    if (rleBits === null) return [raw, { caption: '卷成游程', cells: [], end: '先选一个长度字段，再摇手柄' }];
    if (!wound) return [raw, { caption: `每组：1 位颜色，加 ${rleBits} 位长度`, cells: [], end: '猜好了就摇手柄，看它卷成多长' }];
    const w = wasteOf(COURSE_RLE_IMAGE, rleBits);
    const why = [w.repeat ? `橙 ${w.repeat} 位：装不下，另开一组` : '', w.idle ? `红 ${w.idle} 位：字段太长，空着` : ''].filter(Boolean).join('。');
    return [raw, packedFilm(COURSE_RLE_IMAGE, rleBits, `每组 1 + ${rleBits} 位。${why}`)];
  }, [isRle, puzzle, roots, rleBits, wound]);
  const last = films[films.length - 1].cells.length;
  const shown = useLaying(last, isRle ? `${rleBits}:${wound}` : roots, isRle ? 2.2 : 1.4);
  // while the film is being wound, the sheet above darkens up to the pixel that has been read
  const read = useMemo(() => {
    if (!isRle || !wound || rleBits === null || shown >= last) return undefined;
    const done = Math.floor(shown / (rleBits + 1));
    return rleEncode(COURSE_RLE_IMAGE, rleBits).groups.slice(0, done).reduce((n, g) => n + g.length, 0);
  }, [isRle, wound, rleBits, shown, last]);
  const codes = useMemo(() => D05_PUZZLES.map((_, i) => (state.forests[i].length === 1 ? huffmanCodes(state.forests[i][0]) : null)), [state.forests]);

  return (
    <group position={[x, 0, 0]}>
      {D05_PUZZLES.map((p, i) => (
        <Hoist key={p.title} down={round === i}>
          <Forest x={0.1} y={BEAM.y} z={BEAM.z} roots={state.forests[i]} selected={round === i ? state.selected : null} codes={codes[i]} front={index === 1 && round === i} onPick={live && round === i ? (id) => send({ type: 'pick', id }) : undefined} />
        </Hoist>
      ))}
      <Hoist down={isRle}>
        <group position={[-3.7, BEAM.y - 2.75, BEAM.z]}>
          <Negative pixels={COURSE_RLE_IMAGE} mark={read} />
        </group>
        <group position={[0, BEAM.y, BEAM.z]}>
          {RLE_CHOICES.map((k, i) => (
            <TestStrip key={k} k={k} index={i} tried={state.tried.includes(k)} current={rleBits === k} live={live && isRle} onPick={() => send({ type: 'setRleBits', bits: k })} />
          ))}
          <mesh material={material('brass')} position={[2.9, -0.97 - STRIP, 0.05]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.03, 0.03, 6.1, 12]} />
          </mesh>
          <LitPlate position={[2.9, -1.34 - STRIP, 0.05]} width={3.3} height={0.36} lines={[{ text: `到这根杆：原图 ${RAW} 位`, size: 0.33 }]} />
        </group>
      </Hoist>

      <FilmDesk position={DESK_AT} shelf={isRle ? <WindShelf state={state} live={live} send={send} /> : <TreeShelf state={state} live={live} send={send} />}>
        <FilmTable films={films} shown={shown} />
      </FilmDesk>
      <CardBoard position={[-8.9, 2.2, 0]} rotation={[-0.2, 0.3, 0]} cards={[...D05_PUZZLES.keys(), RLE_ROUND].map((i) => ({ label: i < RLE_ROUND ? D05_PUZZLES[i].title : d05RoundLabel(i), state: d05RoundState(state, i, grade) }))} value={round} live={live} onPick={(i) => send({ type: 'selectRound', index: i })} />
    </group>
  );
}

function TreeShelf({ state, live, send }: { state: D05State; live: boolean; send: (a: D05Action) => void }) {
  const any = state.merges[state.round].length > 0;
  return (
    <group>
      <ShelfNote x={-2.6} text="把一组拖到另一组上，或者先后点它们" />
      <PushButton position={[CONTROL.undo, 0, 0]} radius={0.28} color="#d8a24a" lit={any} disabled={!live || !any} onPress={() => send({ type: 'undo' })} />
      <ShelfNote x={CONTROL.undo} text="拆开上一步" />
      <PushButton position={[CONTROL.reset, 0, 0]} radius={0.28} color="#c8391e" disabled={!live || !any} onPress={() => send({ type: 'resetForest' })} />
      <ShelfNote x={CONTROL.reset} text="全部拆开" />
    </group>
  );
}

const STOPS = RLE_CHOICES.length;
const RAIL = 3.6;
const RAIL_X = -1.5;

function WindShelf({ state, live, send }: { state: D05State; live: boolean; send: (a: D05Action) => void }) {
  const { rleBits, wound } = state;
  const [angle, setAngle] = useState(0);
  const turned = useRef(0);
  const ready = live && rleBits !== null;
  // the crank finishes its turns by itself once it has been set going
  useEffect(() => {
    if (!wound || stageBridge.motionReduced()) return;
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      setAngle((a) => a + Math.PI / 5);
      if (n % 4 === 0) sfx('tick', { gain: 0.35, pitch: 0.8 });
      if (n >= 20) window.clearInterval(t);
    }, 105);
    return () => window.clearInterval(t);
  }, [wound, rleBits]);
  const wind = () => {
    if (ready && !wound) send({ type: 'wind' });
  };
  return (
    <group>
      <ShelfNote x={-4.75} text="长度字段用" />
      <Slider position={[RAIL_X, 0, 0.1]} length={RAIL} steps={STOPS} value={rleBits === null ? 0 : (rleBits - RLE_CHOICES[0]) / (STOPS - 1)} disabled={!live} onChange={(v) => send({ type: 'setRleBits', bits: RLE_CHOICES[Math.round(v * (STOPS - 1))] })} />
      {RLE_CHOICES.map((k, i) => (
        <ShelfNote key={k} x={RAIL_X + (i / (STOPS - 1) - 0.5) * RAIL} text={`${k} 位`} lit={rleBits === k} />
      ))}
      <Crank
        position={[CONTROL.crank, 0, 0.1]}
        radius={0.5}
        angle={angle}
        disabled={!ready}
        onTurn={(d) => {
          turned.current += Math.abs(d);
          setAngle((a) => a + d);
          if (turned.current > Math.PI * 1.5) wind();
        }}
        onRelease={() => {
          // a plain click on the crank sets it going too
          if (turned.current < 0.15) wind();
          turned.current = 0;
        }}
      />
      <ShelfNote x={3.6} text={wound ? '卷好了，换一个再试' : rleBits === null ? '先选几位，再摇手柄' : '摇手柄，卷起来'} />
    </group>
  );
}
