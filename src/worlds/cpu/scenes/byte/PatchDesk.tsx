import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { codeFont, Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { decodeV8, describeV8, hex2 } from '../../engine/v8.ts';
import { inputOfV04, OVERFLOW_INPUT, rollOf, s8, signedMax, slotsOf, V04_INPUTS, type Slot, type V04Action, type V04State } from '../../levels/v04Runtime.ts';
import { fieldsOf } from '../../levels/v8Meaning.ts';
import { FACE_Z, OnDesk } from '../hall/Hall.tsx';
import { Dial } from '../hall/Dial.tsx';
import { AMBER, DIM, Flap, FLAT, GREEN, HexWheel, Key, RED, Window } from '../hall/parts.tsx';

/** Place four: a rack of instruction plates with five empty sockets, and a dial that shows what 8-bit subtraction does. */

const RACK_X = -2.42;
const ROW_H = 0.362;
const rowY = (i: number) => 8.62 - i * ROW_H;
const PLATE_W = 3.72;

function Plate({ slot, y, chosen, running, bad, live, onPick }: { slot: Slot; y: number; chosen: boolean; running: boolean; bad: boolean; live: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const empty = !slot.code || slot.code.includes('?');
  const out = useSpring(chosen ? 0.16 : hot ? 0.08 : empty ? -0.03 : 0.03, 420, 24);
  // a plate that has just been completed is pushed home
  const was = useRef(empty);
  const kick = useRef(0);
  if (was.current !== empty) {
    if (!empty) kick.current = 1;
    was.current = empty;
  }
  useFrame((_, dt) => {
    kick.current = stageBridge.motionReduced() ? 0 : Math.max(0, kick.current - dt * 3);
    ref.current!.position.z = out.current + 0.6 * kick.current ** 2;
  });
  const fill = running ? '#e6a93c' : bad ? '#c65a45' : empty ? '#0d1412' : chosen ? '#f3e6c4' : '#cdbf9b';
  const ink = running ? '#1a1002' : empty && !bad ? '#ffb84a' : '#1b1409';
  return (
    <group position={[RACK_X, y, FACE_Z + 0.1]}>
      <group ref={ref} {...handlers} onClick={(e) => (e.stopPropagation(), live && e.delta < 6 && (sfx('press'), onPick()))}>
        <Block mat={empty ? 'blackSteel' : 'enamel'} tint={empty ? undefined : fill} size={[PLATE_W, ROW_H - 0.04, 0.1]} bevel={0.03} />
        <Painting
          width={PLATE_W - 0.06}
          height={ROW_H - 0.08}
          px={170}
          position={[0, 0, 0.054]}
          lit={empty || running}
          text={slot.need + '←空'}
          deps={[slot.code, slot.need, fill, ink]}
          draw={(c, w, h) => {
            c.fillStyle = fill;
            c.fillRect(0, 0, w, h);
            c.fillStyle = ink;
            c.textBaseline = 'middle';
            c.textAlign = 'left';
            c.font = codeFont(h * 0.78, 600);
            c.fillText(hex2(slot.addr), w * 0.03, h * 0.54);
            c.font = codeFont(h * 0.84, 700);
            c.fillText(slot.code ? `${slot.code.slice(0, 2)} ${slot.code.slice(2)}` : '????', w * 0.145, h * 0.54);
            c.font = uiFont(h * 0.74, 600);
            c.fillText(slot.need || (slot.code ? describeV8(decodeV8(parseInt(slot.code, 16))) : ''), w * 0.46, h * 0.54, w * 0.52);
          }}
        />
      </group>
      {chosen ? <Block mat="brass" size={[PLATE_W + 0.14, ROW_H + 0.05, 0.05]} position={[0, 0, -0.03]} bevel={0.02} cast={false} /> : null}
    </group>
  );
}

const DIAL: V3 = [2.12, 6.86, FACE_Z + 0.12];
const MARKS = [0, 64, 127, -128, -64] as const;
const minus = (text: string) => text.replace(/-/g, '−');

const WHEEL_X = [-3.55, -2.25, -0.95, 0.35] as const;

export function PatchDesk({ state, dispatch, live, free }: { state: V04State; dispatch: (a: V04Action) => void; live: boolean; free: boolean }) {
  const slots = useMemo(() => slotsOf(state), [state.source, state.program]);
  const slot = slots.find((s) => s.addr === state.socket) ?? slots[0];
  const m = state.machine;
  const input = inputOfV04(state);
  const roll = useMemo(() => rollOf(state), [state]);
  const at = m ? (m.halted ? m.irAddr : m.pc) : null;
  const word = slot?.code && !slot.code.includes('?') ? parseInt(slot.code, 16) : null;
  const errors = useMemo(() => new Set(state.program.diagnostics.map((d) => d.line)), [state.program]);
  const digits = (slot?.code ?? '0000').replace(/\?/g, '0');
  const want = signedMax(input.x, input.y);
  const kept = m?.halted && !m.fault ? m.mem[0xa2] : null;
  const blanks = slots.filter((s) => s.code?.includes('?')).length;

  const lines = useMemo(() => {
    if (!state.program.ok) return [{ text: blanks ? `还有 ${blanks} 个空插座` : state.program.diagnostics[0].message, size: 0.4, color: AMBER }, { text: '点一块指令牌，在下面拨出四位', size: 0.32, color: DIM }];
    if (m?.fault) return [{ text: '停住了', size: 0.4, color: RED }, { text: m.fault.message, size: 0.3, color: '#f0dfb8' }];
    if (kept !== null) {
      const side = kept === input.x ? 'x' : kept === input.y ? 'y' : null;
      const guessed = state.guess ? (side === state.guess || input.x === input.y ? '你猜中了。' : '和你猜的不一样。') : '';
      if (kept === want) return [{ text: `A2 = ${hex2(kept)}（${s8(kept)}），选对了`, size: 0.38, color: GREEN }, { text: guessed || '换一组输入再试', size: 0.32, color: '#cfe6d2' }];
      return [
        { text: `A2 = ${hex2(kept)}（${s8(kept)}），该是 ${s8(want)}`, size: 0.38, color: RED },
        { text: roll?.overflow ? `${guessed}差越过接缝，符号反了` : `${guessed}看哪一步算得不对`, size: 0.32, color: '#f0dfb8' },
      ];
    }
    if (m) return [{ text: `刚做完：${m.trace.summary}`, size: 0.36, color: AMBER }, { text: '接着走，或直接运行到停机', size: 0.32, color: DIM }];
    return [{ text: `${s8(input.x)} 和 ${s8(input.y)}，机器会留下哪个？`, size: 0.38, color: AMBER }, { text: state.guess ? `你猜它留下 ${state.guess}。运行看看` : '先猜，再运行', size: 0.32, color: DIM }];
  }, [state, m, kept, want, blanks, roll, input]);
  const setFree = (k: 'x' | 'y', place: number, v: number) => {
    const old = k === 'x' ? input.x : input.y;
    const next = place === 0 ? (v << 4) | (old & 15) : (old & 0xf0) | v;
    dispatch({ type: 'free', x: k === 'x' ? next : input.x, y: k === 'y' ? next : input.y });
    if (state.program.ok) dispatch({ type: 'run' });
  };
  const pick = (e: ThreeEvent<MouseEvent>, g: 'x' | 'y') => (e.stopPropagation(), live && state.program.ok && e.delta < 6 && (sfx('press'), dispatch({ type: 'guess', pick: g })));
  return (
    <group>
      <Block mat="walnut" size={[PLATE_W + 0.42, ROW_H * 14 + 0.32, 0.1]} position={[RACK_X, rowY(6.5), FACE_Z + 0.02]} bevel={0.05} />
      {slots.slice(0, 14).map((s, i) => (
        <Plate key={s.line} slot={s} y={rowY(i)} chosen={s.addr === slot?.addr && !free} running={at === s.addr} bad={errors.has(s.line) && !s.code?.includes('?')} live={live && !free} onPick={() => dispatch({ type: 'socket', addr: s.addr })} />
      ))}
      <Dial
        position={DIAL}
        half={128}
        marks={MARKS}
        from={s8(input.x)}
        pin={s8(input.y)}
        walk={roll ? { from: roll.from, by: roll.by } : null}
        lines={
          roll
            ? [
                { text: minus(`${roll.from} ${roll.by < 0 ? '-' : '+'} ${Math.abs(roll.by)}`), color: '#f4dfae' },
                { text: minus(roll.overflow ? `该到 ${roll.plain}，落在 ${roll.landed}` : `得 ${roll.landed}`), color: roll.overflow ? RED : GREEN },
              ]
            : [
                { text: minus(`x = ${s8(input.x)}`), color: '#f4dfae' },
                { text: minus(`y = ${s8(input.y)}`), color: '#8fd8e8' },
              ]
        }
      />
      {(
        [
          ['x 在 A0', input.x, 'x', 0.72],
          ['y 在 A1', input.y, 'y', 2.12],
          ['A2', kept ?? 0, null, 3.52],
        ] as const
      ).map(([label, v, g, x]) => (
        <group key={label} onClick={g ? (e) => pick(e, g) : undefined}>
          <Window position={[x, 4.02, FACE_Z + 0.16]} width={1.1} height={0.52} text={g || kept !== null ? hex2(v) : '--'} label={label} color={g ? (state.guess === g ? '#ffd489' : '#c7a566') : kept === null ? DIM : kept === want ? GREEN : RED} frame={g && state.guess === g ? 'brass' : 'steel'} />
        </group>
      ))}

      <OnDesk x={0}>
        {free ? (
          <group>
            {(['x', 'y'] as const).map((k, i) => (
              <group key={k}>
                {[0, 1].map((place) => (
                  <HexWheel key={place} name={`free-${k}${place}`} position={[-3.7 + i * 2.9 + place * 1.3, 0.02, -0.72]} digit={place === 0 ? (k === 'x' ? input.x : input.y) >> 4 : (k === 'x' ? input.x : input.y) & 15} accent disabled={!live} onDigit={(v) => setFree(k, place, v)} />
                ))}
                <Engraving text={`${k} = ${s8(k === 'x' ? input.x : input.y)}`} mono height={0.44} color="#efe3c0" position={[-3.05 + i * 2.9, 0.03, 0.72]} rotation={FLAT} />
              </group>
            ))}
          </group>
        ) : (
          <group>
            {WHEEL_X.map((x, place) => (
              <HexWheel key={place} name={`v04-${place}`} position={[x, 0.02, -0.72]} digit={parseInt(digits[place], 16)} disabled={!live} accent onDigit={(value) => slot && dispatch({ type: 'poke', addr: slot.addr, place, value })} />
            ))}
            {(word === null ? [{ from: 0, to: 3, text: `插座 ${hex2(slot?.addr ?? 0)} 还空着`, tone: 'blank' as const }] : fieldsOf(word)).map((f) => (
              <Flap key={`${f.from}-${f.to}`} position={[(WHEEL_X[f.from] + WHEEL_X[f.to]) / 2, 0.12, 0.72]} rotation={FLAT} width={1.3 * (f.to - f.from + 1) - 0.12} height={0.46} size={0.27} text={f.text} tone={f.tone} />
            ))}
          </group>
        )}
        <PushButton position={[1.98, 0.02, -1.05]} radius={0.4} color="#ffc65a" lit={state.program.ok} disabled={!live || !state.program.ok} onPress={() => dispatch({ type: 'step' })}>
          <Engraving text="走一条" height={0.32} color="#efe3c0" position={[0, 0.03, 0.78]} rotation={FLAT} />
        </PushButton>
        <PushButton position={[3.42, 0.02, -1.05]} radius={0.4} color="#7fd08a" lit={state.program.ok} disabled={!live || !state.program.ok} onPress={() => dispatch({ type: 'run' })}>
          <Engraving text="运行" height={0.32} color="#efe3c0" position={[0, 0.03, 0.78]} rotation={FLAT} />
        </PushButton>
        {(['x', 'y'] as const).map((g, i) => (
          <Key key={g} position={[1.98 + i * 1.44, 0.02, 0.36]} width={1.24} depth={0.46} label={`猜留 ${g}`} size={0.28} state="none" active={state.guess === g} disabled={!live || !state.program.ok} onPress={() => dispatch({ type: 'guess', pick: g })} />
        ))}
        {[...V04_INPUTS, null].map((c, i) => (
          <Key key={i} position={[-3.44 + i * 1.72, 0.02, 1.5]} width={1.58} depth={0.5} label={c ? `${hex2(c.x)} 与 ${hex2(c.y)}` : '自己拨'} size={0.29} state="none" tint={i === OVERFLOW_INPUT && state.inputCase !== i ? '#d9917c' : undefined} active={state.inputCase === i} disabled={!live} onPress={() => dispatch({ type: 'selectInputs', index: i })} />
        ))}
      </OnDesk>
      {/* a reading stand in front of the desk: the narrow picture has no room for it on the face */}
      {free ? null : (
        <group>
          <group position={[0, 0.72, 5.35]} rotation={[-0.62, 0, 0]}>
            <GlassDisplay position={[0, 0, 0]} width={7.3} height={1.1} lines={lines} />
          </group>
          <Block mat="iron" size={[5.6, 0.7, 0.5]} position={[0, 0.3, 5.0]} bevel={0.06} />
        </group>
      )}
    </group>
  );
}
