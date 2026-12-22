import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { isCorrect, slotOf, type Quiz, type QuizAction, type QuizQuestion } from '../../levels/quiz.ts';
import { solved, useAsk } from '../../ui/ask.ts';
import { composeWheels, readWheels, type WheelGroup } from './wheels.ts';
import { AMBER, BAD, GOOD, INK, IVORY, Glide, HitBox, Key, Sheet, Wheel, press, useRefusal } from './parts.tsx';

/** How a question is answered by hand. Keys take their labels from the question itself. */
export type Tool =
  | { readonly kind: 'wheels'; readonly groups: readonly WheelGroup[] }
  | { readonly kind: 'tiles'; readonly tokens: readonly string[]; readonly again?: boolean }
  | { readonly kind: 'keys' }
  /** Answered on the machine itself; the desk only says how. */
  | { readonly kind: 'elsewhere'; readonly how: string };

const DESK_W = 11.3;
const PAPER_W = 4.5;
const TOOL_X = 1.86;
const TOOL_W = 4.1;

/** Rolls one digit: click above or below the middle, or drag it round. While it may not turn, `onDenied` says why. */
export function Roller({ digit, x, live, onChange, onDenied }: { digit: number; x: number; live: boolean; onChange: (d: number) => void; onDenied?: () => void }) {
  const { hot, handlers } = useHot(live, 'ns-resize');
  const start = useBenchDrag(live);
  const refusal = useRefusal(onDenied !== undefined);
  const root = useRef<THREE.Group>(null);
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), e.point);
    const at = g.worldToLocal(e.point.clone()).y;
    let from: number | null = null;
    let sent = 0;
    start(e, {
      plane,
      move(p) {
        const y = g.worldToLocal(p.clone()).y;
        from ??= y;
        const n = Math.round((from - y) / 0.34);
        if (n === sent) return;
        sent = n;
        sfx('tick', { gain: 0.6 });
        onChange((((digit + n) % 10) + 10) % 10);
      },
      finish(commit) {
        if (!commit || sent) return;
        sfx('tick', { gain: 0.6 });
        onChange((digit + (at > 0 ? 1 : 9)) % 10);
      },
    });
  };
  return (
    <group ref={root} position={[x, 0, 0]}>
      <Wheel digit={digit} position={[0, 0, -0.2]} radius={0.6} width={0.44} tint={hot ? '#fff7e2' : '#ece2cb'} />
      {/* a slot that lets one digit through, with a thumb mark above and below */}
      {[1, -1].map((s) => (
        <group key={s} position={[0, s * 0.43, 0.3]}>
          <Block mat="blackSteel" size={[0.5, 0.36, 0.16]} bevel={0.04} cast={false} />
          <mesh position={[0, s * 0.02, 0.085]} rotation={[0, 0, s > 0 ? 0 : Math.PI]} material={material('brass', hot ? '#ffdf9a' : undefined)}>
            <circleGeometry args={[0.11, 3, Math.PI / 2]} />
          </mesh>
        </group>
      ))}
      <HitBox size={[0.48, 1.3, 1]} {...handlers} onPointerDown={live ? down : onDenied ? (e) => refusal(e, onDenied) : undefined} />
    </group>
  );
}

function Wheels({ groups, value, live, onChange }: { groups: readonly WheelGroup[]; value: string; live: boolean; onChange: (v: string) => void }) {
  const digits = readWheels(value, groups);
  // lay out left to right: digits, a point, then the word that belongs to the group
  const cells = useMemo(() => {
    const out: { k: number; x: number }[] = [];
    const marks: { text: string; x: number }[] = [];
    let x = 0;
    let k = 0;
    for (const g of groups) {
      if (g.before) (marks.push({ text: g.before, x: x + 0.1 * g.before.length }), (x += 0.24 * g.before.length + 0.24));
      for (let i = 0; i < g.digits; i += 1) {
        if (g.decimals && i === g.digits - g.decimals) (marks.push({ text: '.', x: x - 0.2 }), (x += 0.12));
        out.push({ k: k++, x });
        x += 0.5;
      }
      if (g.after) (marks.push({ text: g.after, x: x + 0.02 }), (x += 0.24 * g.after.length + 0.1));
      x += 0.12;
    }
    const mid = (x - 0.62) / 2;
    return { out: out.map((c) => ({ ...c, x: c.x - mid })), marks: marks.map((m) => ({ ...m, x: m.x - mid })), width: x + 0.2 };
  }, [groups]);
  return (
    <group position={[0, 0, 0.02]}>
      <Block mat="blackSteel" size={[Math.min(TOOL_W, cells.width + 0.3), 1.26, 0.12]} position={[0, 0, -0.06]} bevel={0.05} cast={false} />
      {cells.out.map((c) => (
        <Roller key={c.k} digit={digits[c.k]} x={c.x} live={live} onChange={(d) => onChange(composeWheels(digits.map((v, i) => (i === c.k ? d : v)), groups))} />
      ))}
      {cells.marks.map((m, i) => (
        <Engraving key={i} text={m.text} height={m.text === '.' ? 0.7 : 0.34} color="#f4e6c4" glow position={[m.x, m.text === '.' ? -0.12 : 0, 0.34]} />
      ))}
    </group>
  );
}

function Tiles({ tokens, again, value, live, onChange }: { tokens: readonly string[]; again: boolean; value: string; live: boolean; onChange: (v: string) => void }) {
  const placed = value.trim() ? value.trim().toUpperCase().replace(/0X/g, '0x').split(/[\s,，]+/) : [];
  const wide = Math.max(...tokens.map((t) => t.length));
  const n = Math.max(tokens.length, 5);
  const w = Math.min(TOOL_W / n, 0.3 + wide * 0.2);
  const tile = w - 0.06;
  const x = (i: number, count: number) => (i - (count - 1) / 2) * w;
  // each token keeps its identity as it moves between the tray and the rail
  const used = new Set<number>();
  const rail = placed.slice(0, n).map((t) => {
    const k = tokens.findIndex((c, i) => c === t && (again || !used.has(i)));
    if (k >= 0) used.add(k);
    return k;
  });
  return (
    <group>
      <Block mat="walnut" tint="#6d5138" size={[n * w + 0.16, 0.5, 0.08]} position={[0, 0.26, -0.03]} bevel={0.03} cast={false} />
      <Block mat="brass" size={[n * w + 0.16, 0.05, 0.16]} position={[0, 0.01, 0.02]} bevel={0.02} cast={false} />
      {tokens.map((t, i) => {
        const at = again ? -1 : rail.indexOf(i);
        const on = at >= 0;
        return (
          <Glide key={i} at={[on ? x(at, n) : x(i, tokens.length), on ? 0.27 : -0.3, 0.06]} rate={14}>
            <TokenTile text={t} width={tile} live={live} on={on} onPress={() => onChange(on ? placed.filter((_, k) => k !== at).join(' ') : placed.length < n ? [...placed, t].join(' ') : value)} />
          </Glide>
        );
      })}
      {again
        ? placed.slice(0, n).map((t, i) => (
            <group key={`p${i}`} position={[x(i, n), 0.27, 0.06]}>
              <TokenTile text={t} width={tile} live={live} on onPress={() => onChange(placed.filter((_, k) => k !== i).join(' '))} />
            </group>
          ))
        : null}
    </group>
  );
}

function TokenTile({ text, width, live, on, onPress }: { text: string; width: number; live: boolean; on: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group {...handlers} onClick={press(live, () => (sfx('press'), onPress()))} position={[0, hot ? 0.03 : 0, 0]}>
      <Block mat="ceramic" tint={on ? '#f0bd4c' : hot ? '#fff3d6' : IVORY} size={[width, 0.44, 0.14]} bevel={0.05} />
      <Engraving text={text} height={Math.min(0.36, (width / text.length) * 1.5)} mono color={INK} weight={700} position={[0, 0, 0.075]} />
    </group>
  );
}

/** The stamp that settles an answer. It comes down hard, then says what it is good for next. */
function Stamp({ text, tone, live, onPress }: { text: string; tone: string; live: boolean; onPress: () => void }) {
  const head = useRef<THREE.Group>(null);
  const [down, setDown] = useState(false);
  const { hot, handlers } = useHot(live);
  const y = useSpring(down ? -0.3 : hot ? 0.05 : 0, down ? 900 : 260, down ? 40 : 18);
  useFrame(() => {
    head.current!.position.y = 0.42 + y.current;
  });
  useEffect(() => {
    if (!down) return;
    const t = window.setTimeout(() => setDown(false), 130);
    return () => window.clearTimeout(t);
  }, [down]);
  return (
    <group>
      <Block mat="blackSteel" size={[1.16, 0.12, 1.16]} position={[0, 0.06, 0]} bevel={0.05} />
      <group
        {...handlers}
        onClick={press(live, () => {
          sfx('relay', { pitch: 0.7 });
          setDown(true);
          onPress();
        })}
      >
        <group ref={head}>
          <mesh material={material('brass')} position={[0, -0.1, 0]} castShadow>
            <cylinderGeometry args={[0.4, 0.46, 0.2, 40]} />
          </mesh>
          <mesh material={material('steel')} position={[0, 0.14, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.13, 0.34, 20]} />
          </mesh>
          <mesh position={[0, 0.5, 0]} castShadow material={material('enamel', live ? tone : '#6b5a4a')}>
            <sphereGeometry args={[0.27, 32, 24]} />
          </mesh>
        </group>
        <HitBox size={[1.3, 1.3, 1.3]} position={[0, 0.6, 0]} />
      </group>
      <group position={[0, 0.02, 0.82]} rotation={[-0.9, 0, 0]}>
        <Block mat="brass" tint={live ? '#d8b06a' : '#8a7046'} size={[1.36, 0.42, 0.05]} bevel={0.02} cast={false} />
        <Engraving text={text} height={0.32} color={INK} weight={700} position={[0, 0, 0.03]} />
      </group>
    </group>
  );
}

/**
 * The reading desk at the front of every table: a question slip, something to answer it with, and
 * the stamp. Nothing on it needs a keyboard; the strip under the picture takes the same answers.
 */
export function AnswerDesk({ questions, quiz, dispatch, live, tools, position, waits, onOpen, away = false }: { questions: readonly QuizQuestion[]; quiz: Quiz; dispatch: (a: QuizAction) => void; live: boolean; tools: Readonly<Record<string, Tool>>; position: V3; /** Questions that are not open yet, with the reason. */ waits?: Readonly<Record<string, string>>; /** The slip on top has changed: bring its machine along. */ onOpen?: (id: string) => void; /** The chapter is over: the desk folds away under the table. */ away?: boolean }) {
  const { question: q, open: turn } = useAsk(questions, quiz);
  const open = (id: string) => {
    turn(id);
    onOpen?.(id);
  };
  const slot = slotOf(quiz, q.id);
  const wait = waits?.[q.id];
  const free = live && !slot.locked && wait === undefined;
  const right = slot.locked && isCorrect(q, slot.value);
  const wrong = slot.locked && !right;
  const tool = tools[q.id];
  const next = right ? questions.find((x) => !solved(x, quiz)) : undefined;
  const text = wait ?? (right ? `${q.explain?.() ?? '答对了。'}` : wrong ? `「${shown(q, slot.value)}」不对。对照上面再想想，再试一次。` : q.prompt);
  const answer = (value: string) => dispatch({ type: 'answer', id: q.id, value });
  const paper = useRef<THREE.Group>(null);
  const jolt = useSpring(slot.locked ? 1 : 0, 520, 14);
  useFrame(() => {
    paper.current!.position.y = 0.03 * Math.sin(jolt.current * Math.PI);
  });
  const root = useRef<THREE.Group>(null);
  const sunk = useSpring(away ? 1 : 0, 40, 12);
  useFrame(() => {
    root.current!.position.y = position[1] - 2.6 * sunk.current;
    root.current!.visible = sunk.current < 0.9;
  });
  return (
    <group ref={root} position={[...position]}>
      <group rotation={[-0.72, 0, 0]}>
        <Block mat="walnut" tint="#8d6a4a" size={[DESK_W, 1.62, 0.3]} position={[0, 0, -0.18]} bevel={0.08} />
        <Block mat="felt" tint="#1f4a3a" size={[TOOL_W + 0.3, 1.36, 0.06]} position={[TOOL_X, 0, -0.03]} bevel={0.02} cast={false} />
        <Block mat="brass" size={[DESK_W + 0.04, 0.07, 0.34]} position={[0, -0.8, -0.14]} bevel={0.02} cast={false} />
        {questions.map((x, i) => (
          <group key={x.id} position={[-DESK_W / 2 + 0.42, ((questions.length - 1) / 2 - i) * 0.36, 0.05]}>
            <Key position={[0, 0, 0]} width={0.4} height={0.28} size={0.26} text={String(i + 1)} on={x.id === q.id} live={live} tint={solved(x, quiz) ? '#9fce9c' : undefined} onPress={() => open(x.id)} />
          </group>
        ))}
        <group ref={paper} position={[0, 0, 0]}>
          <Sheet width={PAPER_W} height={1.34} position={[-DESK_W / 2 + 0.78 + PAPER_W / 2, 0, 0.012]} text={text} size={text.length > 74 ? 0.19 : text.length > 48 ? 0.215 : 0.24} stamp={right ? { text: '对', color: '#2f7d4b' } : wrong ? { text: '不对', color: '#b8402c' } : null} ground={right ? '#dfe3c0' : wrong ? '#ecd0b6' : '#e6dabd'} />
        </group>
        <group position={[TOOL_X, 0, 0.1]}>
          {tool.kind === 'wheels' ? <Wheels groups={tool.groups} value={slot.value} live={free} onChange={answer} /> : null}
          {tool.kind === 'tiles' ? <Tiles tokens={tool.tokens} again={tool.again ?? false} value={slot.value} live={free} onChange={answer} /> : null}
          {tool.kind === 'keys'
            ? keyRow(q.options!.map((o) => o.label)).map(({ x, w, size, text }, i) => {
                const o = q.options![i];
                return <Key key={o.value} position={[x, 0, 0.02]} width={w} height={0.7} text={text} size={size} on={slot.value === o.value} live={free} onPress={() => answer(o.value)} />;
              })
            : null}
          {tool.kind === 'elsewhere' ? <Sheet width={TOOL_W} height={1.1} position={[0, 0, 0]} text={slot.value ? `${tool.how}\n现在指着 ${slot.value}${q.unit ? ` ${q.unit}` : ''}。` : tool.how} size={0.22} color="#f2e6c8" ground="#1f4a3a" weight={500} /> : null}
        </group>
      </group>
      <group position={[DESK_W / 2 - 0.92, -0.32, 0.3]}>
        <Stamp
          text={wrong ? '再试一次' : right ? (next ? '下一题' : '都答完了') : '盖章确认'}
          tone={wrong ? BAD : right ? GOOD : AMBER}
          live={live && wait === undefined && (right ? next !== undefined : wrong || slot.value.trim() !== '')}
          onPress={() => (right ? next && open(next.id) : dispatch({ type: wrong ? 'retry' : 'commit', id: q.id }))}
        />
      </group>
    </group>
  );
}

const ems = (l: string) => [...l].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 1 : 0.6), 0);
/** Keys side by side, each as wide as its words need; a remark in brackets goes on a second line. */
function keyRow(labels: readonly string[]) {
  const free = TOOL_W - 0.1 - 0.12 * (labels.length - 1);
  const fit = (texts: readonly string[]) => {
    const need = texts.map((t) => Math.max(1.9, ...t.split('\n').map(ems)) + 0.6);
    return { texts, need, unit: free / need.reduce((a, b) => a + b, 0) };
  };
  const one = fit(labels);
  const { texts, need, unit } = one.unit > 0.26 ? one : fit(labels.map((l) => l.replace(/(?=（)/, '\n')));
  let x = -(TOOL_W - 0.1) / 2;
  return need.map((n, i) => {
    const w = n * unit;
    const at = x + w / 2;
    x += w + 0.12;
    return { x: at, w, text: texts[i], size: Math.min(texts[i].includes('\n') ? 0.32 : 0.34, unit * 1.05) };
  });
}

const shown = (q: QuizQuestion, value: string) => q.options?.find((o) => o.value === value)?.label ?? value;
