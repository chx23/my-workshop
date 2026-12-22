import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { TreeNode } from '../../../../platform/relics.ts';
import { prettySymbol, type ParseOutcome } from '../../engine/grammar.ts';
import { CANDIDATES, PUBLIC_CASES, VARIABLES, analyse, casePasses, currentSentence, findGap, findWitness, partialTree, plainNumber, treeValue, turnWord, verdictOf, type Candidate, type GrammarAction, type GrammarState } from '../../levels/grammarRuntime.ts';
import { HALF_BOARDS, MOLDS, PLATE_AT, WHOLE_BOARD, chipWidth, layPlate, layoutParseTree, nameOf, widthOf, type PlacedNode, type TreeBox } from '../grammarLayout.ts';
import { bracketed, crosscheck, working, type Crosscheck } from '../../levels/crosscheck.ts';
import { DESK } from '../pipelineLayout.ts';
import { HungTree } from './HungTree.tsx';
import { AMBER, CREAM, FACES, Grab, INK, Key, Printed, Result, Rim, Tag, TypeBlock, WRONG, rodGeometry, setRod, useSince, type Face, type Socket } from './parts.tsx';

/** Every kind of phrase has a name and a colour; a block fits only a socket of its own colour. */
const PHRASES: Record<string, { readonly name: string; readonly face: Face }> = {
  Statement: { name: nameOf('Statement'), face: { mat: 'enamel', tint: '#2d4c63', ink: '#fbf3e0' } },
  Expression: { name: nameOf('Expression'), face: { mat: 'enamel', tint: '#9a3421', ink: '#fff3e2' } },
  Term: { name: nameOf('Term'), face: { mat: 'enamel', tint: '#35614d', ink: '#f6f3df' } },
  Factor: { name: nameOf('Factor'), face: { mat: 'ceramic', tint: '#e2bd68', ink: INK } },
};
const faceOf = (s: string): Face => PHRASES[s]?.face ?? (/^\w+$/.test(s) ? FACES.ident : FACES.operator);

/**
 * The grammar bench. Rules lie on the desk as moulds; put one into a socket of its colour and it is
 * in use, and the real parser casts the tree again. A sentence that can be read two ways grows two
 * trees side by side, and each is worked out to its own number. One tree can be held against the one
 * the compiler of the first act builds from the same sentence.
 */
export function GrammarBench({ state, dispatch, live, open, beside = null }: {
  state: GrammarState;
  dispatch: (a: GrammarAction) => void;
  live: boolean;
  /** Show the results at once, without asking first. */
  open: boolean;
  /** In the closing scene the tree the compiler made in the first act hangs on the left half. */
  beside?: { readonly expr: string; readonly tree: TreeNode } | null;
}) {
  const text = currentSentence(state);
  const outcome = useMemo(() => analyse(state.enabled, text), [state.enabled, text]);
  const part = useMemo(() => (outcome.accepted ? null : partialTree(state.enabled, outcome)), [state.enabled, outcome]);
  const since = useSince(state.growTick);
  const [held, setHeld] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const two = outcome.trees.length > 1 && !beside;
  const values = outcome.trees.map(treeValue);
  const same = values.length > 1 && values[0] === values[1];
  /* the same sentence, given to the compiler of C01 */
  const asked = state.tab === 'machine' || Boolean(beside);
  const check = useMemo(() => (asked && outcome.trees.length === 1 ? crosscheck(outcome.trees[0], outcome.tokens) : null), [asked, outcome]);
  const duel = beside ? null : check;
  const known = open || state.bet !== null || (!two && !duel);
  const n = outcome.tokens.length;
  const boxes: readonly TreeBox[] = beside || duel ? [HALF_BOARDS[1]] : two ? HALF_BOARDS : [WHOLE_BOARD];
  const trees = outcome.accepted ? (beside ? [outcome.trees[Math.min(state.treeIndex, outcome.trees.length - 1)]] : outcome.trees) : part ? [part] : [];
  const placed = trees.map((t, i) => layoutParseTree(t, Math.max(n, 1), boxes[i]));
  const heldLhs = held ? CANDIDATES.find((c) => c.id === held)!.lhs : null;
  // while a mould is in the hand every node is a socket, right or wrong: a wrong one says why
  const sockets: Socket[] = placed.flatMap((p, i) => p.nodes.filter((q) => q.tree.productionId !== null).map((q) => ({ id: `${i}|${q.key}|${q.tree.symbol}`, at: q.position, radius: 0.75 })));
  if (!placed.length) sockets.push({ id: '0|root|Statement', at: [0, WHOLE_BOARD.top, 0], radius: 0.9 });

  const plug = (c: Candidate, socket: string | null) => {
    setHeld(null);
    if (!socket) return;
    const want = socket.split('|')[2];
    if (want !== c.lhs) {
      sfx('error');
      return setRefused(`这块长在「${nameOf(c.lhs)}」下面，插不进「${nameOf(want)}」`);
    }
    setRefused(null);
    dispatch({ type: 'set', id: c.id, on: true });
  };
  const flip = (c: Candidate) => {
    setRefused(null);
    dispatch({ type: 'set', id: c.id, on: !state.enabled.includes(c.id) });
  };

  return (
    <group userData={{ station: true }}>
      <Board legend={!two && !beside && !duel} />
      {trees.length ? (
        placed.map((p, i) => (
          <RuleTree
            key={i}
            nodes={p.nodes}
            since={since}
            wanted={heldLhs}
            over={over?.startsWith(`${i}|`) ? over.split('|')[1] : null}
            lit={two && state.treeIndex === i}
            sums={known || duel ? 'shown' : 'covered'}
            onPick={live && two ? () => dispatch({ type: 'showTree', index: i }) : undefined}
          />
        ))
      ) : (
        <group position={[0, WHOLE_BOARD.top, 0]}>
          <TypeBlock text={PHRASES.Statement.name} width={0.9} height={0.42} size={0.32} mono={false} face={PHRASES.Statement.face} rim={heldLhs === 'Statement' ? AMBER : null} />
        </group>
      )}
      {!outcome.accepted ? <Loose tokens={outcome.tokens} from={part ? part.end : 0} failAt={outcome.failAt} box={boxes[0]} /> : null}
      {two || beside || duel ? <Block mat="iron" tint="#39413f" size={[0.08, 5.4, 0.1]} position={[0, 5.1, -0.3]} /> : null}
      {beside ? (
        <>
          <HungTree tree={beside.tree} position={[-2.05, 6.6, 0]} width={3} height={3.1} scale={0.9} />
          <Reading who="C01 那句的树" how={beside.expr} x={-2.05} />
          <Reading who="你的规则长的树" x={2.02} />
        </>
      ) : null}
      {duel ? (
        <>
          <HungTree tree={duel.compiler.tree} position={[-2.02, WHOLE_BOARD.top, 0]} width={3} height={3.4} scale={0.9} worth={(t) => plainNumber(working(t, true).value)} covered={!known} />
          <Reading who="编译器" how={bracketed(duel.compiler.tree)} x={-2.02} />
          <Reading who="你的规则" how={bracketed(duel.mine.tree)} x={2.02} />
        </>
      ) : null}
      <group position={[0, DESK.y, DESK.z]} rotation={[DESK.tilt, 0, 0]}>
        <Block mat="iron" tint="#1d2322" size={[8.8, 0.3, 4.3]} position={[0, -0.17, 0.3]} bevel={0.06} />
        <Block mat="brass" tint="#a98650" size={[8.8, 0.08, 0.08]} position={[0, 0, 2.42]} cast={false} />
        <Block mat="walnut" tint="#5d4431" size={[8.0, 0.06, 2.56]} position={[0, 0, 0.84]} cast={false} />
        <Sentence outcome={outcome} live={live} onTurn={(at) => (sfx('tick'), dispatch({ type: 'custom', text: turnWord(outcome.tokens, at) }))} />
        {beside ? null : MOLDS.map(({ c, w, at }) => (
          <Mold
            key={c.id}
            c={c}
            width={w}
            at={at}
            on={state.enabled.includes(c.id)}
            sockets={sockets}
            live={live}
            onHold={() => setHeld(c.id)}
            onOver={(s) => {
              setHeld(c.id);
              setOver(s);
            }}
            onDrop={(s) => {
              setOver(null);
              plug(c, s);
            }}
            onTap={() => {
              setHeld(null);
              flip(c);
            }}
          />
        ))}
        <Cases state={state} live={live} onPick={(index) => dispatch({ type: 'selectCase', index })} />
      </group>
      <Verdict state={state} outcome={outcome} values={values} same={same} known={known} two={two} check={check} closing={Boolean(beside)} refused={refused} live={live} dispatch={dispatch} />
    </group>
  );
}

const readingWidth = (text: string) => [...text].reduce((sum, c) => sum + (c > '\u2fff' ? 0.29 : 0.166), 0.2);
/** Whose tree it is, and how it reads with the brackets written out. */
function Reading({ who, how, x }: { who: string; how?: string; x: number }) {
  // a sentence that would have to be set too small to read is left out, its tree says enough
  const full = `${who}：${how}`;
  const text = how && readingWidth(full) <= 4.0 ? full : who;
  return <Tag text={text} width={readingWidth(text)} size={0.29} position={[x, 2.42, -0.1]} />;
}

function Board({ legend }: { legend: boolean }) {
  const names = ['Statement', 'Expression', 'Term', 'Factor'];
  return (
    <group>
      <Block mat="blackSteel" tint="#20282a" size={[8.3, 5.9, 0.08]} position={[0, 5.25, -0.42]} bevel={0.03} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="iron" tint="#39413f" size={[0.18, 7.6, 0.22]} position={[s * 4.2, 4.4, -0.34]} />
      ))}
      <Block mat="iron" tint="#39413f" size={[8.7, 0.18, 0.24]} position={[0, 8.2, -0.34]} />
      {legend && names.map((s, i) => (
        <group key={s} position={[-3.5, 7.8 - i * 0.3, -0.36]}>
          <Block mat={PHRASES[s].face.mat} tint={PHRASES[s].face.tint} size={[0.16, 0.16, 0.05]} position={[-0.4, 0, 0]} bevel={0.02} cast={false} />
          <Printed text={s} mono height={0.26} weight={500} color="#d8cfba" align="left" position={[-0.27, 0, 0.02]} />
        </group>
      ))}
      <Printed text={Object.entries(VARIABLES).map(([k, v]) => `${k} = ${v}`).join('\n')} mono height={0.29} weight={500} color="#d8cfba" align="right" position={[4.0, 7.42, -0.36]} />
    </group>
  );
}

/** One casting of the grammar: phrases as coloured blocks, words as type at the foot. */
function RuleTree({ nodes, since, wanted = null, over = null, lit = false, sums, onPick }: {
  nodes: readonly PlacedNode[];
  since: RefObject<number>;
  wanted?: string | null;
  over?: string | null;
  lit?: boolean;
  sums: 'shown' | 'covered' | 'none';
  onPick?: () => void;
}) {
  const at = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);
  const root = nodes[0];
  const { hot, handlers } = useHot(Boolean(onPick));
  return (
    <group {...handlers} onClick={onPick ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press', { gain: 0.5 }), onPick())) : undefined}>
      {nodes.map((n) => (
        <Sprout key={n.key} n={n} parent={n.parent ? at.get(n.parent)! : null} since={since} rim={over === n.key ? (wanted === n.tree.symbol ? AMBER : WRONG) : wanted && wanted === n.tree.symbol && n.tree.productionId ? '#a9803a' : null} sums={sums} />
      ))}
      <Rim on={lit || hot} size={[1.0, 0.52, 0.1]} position={[root.position[0], root.position[1], -0.1]} color={lit ? AMBER : CREAM} />
    </group>
  );
}

function Sprout({ n, parent, since, rim, sums }: { n: PlacedNode; parent: PlacedNode | null; since: RefObject<number>; rim: string | null; sums: 'shown' | 'covered' | 'none' }) {
  const body = useRef<THREE.Group>(null);
  const rod = useRef<THREE.Mesh>(null);
  const [a, b, tip] = useMemo(() => [new THREE.Vector3(...n.position).setZ(-0.12), new THREE.Vector3(...(parent?.position ?? n.position)).setZ(-0.12), new THREE.Vector3()], [n, parent]);
  const word = n.tree.productionId === null;
  useFrame(() => {
    const k = THREE.MathUtils.smoothstep(since.current, 0.15 + n.order * 0.14, 0.45 + n.order * 0.14);
    body.current!.scale.setScalar(Math.max(0.001, k));
    if (!rod.current) return;
    rod.current.visible = k > 0.02;
    setRod(rod.current, b, tip.copy(b).lerp(a, k));
  });
  // a rule with an operator in it is a sum: its result hangs beside it
  const op = n.tree.children.length === 3 && n.tree.children[1].symbol !== '=';
  const top = n.order === 0 && !word;
  const v = (op || top) && sums !== 'none' ? treeValue(n.tree) : null;
  const w = widthOf(n.tree.symbol) + (word ? 0 : 0.04);
  return (
    <group>
      {parent ? <mesh ref={rod} geometry={rodGeometry} material={material(word ? 'steel' : 'brass', word ? '#6c757c' : undefined)} castShadow /> : null}
      <group ref={body} position={[...n.position]}>
        <TypeBlock text={nameOf(n.tree.symbol)} width={w} height={0.4} depth={0.26} size={word ? 0.36 : 0.31} mono={word} face={faceOf(n.tree.symbol)} rim={rim} />
        {!word ? <Block mat="steel" tint="#5c666b" size={[0.2, 0.09, 0.14]} position={[0, 0.23, 0]} bevel={0.02} cast={false} /> : null}
        {v !== null ? (
          <Result value={plainNumber(v)} top={top} covered={sums === 'covered'} at={[top ? 0 : w / 2 + 0.3, top ? 0.42 : 0.02, 0.06]} />
        ) : null}
      </group>
    </group>
  );
}

/** Words the rules never reached: they stay on the floor of the board, unconnected. */
function Loose({ tokens, from, failAt, box }: { tokens: readonly string[]; from: number; failAt: number | null; box: TreeBox }) {
  const n = tokens.length;
  const dx = n > 1 ? Math.min(1, box.width / (n - 1)) : 0;
  return (
    <group>
      {tokens.map((t, i) => (i < from ? null : (
        <group key={i} position={[box.x + (i - (n - 1) / 2) * dx, box.foot - 0.05, 0]} rotation={[0, 0, ((i * 5) % 3 - 1) * 0.12]}>
          <TypeBlock text={prettySymbol(t)} width={0.44} height={0.4} depth={0.26} size={0.36} face={faceOf(t)} rim={i === failAt ? WRONG : null} />
        </group>
      )))}
    </group>
  );
}

/** The sentence on the desk. A tap turns an operator or a variable to the next one. */
function Sentence({ outcome, live, onTurn }: { outcome: ParseOutcome; live: boolean; onTurn: (at: number) => void }) {
  const n = outcome.tokens.length;
  const dx = Math.min(0.6, 5.6 / Math.max(1, n));
  return (
    <group position={[0, 0, -1.12]}>
      <Block mat="blackSteel" tint="#343b3d" size={[8.2, 0.05, 0.86]} position={[0, 0, 0]} cast={false} />
      {[-0.44, 0.44].map((z) => (
        <Block key={z} mat="brass" size={[8.2, 0.08, 0.05]} position={[0, 0.05, z]} cast={false} />
      ))}
      <Tag text="句子" width={0.8} position={[-3.6, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      {outcome.tokens.map((t, i) => (
        <Turn key={i} word={t} x={(i - (n - 1) / 2) * dx + 0.2} width={dx - 0.06} live={live && t !== '='} bad={outcome.failAt === i} onTurn={() => onTurn(i)} />
      ))}
    </group>
  );
}
function Turn({ word, x, width, live, bad, onTurn }: { word: string; x: number; width: number; live: boolean; bad: boolean; onTurn: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[x, 0.13, 0]} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onTurn()) : undefined}>
      <TypeBlock up text={prettySymbol(word)} width={width} height={0.56} depth={0.24} size={0.46} face={faceOf(word)} rim={bad ? WRONG : hot ? AMBER : null} />
    </group>
  );
}

/** A rule as a mould: its own colour on top, below it one socket for every part. */
function Mold({ c, width, at, on, sockets, live, onHold, onOver, onDrop, onTap }: {
  c: Candidate;
  width: number;
  at: readonly [number, number, number];
  on: boolean;
  sockets: readonly Socket[];
  live: boolean;
  onHold: () => void;
  onOver: (s: string | null) => void;
  onDrop: (s: string | null) => void;
  onTap: () => void;
}) {
  const face = PHRASES[c.lhs].face;
  let x = 0.025 - c.rhs.reduce((w, s) => w + chipWidth(s) + 0.05, 0) / 2;
  const chips = c.rhs.map((s) => {
    const w = chipWidth(s);
    x += w + 0.05;
    return { s, w, x: x - 0.05 - w / 2 };
  });
  return (
    <group>
      {/* the bed it came from stays visible while it is away */}
      <Block mat="iron" tint="#171b1b" size={[width + 0.04, 0.02, 0.74]} position={[at[0], 0.04, at[2]]} cast={false} />
      <Grab at={[at[0], at[1] + (on ? 0.1 : 0), at[2]]} sockets={sockets} disabled={!live} onOver={onOver} onDrop={onDrop} onTap={onTap}>
        {({ hot, held }) => (
          <group onPointerDown={onHold}>
            <Rim on={hot || held} size={[width + 0.08, 0.1, 0.78]} position={[0, -0.02, 0]} />
            <Block mat="iron" tint={on ? '#4a5351' : '#262b2a'} size={[width, 0.16, 0.7]} bevel={0.04} />
            <Block mat={face.mat} tint={on ? face.tint : '#3a3f3d'} size={[width - 0.06, 0.05, 0.27]} position={[0, 0.075, -0.19]} bevel={0.02} cast={false} />
            <Printed text={PHRASES[c.lhs].name} height={0.26} weight={700} color={on ? face.ink : '#b3ab98'} position={[0, 0.105, -0.19]} rotation={[-Math.PI / 2, 0, 0]} />
            {chips.map((k, i) => {
              const f = faceOf(k.s);
              return (
                <group key={i} position={[k.x, 0.1, 0.14]}>
                  <Block mat={f.mat} tint={on ? f.tint : '#454b49'} size={[k.w, 0.09, 0.34]} bevel={0.03} cast={false} />
                  <Printed text={nameOf(k.s)} height={0.27} weight={700} color={on ? f.ink : '#d3cab6'} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} />
                </group>
              );
            })}
          </group>
        )}
      </Grab>
    </group>
  );
}

/** One key for every test sentence. Its lamp says whether the grammar treats it as it should. */
function Cases({ state, live, onPick }: { state: GrammarState; live: boolean; onPick: (i: number) => void }) {
  const ok = useMemo(() => PUBLIC_CASES.map((c) => casePasses(c, analyse(state.enabled, c.text))), [state.enabled]);
  return (
    <group position={[1.12, 0.08, 1.62]}>
      {PUBLIC_CASES.map((c, i) => (
        <group key={c.id} position={[-1.35 + i * 0.55, 0, 0]}>
          <Key text={String(i + 1)} mono width={0.48} height={0.44} size={0.36} position={[0, 0.02, 0.04]} rotation={[-Math.PI / 2, 0, 0]} on={state.caseIndex === i} lit="#c9a045" color={state.caseIndex === i ? INK : '#fbf0d8'} disabled={!live} onPress={() => onPick(i)} />
          <mesh position={[0, 0.03, -0.3]} rotation={[-Math.PI / 2, 0, 0]} material={ok[i] ? passLamp : failLamp}>
            <circleGeometry args={[0.065, 20]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
const passLamp = new THREE.MeshBasicMaterial({ color: '#7fe0a6', toneMapped: false });
const failLamp = new THREE.MeshBasicMaterial({ color: '#e0604c', toneMapped: false });

/** What became of the sentence on the two machines. */
function duelText({ verdict, mine, compiler }: Crosscheck): string {
  const [a, b] = [plainNumber(mine.value), plainNumber(compiler.value)];
  if (verdict === 'agree') return `两边都得 ${a}`;
  if (verdict === 'order') return `你的规则得 ${a}，编译器得 ${b}`;
  return verdict === 'whole' ? `编译器得 ${b}：它除完只留整数` : `编译器得 ${b}：16 位装不下 ${a}`;
}

/** What the parser found, on the plate between the board and the desk. Two trees ask a question first. */
function Verdict({ state, outcome, values, same, known, two, check, closing, refused, live, dispatch }: {
  state: GrammarState;
  outcome: ParseOutcome;
  values: readonly (number | null)[];
  same: boolean;
  known: boolean;
  two: boolean;
  /** The compiler's answer to the same sentence, when it was asked. */
  check: Crosscheck | null;
  closing: boolean;
  refused: string | null;
  live: boolean;
  dispatch: (a: GrammarAction) => void;
}) {
  const c = state.caseIndex >= 0 ? PUBLIC_CASES[state.caseIndex] : null;
  const verdict = verdictOf(outcome);
  const witness = useMemo(() => (two && same ? findWitness(state.enabled) : null), [two, same, state.enabled]);
  const duel = closing ? null : check;
  const apart = known && check?.verdict === 'order';
  const gap = useMemo(() => (duel && known && !apart ? findGap(state.enabled) : null), [duel, known, apart, state.enabled]);
  const good = c ? casePasses(c, outcome) : verdict === 'one-tree';
  const stuck = outcome.failAt !== null && outcome.failAt < outcome.tokens.length ? `第 ${outcome.failAt + 1} 个词「${prettySymbol(outcome.tokens[outcome.failAt])}」接不上` : '句子没说完';
  const text =
    refused ??
    (two
      ? known
        ? same
          ? `两棵树都得 ${plainNumber(values[0])}，这次碰巧一样`
          : `同一句话，一棵得 ${plainNumber(values[0])}，一棵得 ${plainNumber(values[1])}`
        : '长出两棵树，结果一样吗？'
      : verdict === 'rejected'
        ? c?.expect === 'reject' ? `该拒绝的句子：${stuck}，拒绝得对` : stuck
        : c?.expect === 'reject'
          ? '这句不该通过，却长成了树'
          : duel
            ? known ? duelText(duel) : `C01 的编译器也得 ${plainNumber(duel.mine.value)} 吗？`
            : apart ? `这句话你的规则得 ${plainNumber(check!.mine.value)}，C01 的编译器得 ${plainNumber(check!.compiler.value)}` : '恰好一棵树');
  const bets = [['一样', () => dispatch({ type: 'bet', on: 'same' })], ['不一样', () => dispatch({ type: 'bet', on: 'differ' })]] as const;
  const another = (sentence: string | null) => (sentence ? [['换一句试试', () => dispatch({ type: 'custom', text: sentence })] as const] : []);
  const keys: readonly (readonly [string, () => void])[] =
    !live || refused || closing
      ? []
      : two
        ? known ? another(witness) : bets
        : duel
          ? known ? (apart ? [['收起', () => dispatch({ type: 'tab', tab: 'diagram' })]] : another(gap)) : bets
          : verdict === 'one-tree' && good ? [['和 C01 的编译器对一对', () => dispatch({ type: 'tab', tab: 'machine' })]] : [];
  const plate = layPlate(text, keys.map(([t]) => t));
  return (
    <group position={[...PLATE_AT]}>
      <group position={[plate.x, 0, 0]}>
        <Block mat="enamel" tint={refused ? '#7d281d' : (two || duel) && !known ? '#3a3a2c' : (two && !same) || !good ? '#7d281d' : apart ? '#7a5212' : '#1f4a38'} size={[plate.w, 0.46, 0.07]} bevel={0.03} />
        <Printed text={text} height={0.32} color="#fdf2df" position={[0, 0, 0.04]} />
      </group>
      {keys.map(([t, go], i) => (
        <Key key={t} text={t} width={plate.keys[i].w} height={0.46} position={[plate.keys[i].x, 0, 0.03]} tint="#8a6a2c" onPress={go} />
      ))}
    </group>
  );
}
