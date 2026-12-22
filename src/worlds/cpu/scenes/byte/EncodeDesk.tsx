import { useMemo } from 'react';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { PushButton, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { GradeResult } from '../../../../platform/contracts.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { decodeV8, describeV8, hex2, hex4 } from '../../engine/v8.ts';
import { probeMachine, V01_ITEMS, wheelText, type V01Action, type V01State } from '../../levels/v01Runtime.ts';
import { fieldsOf, flowOf, OP_NAMES, type Field } from '../../levels/v8Meaning.ts';
import { FACE_Z, OnDesk } from '../hall/Hall.tsx';
import { questionKey } from './layout.ts';
import { AMBER, Conduit, Couriers, DIM, FLAT, Flap, GREEN, HexWheel, Key, RED, useReplay, Window } from '../hall/parts.tsx';

/** Place one: four thumbwheels spell an instruction, and the nameplates above them say what it means. */

export const WHEEL_X = [-2.25, -0.45, 1.35, 3.15] as const;
const PITCH = WHEEL_X[1] - WHEEL_X[0];

const BLANK: readonly Field[] = [{ from: 0, to: 0, text: '做什么', tone: 'blank' }, { from: 1, to: 3, text: '对谁做', tone: 'blank' }];

const FORMATS = ['1 R XY', '2 R XY', '3 R XY', '4 0 R S', '5 R S T', '6 R S T', '7 R S T', '8 R S T', '9 R S T', 'A R 0 X', 'B R XY', 'C 0 0 0'];
const OPS = [0x1, 0x2, 0x3, 0x4, 0x5, 0x6, 0x7, 0x8, 0x9, 0xa, 0xb, 0xc].map((n) => OP_NAMES[decodeV8(n << 12).op]);

/** The enamelled table of the twelve instructions; the row of the first wheel lights up. */
export function InstructionTable({ position, opcode, width = 4.5, height = 5.3 }: { position: V3; opcode: number; width?: number; height?: number }) {
  return (
    <group position={[...position]}>
      <Block mat="brass" size={[width + 0.18, height + 0.18, 0.08]} bevel={0.04} />
      <Painting
        width={width}
        height={height}
        px={150}
        position={[0, 0, 0.045]}
        lit
        text={OPS.join('') + '指令表第一位决定做什么'}
        deps={[opcode]}
        draw={(c, w, h) => {
          c.fillStyle = '#10211c';
          c.fillRect(0, 0, w, h);
          const row = h / 13.2;
          c.textBaseline = 'middle';
          c.textAlign = 'left';
          c.fillStyle = '#d9cba4';
          c.font = uiFont(row * 0.6);
          c.fillText('指令表：第一位决定做什么', w * 0.05, row * 0.66);
          FORMATS.forEach((f, i) => {
            const y = row * (1.66 + i * 0.96);
            const hot = opcode === i + 1;
            if (hot) {
              c.fillStyle = '#e6b24d';
              c.fillRect(w * 0.025, y - row * 0.46, w * 0.95, row * 0.92);
            } else if (i % 2) {
              c.fillStyle = '#152b24';
              c.fillRect(w * 0.025, y - row * 0.46, w * 0.95, row * 0.92);
            }
            c.fillStyle = hot ? '#1c1304' : '#f0c366';
            c.font = codeFont(row * 0.62, 700);
            c.fillText(f, w * 0.05, y + 2);
            c.fillStyle = hot ? '#1c1304' : '#e8e0cb';
            c.font = uiFont(row * 0.62);
            c.fillText(OPS[i], w * 0.47, y + 2);
          });
        }}
      />
    </group>
  );
}

const TRACK_Y = 5.05;
const SRC_X = -1.5;
const MID_X = 2.3;
const DST_X = 6.1;
const z = FACE_Z + 0.12;

const IDLE_WIRE: readonly V3[] = [[SRC_X + 1, TRACK_Y, z], [MID_X - 1, TRACK_Y, z]];

function Gate({ text }: { text: string }) {
  return (
    <group position={[MID_X, TRACK_Y, z]}>
      <Block mat="brass" size={[2.1, 1.06, 0.24]} bevel={0.1} />
      <Block mat="enamel" tint="#e7dbbb" size={[1.86, 0.82, 0.1]} position={[0, 0, 0.08]} bevel={0.05} cast={false} />
      <Engraving text={text} height={Math.min(0.48, 2.5 / text.length)} weight={700} color="#1b1409" position={[0, 0, 0.135]} />
    </group>
  );
}

/** Where the operands come from and where the result lands, on the test machine's own numbers. */
function Track({ word, ran, tick, idle }: { word: number; ran: boolean; tick: number; idle: boolean }) {
  const flow = useMemo(() => flowOf(probeMachine(word)), [word]);
  const { clock, passed } = useReplay(ran ? tick : -1, ran ? [0.05, 0.7, 1.35] : [], (m) => sfx(m === 2 ? 'arrive' : 'tick', { gain: 0.6 }));
  const landed = ran && passed >= 3;
  const two = flow.sources.length > 1;
  const ys = two ? [TRACK_Y + 0.62, TRACK_Y - 0.7] : [TRACK_Y];
  const wires = useMemo<V3[][]>(
    () => [...ys.map((y): V3[] => [[SRC_X + 1, y, z], [MID_X - 1.6, y, z], [MID_X - 1.6, TRACK_Y, z], [MID_X - 1, TRACK_Y, z]]), [[MID_X + 1, TRACK_Y, z], [DST_X - 1.15, TRACK_Y, z]]],
    // the wiring only depends on how many operands there are
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [two]
  );
  const trips = useMemo(() => [...wires.slice(0, -1).map((path) => ({ path, from: 0.05, to: 0.7 })), { path: wires[wires.length - 1], from: 0.7, to: 1.35, color: '#9fe8b4' }], [wires]);
  const bad = !flow.ins.valid;
  if (idle) {
    return (
      <group>
        <Conduit path={wires[wires.length - 1]} radius={0.055} />
        <Window position={[SRC_X, TRACK_Y, z]} width={1.9} height={0.9} text="--" label="从哪里取" color={DIM} />
        <Conduit path={IDLE_WIRE} radius={0.055} />
        <Gate text="做什么" />
        <Window position={[DST_X, TRACK_Y, z]} width={2.2} height={1} text="--" label="结果放哪里" color={DIM} />
      </group>
    );
  }
  return (
    <group>
      {wires.map((path, i) => (
        <Conduit key={i} path={path} radius={0.055} />
      ))}
      <Couriers trips={flow.sources.length ? trips : trips.slice(-1)} clock={clock} />
      {flow.sources.map((s, i) => (
        <Window key={i} position={[SRC_X, ys[i], z]} width={1.9} height={two ? 0.68 : 0.9} text={hex2(s.value)} label={s.name} />
      ))}
      <Gate text={bad ? '看不懂' : flow.through || '照搬'} />
      {flow.to ? (
        <Window position={[DST_X, TRACK_Y, z]} width={2.2} height={1} text={hex2(landed ? flow.to.after : flow.to.before)} label={flow.to.name} color={landed ? GREEN : AMBER}>
          <Engraving text={landed ? `原来是 ${hex2(flow.to.before)}` : '试运行前'} height={0.3} color="#cfc4a4" position={[0, -0.8, 0.02]} />
        </Window>
      ) : (
        <Window position={[DST_X, TRACK_Y, z]} width={2.2} height={1} text={bad ? '故障' : '停机'} size={0.6} color={bad ? RED : ran ? GREEN : DIM} />
      )}
    </group>
  );
}

/** Four sentences to choose from when the code is given. */
function Options({ item, choice, live, onChoose }: { item: number; choice: number; live: boolean; onChoose: (k: number) => void }) {
  const it = V01_ITEMS[item];
  if (it.kind !== 'decode') return null;
  return (
    <group>
      {it.options.map((o, k) => (
        <Option key={k} position={[k % 2 ? 4.85 : -0.25, TRACK_Y + (k < 2 ? 0.55 : -0.5), z]} text={describeV8(decodeV8(o))} state={choice !== k ? 'idle' : o === it.word ? 'right' : 'wrong'} live={live} onPress={() => onChoose(k)} />
      ))}
    </group>
  );
}

function Option({ position, text, state, live, onPress }: { position: V3; text: string; state: 'idle' | 'right' | 'wrong'; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[position[0], position[1], position[2] + (hot ? 0.05 : 0)]} {...handlers} onClick={(e) => (e.stopPropagation(), live && e.delta < 6 && (sfx('press'), onPress()))}>
      <Block mat="brass" size={[4.86, 0.84, 0.1]} bevel={0.04} />
      <Block mat="enamel" tint={state === 'right' ? '#8fcf9f' : state === 'wrong' ? '#dd8a76' : hot ? '#f4ead0' : '#d9cdae'} size={[4.7, 0.68, 0.1]} position={[0, 0, 0.03]} bevel={0.03} cast={false} />
      <Engraving text={text} height={0.36} color="#1a130a" position={[0, 0, 0.085]} />
    </group>
  );
}

export function EncodeDesk({ state, dispatch, live, grade }: { state: V01State; dispatch: (a: V01Action) => void; live: boolean; grade: GradeResult | null }) {
  const i = state.selected;
  const it = V01_ITEMS[i];
  const text = wheelText(state, i);
  const word = parseInt(text, 16);
  const d = decodeV8(word);
  const guessed = it.kind === 'decode' ? state.choices[i] : -1;
  const hidden = it.kind === 'decode' && (guessed < 0 || it.options[guessed] !== it.word);
  const untouched = it.kind === 'encode' && state.answers[i] === '';
  const lines = useMemo(() => {
    if (it.kind === 'decode') {
      const right = guessed >= 0 && it.options[guessed] === it.word;
      return [
        { text: `${hex4(it.word)} 是什么意思？先看第一位，再选一句`, size: 0.5, color: AMBER },
        guessed < 0
          ? { text: '四个拨轮已经拨好，铭牌先盖着', size: 0.4, color: DIM }
          : right
            ? { text: `对，${hex4(it.word)} 就是这句话`, size: 0.4, color: GREEN }
            : { text: `那句话要写成 ${hex4(it.options[guessed])}，和 ${hex4(it.word)} 不一样`, size: 0.4, color: RED },
      ];
    }
    return [
      { text: `要机器做：${it.prompt}`, size: 0.5, color: AMBER },
      untouched ? { text: '拨动下面四个轮子，把这句话写成四位数字', size: 0.4, color: DIM } : { text: `机器听到：${describeV8(d)}`, size: 0.4, color: d.valid ? '#e9dfc6' : RED },
    ];
  }, [it, guessed, untouched, d]);
  return (
    <group>
      <InstructionTable position={[-5.95, 6.28, FACE_Z + 0.05]} opcode={hidden || untouched ? -1 : d.opcode} />
      <GlassDisplay position={[2.3, 7.75, FACE_Z + 0.16]} width={9.7} height={1.35} lines={lines} />
      {it.kind === 'decode' ? <Options item={i} choice={guessed} live={live} onChoose={(option) => dispatch({ type: 'choose', index: i, option })} /> : <Track word={word} ran={state.preview !== null} tick={state.tick} idle={untouched} />}

      {/* a level place for what the last chapter handed over */}
      <Block mat="walnut" size={[2.5, 1.2, 0.94]} position={[-4.9, 1.33, 3.28]} bevel={0.04} />

      <OnDesk x={0}>
        <Block mat="blackSteel" size={[7.5, 0.08, 3.7]} position={[0.45, 0.0, 0.05]} bevel={0.04} cast={false} />
        {(untouched ? BLANK : fieldsOf(word)).map((f) => {
          const w = PITCH * (f.to - f.from + 1) - 0.14;
          return <Flap key={`${f.from}-${f.to}`} position={[(WHEEL_X[f.from] + WHEEL_X[f.to]) / 2, 0.24, -1.5]} rotation={[-0.75, 0, 0]} width={w} height={0.52} size={0.38} text={hidden ? '？' : f.text} tone={hidden ? 'blank' : f.tone} />;
        })}
        {WHEEL_X.map((x, place) => (
          <HexWheel key={place} name={`v01-${place}`} position={[x, 0.02, 0.18]} digit={parseInt(text[place], 16)} disabled={!live || it.kind === 'decode'} accent={place === 0} onDigit={(value) => dispatch({ type: 'digit', index: i, place, value })} />
        ))}
        {V01_ITEMS.map((item, k) => (
          <Key
            key={k}
            position={questionKey(k)}
            width={0.84}
            depth={0.56}
            label={String(k + 1)}
            size={0.42}
            active={k === i}
            state={grade && !grade.passed && !grade.checks[k]?.passed ? 'fail' : (item.kind === 'encode' ? state.answers[k].length === 4 : state.choices[k] >= 0) ? 'done' : 'todo'}
            disabled={!live}
            onPress={() => dispatch({ type: 'select', index: k })}
          />
        ))}
        <Engraving text="题号" height={0.34} color="#dccfa8" position={[-7.45, 0.03, -1.76]} rotation={FLAT} />
        <PushButton position={[6.2, 0.02, 0.1]} radius={0.52} color="#6fd0e0" lit={!untouched && state.preview === null && it.kind === 'encode'} disabled={!live || it.kind === 'decode' || untouched} onPress={() => dispatch({ type: 'try' })}>
          <Engraving text="试运行" height={0.4} color="#efe3c0" position={[0, 0.03, 1.02]} rotation={FLAT} />
        </PushButton>
      </OnDesk>
    </group>
  );
}
