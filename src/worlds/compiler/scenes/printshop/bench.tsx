import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Crank } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { toI16 } from '../../../cpu/engine/isa.ts';
import { COMPILER_LEVEL_BY_ID } from '../../levels/compilerLevels.ts';
import { publicCases, type CompilerAction, type CompilerState } from '../../levels/compilerRuntime.ts';
import { insertSnippet, removeSpan, type Gap } from '../../levels/galley.ts';
import { BOARD_Y, BOARD_Z, DESK, LEAN } from './layout.ts';
import { AMBER, CREAM, Grab, INK, Key, Printed, Rim, Tag, type Socket } from './parts.tsx';

/** What the machines after the composing line have in common: a desk with loose lines of type, a crank, a question and a bell. */

export const LINE_H = 0.45;
export const signed = (v: number) => String(v).replace('-', '−');
export const hex3 = (a: number) => a.toString(16).toUpperCase().padStart(3, '0');

/** A line of type cast in one piece: conditions in blue, everything else in lead. */
export function Slug({ text, width, test = false, rim, addr, limit = 40, ui = false }: { text: string; width: number; test?: boolean; rim: string | null; addr?: string; limit?: number; ui?: boolean }) {
  const shown = text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
  const room = width - (addr ? 0.75 : 0.16);
  const size = ui ? 0.34 : Math.min(0.36, room / (shown.length * 0.445 + 0.05));
  return (
    <group>
      <Rim on={Boolean(rim)} size={[width + 0.1, LINE_H + 0.1, 0.12]} position={[0, 0, -0.03]} color={rim ?? AMBER} />
      <Block mat="ceramic" tint={test ? '#1d3e57' : '#c2b697'} size={[width, LINE_H, 0.18]} bevel={0.04} />
      <Printed mono={!ui} text={shown} height={size} weight={700} color={test ? '#fbf3e0' : INK} position={[addr ? 0.29 : 0, 0, 0.095]} />
      {addr ? (
        <group position={[-width / 2 + 0.33, 0, 0.09]}>
          <Block mat="copper" tint="#a8623c" size={[0.56, 0.33, 0.03]} bevel={0.02} cast={false} />
          <Printed mono text={addr} height={0.35} weight={700} color="#ffe0bd" position={[0, 0, 0.02]} />
        </group>
      ) : null}
    </group>
  );
}

const openLit = new THREE.MeshBasicMaterial({ color: AMBER, toneMapped: false });
const openDim = new THREE.MeshBasicMaterial({ color: '#7a6230', toneMapped: false });

/** A gap in the line: a thin mark where the next piece will go in. */
export function Opening({ position, width, lit, main }: { position: V3; width: number; lit: boolean; main: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    ref.current!.scale.y = lit ? 1.8 : main && !stageBridge.motionReduced() ? 1 + 0.35 * Math.sin(clock.elapsedTime * 4) : 1;
  });
  return (
    <group position={[...position]}>
      <mesh ref={ref} material={lit || main ? openLit : openDim}>
        <boxGeometry args={[width, 0.07, 0.05]} />
      </mesh>
      {main || lit ? (
        <mesh position={[-width / 2 - 0.06, 0, 0]} rotation={[0, 0, Math.PI / 4]} material={openLit}>
          <boxGeometry args={[0.15, 0.15, 0.05]} />
        </mesh>
      ) : null}
    </group>
  );
}

/* ---------------- setting lines of type ---------------- */

export interface Piece {
  /** What the slug says. */
  readonly label: string;
  /** What goes into the source. */
  readonly text: string;
  readonly width: number;
  /** On the desk: across, and towards the player. */
  readonly at: readonly [number, number];
  /** The label is a plain word, not code. */
  readonly ui?: boolean;
  /** A loop that comes without its inside: the next piece goes in there. */
  readonly hollow?: boolean;
}
interface Place {
  readonly gap: Gap;
}
type Span = { readonly start: number; readonly end: number };

const follows = (source: string, gap: Gap, span: Span) => gap.offset <= span.start && source.slice(gap.offset, span.start).trim() === '';

/** Everything a player does with a line of type ends in one `edit` of the source, the same text the panel shows. */
export function useGalley({ source, dispatch, places, fallback }: { source: string; dispatch: (a: CompilerAction) => void; places: readonly Place[]; fallback: string | null }) {
  const [caret, setCaret] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const gapOf = (id: string | null) => places.find((p) => p.gap.id === id)?.gap;
  // where a clicked piece goes: behind the last one, else where the program is still open
  const spare = gapOf(caret) ?? gapOf(fallback) ?? null;
  const put = ({ text, hollow }: Pick<Piece, 'text' | 'hollow'>, to: string | null) => {
    const gap = gapOf(to);
    if (!gap) return;
    dispatch({ type: 'edit', source: insertSnippet(source, gap, text) });
    // a piece may bring several statements
    const heads = text.split('\n').filter((l) => /^\S/.test(l) && l !== '}');
    const end = gap.index + heads.length;
    setCaret(hollow ? `${gap.block}/${end - 1}.${heads[heads.length - 1].startsWith('if') ? 'then' : 'body'}/0` : `${gap.block}/${end}`);
  };
  return {
    caret,
    over,
    holding,
    spare,
    put,
    takeOut: (span: Span) => dispatch({ type: 'edit', source: removeSpan(source, span) }),
    caretAfter(span: Span) {
      const p = places.find((x) => follows(source, x.gap, span));
      if (p) setCaret(`${p.gap.block}/${p.gap.index + 1}`);
    },
    move(span: Span, to: string) {
      const gap = gapOf(to);
      if (!gap || (gap.offset >= span.start && gap.offset <= span.end) || follows(source, gap, span)) return;
      const text = source.slice(span.start, span.end).split('\n').map((l, i) => (i ? l.replace(/^ {2}/, '') : l)).join('\n');
      // cut and paste, the later place first so that offsets stay true
      dispatch({ type: 'edit', source: gap.offset > span.start ? removeSpan(insertSnippet(source, gap, text), span) : insertSnippet(removeSpan(source, span), gap, text) });
    },
    onOver(s: string | null) {
      setHolding(true);
      setOver(s);
    },
    release() {
      setHolding(false);
      setOver(null);
    },
  };
}
export type Galley = ReturnType<typeof useGalley>;

export function Board() {
  return (
    <group position={[0, BOARD_Y, BOARD_Z]} rotation={[-LEAN, 0, 0]}>
      <Block mat="blackSteel" tint="#232b2c" size={[8.4, 8.1, 0.12]} position={[0, -3.45, -0.22]} bevel={0.04} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="iron" tint="#424b48" size={[0.18, 8.4, 0.3]} position={[s * 4.22, -3.5, -0.16]} />
      ))}
      <Block mat="iron" tint="#424b48" size={[8.7, 0.2, 0.32]} position={[0, 0.66, -0.16]} />
    </group>
  );
}

/** Dropped back on the desk, a line leaves the program. */
const BIN: Socket = { id: 'bin', at: [-0.95, DESK.y, DESK.z], radius: 1.3 };

export function Desk({ tray = true, children }: { tray?: boolean; children: ReactNode }) {
  return (
    <group position={[0, DESK.y, DESK.z]} rotation={[DESK.tilt, 0, 0]}>
      <Block mat="iron" tint="#1d2322" size={[8.4, 0.3, 2.0]} position={[0, -0.17, 0.1]} bevel={0.06} />
      {tray ? <Block mat="walnut" tint="#5d4431" size={[5.7, 0.06, 1.5]} position={[-0.95, 0.0, -0.02]} cast={false} /> : null}
      <Block mat="brass" tint="#a98650" size={[8.4, 0.08, 0.08]} position={[0, 0, 1.08]} cast={false} />
      {children}
    </group>
  );
}

/** Loose lines of type on the desk: drag one to its place, or click it to send it to the marked one. */
export function Pieces({ pieces, galley, sockets, live }: { pieces: readonly Piece[]; galley: Pick<Galley, 'onOver' | 'release' | 'put' | 'spare'>; sockets: readonly Socket[]; live: boolean }) {
  return pieces.map((p) => (
    <Grab
      key={p.label}
      at={[p.at[0], 0.14, p.at[1]]}
      sockets={sockets}
      disabled={!live}
      onOver={galley.onOver}
      onDrop={(s) => {
        galley.release();
        galley.put(p, s);
      }}
      onTap={() => {
        galley.release();
        sfx('relay', { gain: 0.7 });
        galley.put(p, galley.spare?.id ?? null);
      }}
    >
      {({ hot, held }) => (
        <group rotation={[-Math.PI / 2, 0, 0]}>
          <Slug text={p.label} width={p.width} test={p.text.includes('{')} rim={hot || held ? AMBER : null} ui={p.ui} />
        </group>
      )}
    </Grab>
  ));
}

/** A line that stands in the program: drag it elsewhere or back to the desk, click it to see where it came from. */
export function SetLine({ at, span, text, width, test, addr, hot, live, galley, sockets, limit, onPick }: {
  at: V3;
  span: Span;
  text: string;
  width: number;
  test: boolean;
  addr?: string;
  hot: boolean;
  live: boolean;
  galley: Galley;
  sockets: readonly Socket[];
  limit?: number;
  onPick: () => void;
}) {
  return (
    <Grab
      at={at}
      sockets={[...sockets, BIN]}
      disabled={!live}
      onOver={galley.onOver}
      onDrop={(s) => {
        galley.release();
        if (s === BIN.id) galley.takeOut(span);
        else if (s) galley.move(span, s);
      }}
      onTap={() => {
        galley.release();
        galley.caretAfter(span);
        onPick();
      }}
    >
      {(g) => <Slug text={text} width={width} test={test} addr={addr} limit={limit} rim={hot ? AMBER : g.hot || g.held ? CREAM : null} />}
    </Grab>
  );
}

/* ---------------- running ---------------- */

export interface Playhead {
  readonly at: RefObject<number>;
  /** The moment it has reached. */
  readonly now: number;
}

/**
 * The scene follows the machine through every moment in between. `goal` is where the machine is; the
 * hand of the clock walks there, faster the more there is to show.
 */
export function usePlayhead({ goal, started, seconds, runs, loop }: {
  goal: number;
  started: boolean;
  /** Time for one moment, given how many are left. */
  seconds: (left: number) => number;
  /** Changes when another program or other inputs are on the machine. */
  runs: unknown;
  /** Where to start again when the run has no end. */
  loop?: number | null;
}): Playhead {
  const at = useRef(goal);
  const [now, setNow] = useState(goal);
  useEffect(() => {
    if (!started) at.current = 0;
  }, [started, runs]);
  useFrame((_, dt) => {
    let c = at.current;
    if (stageBridge.motionReduced()) c = goal;
    else {
      if (loop !== undefined && loop !== null && c >= goal - 0.01) c = loop;
      c = c < goal ? Math.min(goal, c + Math.min(dt, 0.05) / seconds(goal - c)) : goal;
    }
    at.current = c;
    const i = Math.floor(c + 1e-6);
    if (i !== now) {
      setNow(i);
      if (i > now && !stageBridge.motionReduced()) sfx('tick', { gain: 0.25, pitch: 1.2 });
    }
  });
  return { at, now: Math.min(now, goal) };
}

/** Crank: one moment on. Button beside it: straight to the end, and back to the start. */
export function Hand({ x = 2.62, z = 0.06, live, done, onStep, onRun }: { x?: number; z?: number; live: boolean; done: boolean; onStep: () => void; onRun: () => void }) {
  const [angle, setAngle] = useState(0);
  const turned = useRef(0);
  const since = useRef(0);
  return (
    <group position={[x, 0, z]}>
      <Crank
        position={[0.5, 0, 0.16]}
        radius={0.4}
        angle={angle}
        disabled={!live || done}
        onTurn={(d) => {
          setAngle((a) => a + d);
          since.current += Math.abs(d);
          turned.current += Math.max(0, d);
          if (turned.current > Math.PI / 3) {
            turned.current = 0;
            onStep();
          }
        }}
        onRelease={() => {
          if (since.current < 0.12) {
            setAngle((a) => a + Math.PI / 2);
            onStep();
          }
          since.current = turned.current = 0;
        }}
      />
      <PushButton position={[-0.42, 0, 0.36]} radius={0.2} color={done ? '#8a9a94' : '#d0452c'} disabled={!live} lit={live && !done} onPress={onRun} />
      <Printed text={done ? '回到开头' : '跑到底'} height={0.25} color="#d8cfba" position={[-0.42, 0.02, 0.76]} rotation={[-Math.PI / 2, 0, 0]} />
      <Printed text="摇一格" height={0.25} color="#d8cfba" position={[0.5, 0.02, 0.76]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

/** One key per set of test numbers. */
export function InputKeys({ state, live, at, stacked = false, onPick }: { state: CompilerState; live: boolean; at: readonly [number, number]; /** One below the other, where the desk is narrow. */ stacked?: boolean; onPick: (i: number) => void }) {
  const spec = COMPILER_LEVEL_BY_ID[state.levelId];
  const labels = publicCases(spec).map((c) => (c.inputs ?? spec.defaultInputs).slice(state.levelId === 'C03' ? 1 : 0).map((v) => signed(toI16(v))).join(' '));
  const widths = labels.map((l) => l.length * 0.17 + 0.3);
  const left = at[0] - (0.62 + widths.reduce((a, b) => a + b + 0.1, 0)) / 2;
  const spots = widths.map((w, i) => (stacked ? [at[0], -at[1] - (i + 1) * 0.5] : [left + 0.62 + widths.slice(0, i).reduce((a, b) => a + b + 0.1, 0) + w / 2, -at[1]]) as [number, number]);
  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      <Printed text="输入" height={0.26} color="#d8cfba" position={[stacked ? at[0] : left + 0.26, -at[1], 0.06]} />
      {labels.map((l, i) => (
        <Key key={i} mono text={l} width={widths[i]} height={0.36} size={0.29} position={[...spots[i], 0.03]} on={state.inputCase === i} lit="#8a6a2c" disabled={!live} onPress={() => onPick(i)} />
      ))}
    </group>
  );
}

/** The compiler's first complaint, on an enamel sign above the desk. */
export function Fault({ text, position = [0, 1.72, 2.6] }: { text: string; position?: V3 }) {
  const plain = text.replace(/^第 (\d+) 行第 \d+ 列：/, '第 $1 行：');
  const said = plain.length > 27 ? `${plain.slice(0, 26)}…` : plain;
  return (
    <group position={[...position]}>
      <Block mat="enamel" tint="#8c2a20" size={[said.length * 0.25 + 0.4, 0.46, 0.06]} bevel={0.03} />
      <Printed text={said} height={0.3} color="#fff1e4" position={[0, 0, 0.04]} />
    </group>
  );
}

/** A question that only the run answers. The right end of the sign stays put, so it never leaves the board. */
export function Bet({ position, rotation, question, answer, verdict, bad = false, choices, guess, live, width = 2.0, keyWidth = 0.52, inline = false, onGuess }: {
  position: V3;
  rotation?: V3;
  question: string;
  /** Said once the run is over; `null` until then. */
  answer: string | null;
  verdict?: boolean | null;
  bad?: boolean;
  choices: readonly { readonly value: number; readonly text: string }[];
  guess: number | null;
  live: boolean;
  width?: number;
  keyWidth?: number;
  /** Keys to the right of the question instead of under it; the sign is centred on `position`. */
  inline?: boolean;
  onGuess: (v: number) => void;
}) {
  const said = answer === null ? question : `${answer}${verdict === true ? '，猜中了' : verdict === false ? '，没猜中' : ''}`;
  const w = Math.max(width, [...said].reduce((s, c) => s + (c.charCodeAt(0) > 255 ? 0.255 : 0.15), 0.3));
  const step = keyWidth + 0.1;
  const all = answer === null && inline ? choices.length * step + 0.1 : 0;
  const mid = inline ? -all / 2 : -w / 2;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Tag text={said} width={w} height={0.42} size={0.28} position={[mid, 0, 0]} tint={bad ? '#7d281d' : answer !== null ? '#1f4a38' : '#3a3a2c'} />
      {answer === null
        ? choices.map((c, i) => <Key key={c.value} mono text={c.text} width={keyWidth} height={0.46} size={0.36} position={inline ? [mid + w / 2 + 0.1 + (i + 0.5) * step, 0, 0.02] : [mid + (i - (choices.length - 1) / 2) * step, -0.5, 0.02]} on={guess === c.value} disabled={!live} onPress={() => onGuess(c.value)} />)
        : null}
    </group>
  );
}

/** Numbers to choose from; where the right one stands depends only on `seed`. */
export function around(right: number, seed: number, least = 0): { value: number; text: string }[] {
  const first = Math.max(least, right - (Math.abs(seed) % 3));
  return [first, first + 1, first + 2].map((v) => ({ value: v, text: String(v) }));
}

const BELL = new THREE.LatheGeometry([[0, 0.3], [0.07, 0.3], [0.11, 0.24], [0.15, 0.05], [0.24, -0.06], [0.24, -0.09], [0.2, -0.09]].map(([x, y]) => new THREE.Vector2(x, y)), 32);
const good = new THREE.MeshBasicMaterial({ color: '#74e0b4', toneMapped: false });
const poor = new THREE.MeshBasicMaterial({ color: '#ff6a50', toneMapped: false });
const unlit = new THREE.MeshStandardMaterial({ color: '#39423f', roughness: 0.35 });

/** One lamp per test of the grade, lit one after the other; when all are green the bell is struck. */
export function Bell({ grade, position, rotation }: { grade: GradeResult | null; position: V3; rotation?: V3 }) {
  const bell = useRef<THREE.Group>(null);
  const t = useRef(9);
  const [shown, setShown] = useState(0);
  const checks = grade?.checks ?? [];
  useEffect(() => {
    if (!grade || stageBridge.motionReduced()) {
      setShown(grade?.checks.length ?? 0);
      return;
    }
    setShown(0);
    const timers = grade.checks.map((c, i) => setTimeout(() => {
      setShown(i + 1);
      sfx(c.passed ? 'tick' : 'error', { gain: 0.5 });
      if (i === grade.checks.length - 1 && grade.passed) t.current = 0;
    }, 160 * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, [grade]);
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05);
    bell.current!.rotation.z = Math.sin(t.current * 16) * 0.5 * Math.exp(-t.current * 1.8);
  });
  const n = checks.length || 3;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} scale={1.45}>
      <Block mat="iron" tint="#39413f" size={[0.1, 0.12, 0.4]} position={[0, 0.34, -0.12]} />
      <group ref={bell} position={[0, 0.3, 0.06]}>
        <mesh geometry={BELL} material={material('brass')} position={[0, -0.3, 0]} castShadow />
        <mesh material={material('blackSteel')} position={[0, -0.4, 0]}>
          <sphereGeometry args={[0.055, 14, 10]} />
        </mesh>
      </group>
      {Array.from({ length: n }, (_, i) => (
        <mesh key={i} position={[(i - (n - 1) / 2) * 0.2, -0.32, 0]} material={i < shown && checks[i] ? (checks[i].passed ? good : poor) : unlit}>
          <sphereGeometry args={[0.065, 14, 10]} />
        </mesh>
      ))}
    </group>
  );
}
