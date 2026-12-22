import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { parentIndex, slotProblems, type TraversalOrder } from '../../engine/tree.ts';
import { LABELS, ORDER_NAME, SLOT_COUNT, TARGET_SLOTS, TREE_QUESTIONS, slotsCorrect, traversalOpen, treeEvents, type TreeAction, type TreeState } from '../../levels/treeRuntime.ts';
import { AnswerDesk, type Tool } from '../archive/AnswerDesk.tsx';
import { HitBox, Key, Plate, press, useChime } from '../archive/parts.tsx';
import { Wing, stretch } from '../archive/strings.tsx';
import { BED, LETTER_TILES, LYING, PITCH, TILES, airAt, bedAt, rackAt } from './bedMath.ts';
import { DESK } from './layout.ts';
import { ROW_TINTS } from './TableAct.tsx';
import type { Face } from './Tray.tsx';

const ORDERS: readonly TraversalOrder[] = ['pre', 'in', 'post'];
const letters: Tool = { kind: 'tiles', tokens: LABELS };
const TOOLS: Readonly<Record<string, Tool>> = {
  pre: letters,
  in: letters,
  post: letters,
  parent: { kind: 'wheels', groups: [{ before: 'H', digits: 2 }, { before: '父', digits: 2 }] },
};
const TINT: Readonly<Record<string, string>> = { A: ROW_TINTS[0], B: ROW_TINTS[1], C: ROW_TINTS[2], D: ROW_TINTS[3], F: '#cdbbd6' };
const slots = Array.from({ length: SLOT_COUNT }, (_, k) => ({ id: String(k + 1), at: bedAt(k), reach: 60 }));

export interface TreeHands {
  readonly state: TreeState;
  readonly dispatch: (a: TreeAction) => void;
}
/** Puts a letter into a cell whatever was in hand before. */
export function putLetter({ state, dispatch }: TreeHands, label: string, index: number) {
  if (state.selected !== label) dispatch({ type: 'select', label });
  dispatch({ type: 'place', index });
}

export function treeFaces(h: TreeHands, visited: ReadonlySet<string>, now: string | null): Face[] {
  const { state, dispatch } = h;
  const faces: Face[] = Array.from({ length: TILES }, (_, t) => ({ at: bedAt((t * 7) % 32, -0.5), rotation: LYING, scale: 0.001, text: '', tint: '#d8caa6' }));
  LABELS.forEach((l, k) => {
    const i = state.slots.indexOf(l);
    const held = state.selected === l;
    const at = i > 0 ? bedAt(i - 1, held || l === now ? 0.4 : 0.14) : rackAt(k);
    faces[LETTER_TILES[l]] = {
      at: i > 0 ? at : [at[0], at[1] + (held ? 0.28 : 0), at[2]],
      rotation: i > 0 ? LYING : [-0.75, 0, 0],
      scale: 1,
      text: l,
      tint: held || l === now ? '#ffd25e' : visited.has(l) ? '#a9cf8f' : (TINT[l] ?? '#e3d6b4'),
      grab: {
        spots: slots,
        onDrop: (s) => (s !== null ? putLetter(h, l, Number(s)) : i > 0 && dispatch({ type: 'clear', index: i })),
        onTap: () => (i > 0 && state.selected && state.selected !== l ? dispatch({ type: 'place', index: i }) : dispatch({ type: 'select', label: l })),
      },
    };
  });
  return faces;
}

/* ---------------- the tree in the air ---------------- */

const thread = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
const branch = new THREE.CylinderGeometry(0.055, 0.055, 1, 12);
const medal = new THREE.CylinderGeometry(0.4, 0.4, 0.14, 40);
const rim = new THREE.TorusGeometry(0.4, 0.055, 14, 48);

/** A node rises from its cell on a thread and grows a branch to its parent, if it has one. */
function AirNode({ index, label, parent, lit, now }: { index: number; label: string; parent: boolean; lit: boolean; now: boolean }) {
  const node = useRef<THREE.Group>(null);
  const line = useRef<THREE.Mesh>(null);
  const arm = useRef<THREE.Mesh>(null);
  const v = useMemo(() => ({ cell: new THREE.Vector3(...bedAt(index - 1, 0.2)), home: new THREE.Vector3(...airAt(index)), up: new THREE.Vector3(...airAt(Math.max(1, parentIndex(index)))), at: new THREE.Vector3(...bedAt(index - 1, 0.2)), tip: new THREE.Vector3(), goal: new THREE.Vector3() }), [index]);
  const t = useRef(index * 1.7);
  const grown = useRef(0);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const still = stageBridge.motionReduced();
    t.current += dt;
    v.goal.copy(v.home);
    // an orphan hangs loose
    if (!parent && index > 1 && !still) v.goal.x += Math.sin(t.current * 2.2) * 0.12;
    v.at.lerp(v.goal, still ? 1 : 1 - Math.exp(-5 * dt));
    node.current!.position.copy(v.at);
    grown.current += ((parent && index > 1 ? 1 : 0) - grown.current) * (still ? 1 : 1 - Math.exp(-6 * dt));
    stretch(line.current!, v.cell, v.at);
    v.tip.lerpVectors(v.at, v.up, grown.current);
    stretch(arm.current!, v.at, v.tip);
    arm.current!.visible = grown.current > 0.02;
  });
  const orphan = !parent && index > 1;
  return (
    <group>
      <mesh ref={line} geometry={thread} material={material('brass')} />
      <mesh ref={arm} geometry={branch} material={material('walnut', lit ? '#f0bd4c' : '#c2a07a')} castShadow />
      <group ref={node}>
        <group rotation={[-0.1, 0, 0]} scale={now ? 1.25 : 1}>
          <mesh geometry={medal} material={material('ceramic', orphan ? '#e0705a' : now ? '#ffd25e' : lit ? '#a9cf8f' : (TINT[label] ?? '#efe2bf'))} rotation={[Math.PI / 2, 0, 0]} castShadow />
          <mesh geometry={rim} material={material('brass')} castShadow />
          <Engraving text={label} height={0.62} weight={700} color="#24160a" position={[0, 0, 0.08]} />
        </group>
        <group position={[index % 2 ? 0.64 : -0.64, 0.2, 0.02]}>
          <Block mat="walnut" tint="#6b4d35" size={[index > 9 ? 0.6 : 0.42, 0.36, 0.08]} bevel={0.03} cast={false} />
          <Engraving text={String(index)} height={0.36} mono glow color="#fff0c4" position={[0, 0, 0.045]} />
        </group>
      </group>
    </group>
  );
}

/** The tree that is to be stored, drawn on a card. */
function Chart() {
  return (
    <group position={[7.3, 0, 0.5]} rotation={[0, -0.28, 0]}>
      <mesh material={material('brass')} position={[0, 0.35, -0.2]} castShadow>
        <cylinderGeometry args={[0.06, 0.09, 0.7, 20]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.05, -0.2]} castShadow>
        <cylinderGeometry args={[0.44, 0.5, 0.1, 36]} />
      </mesh>
      <group position={[0, 1.6, 0]} rotation={[-0.3, 0, 0]}>
        <Block mat="walnut" tint="#7a583c" size={[2.9, 2.9, 0.1]} position={[0, 0, -0.06]} bevel={0.05} />
        <Painting
          width={2.7}
          height={2.7}
          px={150}
          text={`要存的树${LABELS.join('')}`}
          deps={[]}
          draw={(c, w, h) => {
            c.fillStyle = '#cfc4a4';
            c.fillRect(0, 0, w, h);
            c.textBaseline = 'middle';
            c.textAlign = 'center';
            c.fillStyle = '#5a4a34';
            c.font = uiFont(34, 700);
            c.fillText('要存的树', w / 2, 32);
            const at = (i: number) => {
              const level = Math.floor(Math.log2(i));
              return [((i - 2 ** level + 0.5) / 2 ** level) * w, 98 + level * 86] as const;
            };
            c.strokeStyle = '#8a6a42';
            c.lineWidth = 6;
            TARGET_SLOTS.forEach((l, i) => {
              if (!l || i < 2) return;
              c.beginPath();
              c.moveTo(...at(i));
              c.lineTo(...at(parentIndex(i)));
              c.stroke();
            });
            TARGET_SLOTS.forEach((l, i) => {
              if (!l) return;
              const [x, y] = at(i);
              c.fillStyle = '#f2c65c';
              c.beginPath();
              c.arc(x, y, 28, 0, 7);
              c.fill();
              c.fillStyle = '#23170b';
              c.font = uiFont(40, 700);
              c.fillText(l, x, y + 3);
            });
          }}
        />
      </group>
    </group>
  );
}

/** One empty cell of the tray, to click a letter into. */
function Slot({ index, live, onPress }: { index: number; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[...bedAt(index - 1, 0.03)]} rotation={[BED.tilt, 0, 0]} {...handlers} onClick={press(live, onPress)}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} visible={hot}>
        <planeGeometry args={[PITCH.x - 0.14, 0.8]} />
        <meshBasicMaterial color="#ffd25e" transparent opacity={0.5} depthWrite={false} toneMapped={false} />
      </mesh>
      <HitBox size={[PITCH.x - 0.1, 0.16, PITCH.z - 0.1]} />
    </group>
  );
}

export function TreeAct({ hands, cursor, on, live, closing, words, bad }: { hands: TreeHands; /** Steps of the walk to show. */ cursor: number; on: boolean; live: boolean; closing: boolean; words: string; bad: boolean }) {
  const { state, dispatch } = hands;
  const open = traversalOpen(state);
  const events = treeEvents(state.order);
  const right = slotsCorrect(state.slots);
  const [running, setRunning] = useState(false);
  useEffect(() => setRunning(false), [state.order, on]);
  useEffect(() => {
    if (!running || !live) return;
    if (state.cursor >= events.length) return setRunning(false);
    const t = window.setTimeout(() => dispatch({ type: 'cursor', cursor: state.cursor + 1 }), state.cursor ? 520 : 160);
    return () => window.clearTimeout(t);
  }, [running, live, state.cursor, events.length, dispatch]);
  const filled = state.slots.filter(Boolean).length;
  useChime(filled, () => on && sfx(right ? 'success' : 'relay', { pitch: 0.8 + filled * 0.05, gain: 0.7 }));
  useChime(cursor, () => on && cursor && sfx('pluck', { pitch: 0.7 + cursor * 0.09, gain: 0.7 }));
  const seen = new Set(events.slice(0, cursor).flatMap((e) => (e.kind === 'tvisit' ? [e.index] : [])));
  const now = cursor ? events[cursor - 1] : null;
  return (
    <>
      {on
        ? state.slots.map((l, i) => (l && i > 0 ? <AirNode key={`${l}${i}`} index={i} label={l} parent={i === 1 || Boolean(state.slots[parentIndex(i)])} lit={right && seen.has(i)} now={right && now?.kind === 'tvisit' && now.index === i} /> : null))
        : null}
      <Wing on={on} from={[6, 0, 0]}>
        <Chart />
      </Wing>
      <Wing on={on && !closing} from={[0, -5, 0]}>
        <Block mat="walnut" tint="#a08468" size={[8.8, 0.2, 0.8]} position={[BED.x, 0.1, 3.5]} bevel={0.05} />
        <group position={[-6.55, 0.98, 2.0]} rotation={[-0.4, 0.16, 0]}>
          <Block mat="walnut" tint="#a08468" size={[1.9, 1.9, 0.2]} position={[0, 0, -0.16]} bevel={0.06} />
          {ORDERS.map((o, k) => (
            <Key key={o} position={[0, 0.58 - k * 0.56, 0]} width={1.5} text={ORDER_NAME[o]} on={state.order === o} live={live} onPress={() => dispatch({ type: 'order', order: o })} />
          ))}
        </group>
        <PushButton position={[6.6, 0, 2.7]} radius={0.36} lit={running} disabled={!live || !open || !right} color={running ? '#e8894b' : '#f5c451'} onPress={() => (state.cursor >= events.length && dispatch({ type: 'cursor', cursor: 0 }), setRunning((r) => !r))}>
          <Plate text={running ? '停一停' : '走一遍'} height={0.36} position={[0, 0.04, 0.78]} rotation={[-0.95, 0, 0]} />
        </PushButton>
        <Plate text={words} height={0.42} width={9.4} position={[BED.x + 0.2, 0.14, 4.14]} rotation={[-0.85, 0, 0]} tint={bad ? '#e8a08a' : right ? '#b9d08a' : '#dcbd80'} />
      </Wing>
      {on ? Array.from({ length: SLOT_COUNT }, (_, k) => (state.slots[k + 1] ? null : <Slot key={k} index={k + 1} live={live && state.selected !== null} onPress={() => dispatch({ type: 'place', index: k + 1 })} />)) : null}
      {on ? <AnswerDesk questions={TREE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={DESK} away={closing} onOpen={(id) => ORDERS.includes(id as TraversalOrder) && dispatch({ type: 'order', order: id as TraversalOrder })} /> : null}
    </>
  );
}

export function treeWords(s: TreeState): string {
  const problem = slotProblems(s.slots)[0];
  if (problem) return `${problem}。孩子要放在父亲的 2i 或 2i + 1。`;
  const filled = s.slots.filter(Boolean).length;
  if (s.selected) return s.selected === 'A' ? '根放在第 1 格。' : `${s.selected} 的父亲在第几格？左孩子放 2i，右孩子放 2i + 1。`;
  if (slotsCorrect(s.slots)) {
    const ev = s.cursor ? treeEvents(s.order)[s.cursor - 1] : null;
    if (ev?.kind === 'tvisit') return `${ORDER_NAME[s.order]}：${ev.order.join(' ')}`;
    return traversalOpen(s) ? '存好了。按「走一遍」，看它按这个顺序访问。' : `存好了，一根指针也没用。猜猜${ORDER_NAME[s.order]}遍历的顺序。`;
  }
  if (filled === LABELS.length) return '空中的树和右边那张图还不一样。对一对，哪个放错了格子？';
  return filled ? '照右边的图往下放。没有孩子的格子就空着。' : '把字母拖进格子：根放第 1 格，第 i 格的孩子放第 2i 和 2i + 1 格。';
}
