import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Carry, type Dock } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { toI16 } from '../../../cpu/engine/isa.ts';
import type { TokenKind } from '../../engine/lexer.ts';
import type { AstNode } from '../../engine/parser.ts';
import { findDeepestAstNodeAtOffset } from '../../engine/pipeline.ts';
import { COMPILER_LEVEL_BY_ID } from '../../levels/compilerLevels.ts';
import { execAsmLine, execNodeId, inputsFor, linkedView, selectionForAsmLine, tokensOnLine, type CompilerAction, type CompilerState } from '../../levels/compilerRuntime.ts';
import { guessValues, nodeValues } from '../../levels/execution.ts';
import { insertWord, removeWord, resetLine } from '../../levels/galley.ts';
import { ASM_STEP, ASM_TOP, ASM_W, ASM_X, DESK, LETTER_ROW, MAX_ASM, SPARES, SPARE_CASE, TREE_BASE_Y, TREE_TOP_Y, TREE_X, WORD_ROW, buildPipelineLayout, focusRootFor, glyph, layLetters, layWords, nodeAppearAt, type AsmView, type PipelineLayout, type TokenView, type TreeNodeView } from '../pipelineLayout.ts';
import { ProofPress } from './ProofPress.tsx';
import { AMBER, CREAM, FACES, INK, Printed, RUNNING, Rim, Tag, TypeBlock, WRONG, rodGeometry, setRod, useSince } from './parts.tsx';

const kindOf = (w: string): TokenKind => (/^[a-z]/.test(w) ? 'ident' : /^\d/.test(w) ? 'number' : /^[()]/.test(w) ? 'punct' : 'operator');
const nodeFace = (n: AstNode) => FACES[n.kind === 'IntLiteral' ? 'number' : n.kind === 'IdentExpr' || n.kind === 'IndexExpr' ? 'ident' : n.kind === 'BinaryExpr' || n.kind === 'UnaryExpr' || n.kind === 'AssignExpr' ? 'operator' : n.kind === 'CallExpr' ? 'builtin' : 'keyword'];

/** The words on the desk and everything they turn into, taken from the statement in focus. */
function useLine(state: CompilerState, pattern: string) {
  const view = useMemo(() => linkedView(state), [state.compiled, state.selection, state.source, state.machine]);
  const last = useRef<number | null>(null);
  const home = useMemo(() => state.source.split('\n').findIndex((l) => l.trimStart().startsWith(pattern)) + 1, [state.source, pattern]);
  const { selection, compiled } = state;
  let line: number | null = selection?.kind === 'line' ? selection.line : view.sourceLines[0] ?? null;
  if (line !== null && !tokensOnLine(compiled.tokens, line).length) line = null;
  line ??= last.current && tokensOnLine(compiled.tokens, last.current).length ? last.current : home || compiled.tokens[0]?.span.line || 1;
  last.current = line;
  const root = useMemo(() => focusRootFor(compiled, state.source, view.primaryNodeId, line), [compiled, state.source, view.primaryNodeId, line]);
  const storeLine = view.asmLines.length === 1 ? view.asmLines[0] : execAsmLine(state) ?? view.asmLines[0];
  const layout = useMemo(() => buildPipelineLayout(compiled, root, { storeLine }), [compiled, root, storeLine]);
  const words = useMemo(() => (layout.tokens.length ? layout.tokens : layWords(tokensOnLine(compiled.tokens, line).slice(0, 18))), [layout, compiled, line]);
  return { view, layout, words, line, root };
}

/**
 * The composing line: letters are tied into words, the words are hung into a syntax tree, the tree
 * is worked off into strips of assembly, each strip is struck as a copper plate, and the press
 * prints what the finished program puts out. Take any part of a thing and all its other forms light up.
 */
export function LineMachine({ state, dispatch, live, pattern, spares = true }: {
  state: CompilerState;
  dispatch: (a: CompilerAction) => void;
  live: boolean;
  /** How the line that lies on the desk begins, until another one is chosen. */
  pattern: string;
  spares?: boolean;
}) {
  const { view, layout, words, root } = useLine(state, pattern);
  const { compiled, machine } = state;
  const spec = COMPILER_LEVEL_BY_ID[state.levelId];
  const inputs = inputsFor(spec, state.inputCase);
  const since = useSince(state.compileTick);
  const chosen = state.selection?.kind !== 'line' && view.primaryNodeId !== null;
  const bad = compiled.diagnostics[0]?.span ?? null;
  const runLine = machine && !machine.halted ? execAsmLine(state) : null;
  const runNode = machine && !machine.halted ? execNodeId(state) : null;
  const values = useMemo(() => nodeValues(compiled, inputs), [compiled, inputs]);
  const guess = useMemo(() => guessValues(state.source, compiled, inputs, root), [state.source, compiled, inputs, root]);
  const done = machine?.instructionCount ?? 0;

  const pick = (n: AstNode | null) => n && dispatch({ type: 'select', selection: { kind: 'node', nodeId: n.nodeId } });
  const pickAt = (offset: number) => pick(findDeepestAstNodeAtOffset(compiled.ast, offset));

  return (
    <group>
      <TreeStand layout={layout} chosen={chosen ? view.nodeIds : null} primary={view.primaryNodeId} runNode={runNode} since={since} values={values} done={done} words={words} pick={live ? pick : null} broken={!compiled.ok} tick={state.tick} />
      <StripRack rows={layout.asm} hidden={layout.asmHidden} hot={chosen ? view.asmLines : []} running={runLine} since={since} live={live} onPick={(l) => dispatch({ type: 'select', selection: selectionForAsmLine(compiled, l) })} onStrike={() => dispatch({ type: 'compile' })} />
      <group position={[0, DESK.y, DESK.z]} rotation={[DESK.tilt, 0, 0]}>
        <Desk />
        <Rows words={words} since={since} source={state.source} line={words.map((w) => w.token)} chosen={chosen ? view.tokenIds : null} bad={bad?.start ?? null} live={live} spares={spares} onEdit={(source) => dispatch({ type: 'edit', source })} onPick={pickAt} />
        <ProofPress
          x={-2.15}
          name={root?.kind === 'VarDeclStmt' ? root.name : null}
          out={machine ? machine.outNum.map(toI16) : []}
          ready={compiled.ok}
          done={Boolean(machine?.halted)}
          fault={machine?.fault?.message ?? null}
          guess={guess}
          picked={state.guess}
          live={live}
          onGuess={(value) => dispatch({ type: 'guess', value })}
          onRun={() => dispatch({ type: machine?.halted ? 'resetMachine' : 'run' })}
        />
      </group>
      {bad ? <Complaint text={compiled.diagnostics[0].message} x={words.find((w) => w.token.span.end > bad.start)?.x ?? 0} /> : null}
    </group>
  );
}

function Desk() {
  return (
    <group>
      <Block mat="iron" tint="#1d2322" size={[8.6, 0.3, 4.3]} position={[-0.2, -0.17, 0.3]} bevel={0.06} />
      <Block mat="blackSteel" tint="#343b3d" size={[8.2, 0.05, 1.28]} position={[-0.2, 0, -0.95]} cast={false} />
      {[-1.6, -0.94, -0.36].map((z) => (
        <Block key={z} mat="brass" size={[8.2, 0.07, 0.05]} position={[-0.2, 0.05, z]} cast={false} />
      ))}
      <Block mat="brass" tint="#a98650" size={[8.6, 0.08, 0.08]} position={[-0.2, 0.0, 2.42]} cast={false} />
      <Tag text="词" size={0.29} width={0.42} position={[-3.98, 0.06, WORD_ROW - 0.02]} rotation={[-Math.PI / 2, 0, 0]} />
      <Tag text="字" size={0.29} width={0.42} position={[-3.98, 0.06, LETTER_ROW]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

/** Letters, the words tied from them, and the case of spare type that can be set in between. */
function Rows({ words, since, source, line, chosen, bad, live, spares, onEdit, onPick }: {
  words: readonly TokenView[];
  since: React.RefObject<number>;
  source: string;
  line: readonly TokenView['token'][];
  chosen: ReadonlySet<string> | null;
  bad: number | null;
  live: boolean;
  spares: boolean;
  onEdit: (source: string) => void;
  onPick: (offset: number) => void;
}) {
  const letters = useMemo(() => layLetters(words), [words]);
  // where the next piece goes: before word `caret`; it starts right behind the equals sign
  const [caret, setCaret] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const equals = words.findIndex((w) => w.token.value === '=');
  const at = Math.min(caret ?? equals + 1, words.length);
  const gapX = (i: number) => (i < words.length ? words[i].x - words[i].width / 2 - 0.022 : words.length ? words[i - 1].x + words[i - 1].width / 2 + 0.022 : 0);
  const gaps: Dock[] = Array.from({ length: words.length + 1 }, (_, i) => ({ id: `gap${i}`, at: [gapX(i), 0, WORD_ROW + 0.25], radius: 0.75 }));
  const set = (word: string, i: number) => {
    onEdit(insertWord(source, line, i, word));
    setCaret(i + 1);
  };
  const mark = over?.startsWith('gap') ? Number(over.slice(3)) : at;
  return (
    <group>
      {letters.map((l) => (
        <group key={l.offset} position={[l.x, 0.1, LETTER_ROW]} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onPick(l.offset)) : undefined}>
          <TypeBlock up text={glyph(l.char)} width={l.width - 0.02} height={0.36} depth={0.16} size={0.3} face={LEAD} rim={chosen && words.some((w) => chosen.has(w.token.id) && l.offset >= w.token.span.start && l.offset < w.token.span.end) ? AMBER : null} />
        </group>
      ))}
      {words.map((w, i) => (
        <Carry
          key={w.token.id}
          at={[w.x, 0.12, WORD_ROW]}
          docks={[...gaps, CASE_DOCK]}
          lift={0.35}
          disabled={!live}
          onOver={setOver}
          onDrop={(dock) => {
            if (dock === 'case') onEdit(removeWord(source, line, i));
            else if (dock) {
              const to = Number(dock.slice(3));
              if (to === i || to === i + 1) return;
              const without = line.filter((_, k) => k !== i).map((t) => t.value);
              without.splice(to > i ? to - 1 : to, 0, w.token.value);
              onEdit(resetLine(source, line, without));
            }
          }}
        >
          <Hop since={since} index={i}
            onClick={live ? (e: ThreeEvent<MouseEvent>) => {
              if (e.delta > 6) return;
              onPick(w.token.span.start);
              setCaret(e.eventObject.worldToLocal(e.point.clone()).x < 0 ? i : i + 1);
              sfx('press', { gain: 0.5 });
            } : undefined}
          >
            <TypeBlock up text={glyph(w.token.value)} width={w.width} height={0.46} depth={0.2} size={0.4} face={FACES[w.token.kind]} rim={bad !== null && bad >= w.token.span.start && bad < w.token.span.end ? WRONG : chosen?.has(w.token.id) ? AMBER : null} />
          </Hop>
        </Carry>
      ))}
      {spares && live ? <Caret x={gapX(mark)} /> : null}
      {spares ? (
        <group position={[SPARE_CASE.x, 0, SPARE_CASE.z]}>
          <Block mat="walnut" tint="#6b4e38" size={[3.5, 0.12, 1.56]} position={[0, 0.03, 0]} bevel={0.03} />
          <Block mat="iron" tint="#14181a" size={[3.36, 0.04, 1.42]} position={[0, 0.085, 0]} cast={false} />
          {SPARES.map((w, i) => {
            const home = [((i % 6) - 2.5) * 0.55, 0.2, i < 6 ? -0.34 : 0.34] as const;
            return (
              <Carry key={w} at={home} docks={gaps.map((g) => ({ ...g, at: [g.at[0] - SPARE_CASE.x, 0, g.at[2] - SPARE_CASE.z] as const }))} lift={0.35} disabled={!live} onOver={setOver} onDrop={(dock) => dock && set(w, Number(dock.slice(3)))} onTap={() => (sfx('relay', { gain: 0.7 }), set(w, at))}>
                {({ hot }) => <TypeBlock up text={glyph(w)} width={0.44} height={0.5} depth={0.26} size={0.42} face={FACES[kindOf(w)]} rim={hot ? AMBER : null} />}
              </Carry>
            );
          })}
        </group>
      ) : null}
    </group>
  );
}
/** While a translation replays, each word is tied from the letters below it and lifted into its row. */
function Hop({ since, index, onClick, children }: { since: React.RefObject<number>; index: number; onClick?: (e: ThreeEvent<MouseEvent>) => void; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const k = THREE.MathUtils.smoothstep(since.current, index * 0.05, index * 0.05 + 0.32);
    ref.current!.position.set(0, 0.5 * Math.sin(k * Math.PI), (1 - k) * (LETTER_ROW - WORD_ROW));
    ref.current!.scale.setScalar(k > 0 ? 1 : 0.001);
  });
  return <group ref={ref} onClick={onClick}>{children}</group>;
}
const LEAD = { mat: 'ceramic', tint: '#8c9298', ink: '#0b0d0f' } as const;
const CASE_DOCK: Dock = { id: 'case', at: [SPARE_CASE.x, 0, SPARE_CASE.z], radius: 1.5 };

function Caret({ x }: { x: number }) {
  const ref = useRef<THREE.Group>(null);
  const at = useSpring(x, 420, 34);
  useFrame(({ clock }) => {
    ref.current!.position.x = at.current;
    ref.current!.scale.y = stageBridge.motionReduced() ? 1 : 0.85 + 0.15 * Math.sin(clock.elapsedTime * 5);
  });
  return (
    <group ref={ref}>
      <mesh position={[0, 0.16, (WORD_ROW + LETTER_ROW) / 2]} material={caretMaterial}>
        <boxGeometry args={[0.035, 0.3, 1.06]} />
      </mesh>
      <mesh position={[0, 0.16, LETTER_ROW + 0.36]} rotation={[-Math.PI / 2, 0, Math.PI / 4]} material={caretMaterial}>
        <boxGeometry args={[0.14, 0.14, 0.05]} />
      </mesh>
    </group>
  );
}
const caretMaterial = new THREE.MeshBasicMaterial({ color: AMBER, toneMapped: false });

/** What the parser stumbled over, on a red flag above the word. */
function Complaint({ text, x }: { text: string; x: number }) {
  const plain = text.replace(/^第 \d+ 行第 \d+ 列：/, '');
  const said = plain.length > 26 ? `${plain.slice(0, 25)}…` : plain;
  const w = Math.min(6.4, said.length * 0.25 + 0.4);
  const at = THREE.MathUtils.clamp(x, -3.9 + w / 2, 3.2 - w / 2);
  return (
    <group position={[at, 2.72, 1.75]}>
      <Block mat="enamel" tint="#8c2a20" size={[w, 0.46, 0.06]} bevel={0.03} />
      <Engraving text={said} height={0.3} color="#fff1e4" position={[0, 0, 0.04]} />
      <Block mat="steel" size={[0.05, 0.6, 0.05]} position={[x - at, -0.45, 0]} />
    </group>
  );
}

const heapSpot = (i: number, n: number) => new THREE.Vector3((TREE_X[0] + TREE_X[1]) / 2 + (i - (n - 1) / 2) * Math.min(0.66, 4.2 / n), TREE_BASE_Y - 0.1 + ((i * 7) % 3) * 0.12, 0.05 + (i % 2) * 0.2);

/** The syntax tree: blocks on an iron stand that slide to their new places when the words change. */
function TreeStand({ layout: built, chosen, primary, runNode, since, values, done, words, pick, broken, tick }: {
  layout: PipelineLayout;
  chosen: ReadonlySet<string> | null;
  primary: string | null;
  runNode: string | null;
  since: React.RefObject<number>;
  values: ReadonlyMap<string, { readonly value: number; readonly at: number }>;
  done: number;
  words: readonly TokenView[];
  pick: ((n: AstNode) => void) | null;
  broken: boolean;
  tick: number;
}) {
  // a sentence that cannot be parsed has no tree: the last one falls apart and lies at the foot of the stand
  const stood = useRef(built);
  if (built.nodes.length) stood.current = built;
  const fallen = !built.nodes.length;
  const layout = fallen ? stood.current : built;
  // blocks keep their places between edits, so a new shape is reached by moving, not by replacing
  const spots = useRef(new Map<string, THREE.Vector3>());
  const goals = useMemo(() => new Map(layout.nodes.map((n, i) => [n.key, fallen ? heapSpot(i, layout.nodes.length) : new THREE.Vector3(...n.position)])), [layout, fallen]);
  const keyOf = useMemo(() => new Map(layout.nodes.map((n) => [n.node.nodeId, n.key])), [layout]);
  const moving = useRef(true);
  useMemo(() => {
    moving.current = true;
    for (const k of [...spots.current.keys()]) if (!goals.has(k)) spots.current.delete(k);
    for (const n of layout.nodes) {
      if (spots.current.has(n.key)) continue;
      const parent = n.parentId ? spots.current.get(keyOf.get(n.parentId)!) : undefined;
      spots.current.set(n.key, parent?.clone() ?? new THREE.Vector3(...n.position));
    }
  }, [layout, goals, keyOf]);
  useFrame((_, dt) => {
    if (!moving.current) return;
    let far = 0;
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-7 * Math.min(dt, 0.05));
    for (const [key, goal] of goals) {
      const p = spots.current.get(key)!;
      p.lerp(goal, k);
      far = Math.max(far, p.distanceToSquared(goal));
    }
    if (far < 1e-7) moving.current = false;
  });
  const ranks = useMemo(() => {
    const ready = layout.nodes.map((n) => ({ id: n.node.nodeId, at: values.get(n.node.nodeId)?.at ?? Infinity })).filter((x) => x.at <= done).sort((a, b) => a.at - b.at);
    return new Map(ready.map((r, i) => [r.id, i]));
  }, [layout, values, done]);
  const ran = useSince(tick);
  const y0 = TREE_BASE_Y - 0.62;
  const y1 = TREE_TOP_Y + 0.55;
  const mid = (TREE_X[0] + TREE_X[1]) / 2;
  const w = TREE_X[1] - TREE_X[0] + 0.72;
  const depth = layout.maxDepth;
  const rung = depth ? layout.nodes[0].position[1] - layout.nodes.find((n) => n.depth === 1)!.position[1] : 1;
  return (
    <group>
      <Block mat="blackSteel" tint="#20282a" size={[w, y1 - y0, 0.08]} position={[mid, (y0 + y1) / 2, -0.42]} bevel={0.03} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="iron" tint="#39413f" size={[0.16, y1 - y0 + 1.6, 0.2]} position={[mid + (s * w) / 2, (y0 + y1) / 2 - 0.7, -0.34]} />
      ))}
      <Block mat="iron" tint="#39413f" size={[w + 0.3, 0.16, 0.22]} position={[mid, y1, -0.34]} />
      {Array.from({ length: depth + 1 }, (_, i) => (
        <Block key={i} mat="steel" tint="#5c666b" size={[w - 0.1, 0.035, 0.05]} position={[mid, TREE_BASE_Y + i * rung - 0.02, -0.34]} cast={false} />
      ))}
      {broken ? (
        <Tag text="这句话还长不成树" width={3.4} height={0.62} size={0.42} position={[mid, (y0 + y1) / 2 + 0.5, -0.3]} tint="#7a251c" />
      ) : (
        <Tag text="语法树" width={1.0} size={0.29} position={[TREE_X[1] - 0.22, y0 + 0.24, -0.34]} />
      )}
      {layout.nodes.map((n, i) => {
        const parent = n.parentId ? keyOf.get(n.parentId)! : null;
        const word = words.find((t) => t.token.span.start === n.node.span.start);
        const leaf = n.node.kind === 'IdentExpr' || n.node.kind === 'IntLiteral';
        return (
          <TreeBlock
            key={n.key}
            n={n}
            spot={spots.current.get(n.key)!}
            parent={parent ? spots.current.get(parent)! : null}
            fallen={fallen ? i : null}
            foot={leaf && word ? word.position : null}
            rim={runNode === n.node.nodeId ? RUNNING : chosen?.has(n.node.nodeId) ? (n.node.nodeId === primary ? AMBER : '#c08a3c') : null}
            appear={nodeAppearAt(depth, n.depth)}
            since={since}
            value={ranks.has(n.node.nodeId) ? values.get(n.node.nodeId)!.value : null}
            rank={ranks.get(n.node.nodeId) ?? 0}
            ran={ran}
            onPick={pick ? () => pick(n.node) : null}
          />
        );
      })}
    </group>
  );
}

function TreeBlock({ n, spot, parent, fallen, foot, rim, appear, since, value, rank, ran, onPick }: {
  n: TreeNodeView;
  spot: THREE.Vector3;
  parent: THREE.Vector3 | null;
  /** Its place in the heap when the tree has come down. */
  fallen: number | null;
  foot: readonly [number, number, number] | null;
  rim: string | null;
  appear: number;
  since: React.RefObject<number>;
  value: number | null;
  rank: number;
  ran: React.RefObject<number>;
  onPick: (() => void) | null;
}) {
  const body = useRef<THREE.Group>(null);
  const up = useRef<THREE.Mesh>(null);
  const down = useRef<THREE.Mesh>(null);
  const tag = useRef<THREE.Group>(null);
  const born = useRef(0);
  const { hot, handlers } = useHot(Boolean(onPick));
  // the rod ends behind the desk, where it lines up with the word seen from the visitor's place
  const end = useMemo(() => (foot ? new THREE.Vector3(foot[0] + (foot[0] + 0.35) * 0.1, 1.7, 0.1) : null), [foot]);
  const from = useMemo(() => new THREE.Vector3(), []);
  const lean = useSpring(fallen === null ? 0 : ((fallen * 37) % 11) / 11 - 0.45, 90, 12);
  useFrame((_, dt) => {
    born.current = stageBridge.motionReduced() ? 1 : Math.min(1, born.current + dt * 3.5);
    const t = since.current;
    const k = born.current * THREE.MathUtils.smoothstep(t, appear, appear + 0.28);
    const g = body.current!;
    g.position.copy(spot);
    g.scale.setScalar(Math.max(0.001, k));
    g.rotation.z = lean.current;
    if (up.current && parent) {
      up.current.visible = k > 0.5 && fallen === null;
      setRod(up.current, from.copy(spot).setZ(spot.z - 0.1), parent);
    }
    if (down.current && end) {
      down.current.visible = k > 0.5 && fallen === null;
      setRod(down.current, from.copy(spot).setY(spot.y - 0.2), end);
    }
    if (tag.current) {
      const shown = THREE.MathUtils.smoothstep(ran.current, rank * 0.16, rank * 0.16 + 0.22);
      tag.current.scale.set(1, Math.max(0.001, shown), 1);
    }
  });
  const width = Math.max(0.62, n.text.length * 0.23 + 0.22);
  return (
    <group>
      {parent ? <mesh ref={up} geometry={rodGeometry} material={material('brass')} castShadow /> : null}
      {end ? <mesh ref={down} geometry={rodGeometry} material={material('steel', '#6c757c')} scale={0.5} /> : null}
      <group ref={body} {...handlers} onClick={onPick ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press', { gain: 0.5 }), onPick())) : undefined}>
        <TypeBlock text={n.text} width={width} height={0.56} depth={0.3} size={n.text.length > 2 ? 0.36 : 0.48} face={nodeFace(n.node)} rim={rim ?? (hot ? CREAM : null)} />
        {n.hidden > 0 ? <Engraving text={`还有 ${n.hidden} 项`} height={0.24} color="#cfc6b4" position={[0, -0.42, 0.1]} /> : null}
        {value !== null ? (
          <group ref={tag} position={[0, -0.42, 0.16]}>
            <Block mat="plastic" tint="#0f1413" size={[Math.max(0.5, String(value).length * 0.17 + 0.2), 0.27, 0.05]} bevel={0.02} cast={false} />
            <Engraving glow mono text={String(value).replace('-', '−')} height={0.29} weight={700} color="#8fe9cf" position={[0, 0, 0.03]} />
          </group>
        ) : null}
      </group>
    </group>
  );
}

/** Paper strips with the assembly, and beside each the copper plate the assembler struck from it. */
function StripRack({ rows, hidden, hot, running, since, live, onPick, onStrike }: {
  rows: readonly AsmView[];
  hidden: number;
  hot: readonly number[];
  running: number | null;
  since: React.RefObject<number>;
  live: boolean;
  onPick: (line: number) => void;
  onStrike: () => void;
}) {
  const head = useRef<THREE.Group>(null);
  const h = MAX_ASM * ASM_STEP + 0.3;
  const mid = ASM_TOP - ((MAX_ASM - 1) * ASM_STEP) / 2;
  const set = new Set(hot);
  const { hot: over, handlers } = useHot(live);
  useFrame(() => {
    // the striking head runs down the copper column once per translation
    const t = since.current - STRIKE_AT;
    const row = THREE.MathUtils.clamp(t / ROW_TIME, 0, rows.length);
    const g = head.current!;
    const busy = t > 0 && row < rows.length;
    g.position.y = busy ? ASM_TOP - row * ASM_STEP : ASM_TOP + 0.36;
    g.position.z = busy ? 0.24 + 0.09 * Math.abs(Math.sin(row * Math.PI)) : -0.2;
  });
  return (
    <group position={[ASM_X, 0, 0]}>
      <Block mat="blackSteel" tint="#20282a" size={[ASM_W + 0.14, h, 0.08]} position={[0, mid, -0.32]} bevel={0.03} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="iron" tint="#39413f" size={[0.12, h + 1.4, 0.24]} position={[(s * (ASM_W + 0.2)) / 2, mid - 0.6, -0.24]} />
      ))}
      {rows.map((r, i) => (
        <StripRow key={`${i}:${r.text}`} row={r} index={i} rim={r.line === running ? RUNNING : set.has(r.line) ? AMBER : null} since={since} onPick={live ? () => onPick(r.line) : null} />
      ))}
      {!rows.length ? <Engraving text="没有树，就没有指令" height={0.3} color="#b9b1a0" position={[0, mid, -0.26]} /> : null}
      {hidden > 0 ? <Tag text={`另有 ${hidden} 条`} width={1.5} size={0.29} position={[-0.6, ASM_TOP + 0.84, -0.1]} /> : null}
      <group {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('compile'), onStrike())) : undefined}>
        <Block mat="iron" tint={over ? '#56615d' : '#39413f'} size={[ASM_W + 0.34, 0.42, 0.5]} position={[0, ASM_TOP + 0.4, -0.1]} bevel={0.06} />
        <Tag text="汇编" width={0.8} position={[-0.75, ASM_TOP + 0.4, 0.17]} tint="#efe3c6" color={INK} />
        <Tag text="机器码" width={1.0} position={[0.8, ASM_TOP + 0.4, 0.17]} tint="#b8764c" color="#1d0f06" />
      </group>
      <group ref={head} position={[0.83, ASM_TOP, 0.2]}>
        <Block mat="steel" size={[1.14, 0.12, 0.16]} bevel={0.03} />
      </group>
    </group>
  );
}
const STRIKE_AT = 2.2;
const ROW_TIME = 0.075;
const PAPER_W = 1.68;
const COPPER_W = 1.06;

function StripRow({ row, index, rim, since, onPick }: { row: AsmView; index: number; rim: string | null; since: React.RefObject<number>; onPick: (() => void) | null }) {
  const ref = useRef<THREE.Group>(null);
  const plate = useRef<THREE.Group>(null);
  const born = useRef(0);
  const { hot, handlers } = useHot(Boolean(onPick));
  useEffect(() => {
    born.current = stageBridge.motionReduced() ? 1 : 0;
  }, []);
  useFrame((_, dt) => {
    born.current = Math.min(1, born.current + dt * 4);
    const t = since.current - STRIKE_AT + 0.3 - index * ROW_TIME;
    const k = Math.min(born.current, THREE.MathUtils.clamp(t * 4, 0, 1));
    ref.current!.position.x = (1 - k) * 0.7;
    ref.current!.visible = k > 0.01;
    plate.current!.visible = since.current > STRIKE_AT + index * ROW_TIME;
  });
  return (
    <group position={[0, row.position[1], 0]}>
      <group ref={ref} {...handlers} onClick={onPick ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press', { gain: 0.4 }), onPick())) : undefined}>
        <Rim on={Boolean(rim) || hot} size={[ASM_W, ASM_STEP + 0.03, 0.05]} position={[0, 0, -0.02]} color={rim ?? '#8d8064'} />
        <Block mat="paper" tint="#d2c6aa" size={[PAPER_W, ASM_STEP - 0.03, 0.05]} position={[-0.54, 0, 0]} bevel={0.01} cast={false} />
        <Printed mono text={row.text} height={0.285} weight={600} color={INK} align="left" position={[-1.37, 0, 0.03]} />
        <group ref={plate} position={[0.84, 0, 0]}>
          <Block mat="copper" tint="#a8623c" size={[COPPER_W, ASM_STEP - 0.03, 0.06]} bevel={0.015} cast={false} />
          <Engraving mono glow text={row.hex} height={0.285} weight={600} color="#ffd9b0" position={[0, 0, 0.036]} />
        </group>
      </group>
    </group>
  );
}
