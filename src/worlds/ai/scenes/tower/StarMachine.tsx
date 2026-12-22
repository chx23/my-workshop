import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { MINI_GPT_VOCAB, findNearestTokenNeighbors, type TokenCategory } from '../../engine/miniTransformer.ts';
import { focusRound } from '../../levels/common.ts';
import { N05_QUESTIONS, N05_ROUNDS, PE_TOKEN, cosToken, type N05Action, type N05LevelState, type N05Question } from '../../levels/N05.runtime.ts';
import { evaluatePeDifferentiation } from '../../levels/neuralLevels.ts';
import { MINI_GPT_WEIGHTS } from '../../engine/miniTransformer.ts';
import { Console, KeyRow, Lever, Tag, textWidth } from '../observatory/parts.tsx';
import { Pins } from './Pins.tsx';
import { facing, idOf, stack, starAt, words } from './stars.ts';

const HUE: Record<TokenCategory, string> = { hardware: '#d98c55', software: '#5fb3a4', neural: '#f0bd4e', connector: '#aab2bd', special: '#aab2bd' };
const RADIUS = 2.95;
const SCREEN = 3.6;
const star = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.8 });
const thread = new THREE.MeshPhysicalMaterial({ color: '#ffd486', emissive: '#6b4310', roughness: 0.4 });
const UP = new THREE.Vector3(0, 1, 0);

function answerOf(s: N05LevelState, q: N05Question): string {
  return q === 'cpu' ? s.matchCpu : s.matchAttn;
}

/** First station: every word the small model knows, as a bead on a pin, and two rows of sixteen numbers. */
export function StarMachine({ state, live, grade, dispatch }: { state: N05LevelState; live: boolean; grade: GradeResult | null; dispatch: (a: N05Action) => void }) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const chosen = state.selected ?? idOf('CPU');
  const word = MINI_GPT_VOCAB[chosen];
  const open = N05_QUESTIONS.find((q) => q.query === word && !answerOf(state, q.key));
  const near = useMemo(() => findNearestTokenNeighbors(chosen, 3), [chosen]);
  const pe = useMemo(() => evaluatePeDifferentiation(PE_TOKEN), []);
  const full = `${words().length} 个词里离「${word}」最近的`;
  const plain = MINI_GPT_WEIGHTS.tokenEmbedding[idOf(PE_TOKEN)];
  return (
    <group>
      <Globe state={state} chosen={chosen} secret={open !== undefined} live={live} onPick={(id) => dispatch({ type: 'selectToken', id })} />
      <GlassDisplay
        position={[2.1, 1.0, 1.9]}
        rotation={[-0.4, -0.1, 0]}
        width={SCREEN}
        height={1.4}
        lines={
          open
            ? [
                { text: `谁离「${word}」最近`, size: 0.33, color: '#cdb98c' },
                { text: '先猜', size: 0.5, color: '#ffc766' },
                { text: '答了再量', size: 0.33, color: '#cdb98c' },
              ]
            : [
                { text: textWidth(full, 0.31) < SCREEN - 0.1 ? full : `${words().length} 个词里离它最近的`, size: 0.31, color: '#cdb98c' },
                { text: `${near[0].token} ${near[0].similarity.toFixed(2)}`, size: 0.42, color: '#ffc766' },
                { text: `${near[1].token} ${near[1].similarity.toFixed(2)}`, size: 0.33, color: '#cdb98c' },
              ]
        }
      />
      <Pins
        rows={[
          { at: [5.6, 0, -1.4], values: state.pe ? pe.vectorPos0 : plain },
          { at: [5.6, 0, 2.2], values: state.pe ? pe.vectorPos4 : plain },
        ]}
      />
      <Tag position={[5.6, 0.18, -0.88]} text={`${PE_TOKEN}，坐第 1 个`} height={0.33} />
      <Tag position={[5.6, 0.18, 2.72]} text={`${PE_TOKEN}，坐第 5 个`} height={0.33} />
      <GlassDisplay
        position={[6.0, 1.5, -3.7]}
        rotation={[-0.2, -0.12, 0]}
        width={2.9}
        height={1.4}
        lines={[
          { text: '一个词，两个座位', size: 0.36, color: '#cdb98c' },
          { text: state.pe ? (state.peVerified ? `像 ${pe.cosWithPe.toFixed(2)}` : '不一样了') : '一模一样', size: 0.46, color: state.pe ? '#a9e08a' : '#ff8f77' },
          { text: state.pe ? '分得出先后' : '分不出先后', size: 0.36, color: '#cdb98c' },
        ]}
      />
      <CardBoard
        position={[9.2, 0.05, 3.7]}
        rotation={[-0.5, -0.24, 0]}
        live={live}
        value={state.round}
        onPick={(index) => dispatch({ type: 'selectRound', index })}
        cards={N05_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : (i === 0 ? state.matchCpu && state.matchAttn : state.peVerified) ? 'done' : 'todo' }))}
      />
      <Console position={[-2.7, 0, 5.9]} width={7.8} depth={2.0} lean={0.5}>
        {state.round === 1 ? (
          <Seats state={state} live={live} dispatch={dispatch} />
        ) : N05_QUESTIONS.map((q, i) => {
          const said = answerOf(state, q.key);
          const best = [...q.candidates].sort((a, b) => cosToken(q.query, b) - cosToken(q.query, a))[0];
          return (
            <group key={q.key} position={[-3.6, 0.02, -0.42 + i * 0.9]}>
              <Engraving text={said ? `和「${q.query}」像 ${cosToken(q.query, said).toFixed(2)}` : `离「${q.query}」最近`} height={0.3} color={said ? (said === best ? '#b9e39a' : '#ffab90') : '#f2dcaa'} align="left" position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} />
              <KeyRow position={[2.75, 0, 0]} height={0.29} gap={0.06} options={q.candidates.map((c) => ({ value: c, label: c, tone: said === c ? (c === best ? 'good' : 'bad') : undefined }))} value={said || null} disabled={!live} onPick={(token) => (dispatch({ type: 'answer', question: q.key, token }), dispatch({ type: 'selectToken', id: idOf(q.query) }))} />
            </group>
          );
        })}
      </Console>
    </group>
  );
}

/** Second question: the lever that adds a seat number to a word, and the button that compares two seats. */
function Seats({ state, live, dispatch }: { state: N05LevelState; live: boolean; dispatch: (a: N05Action) => void }) {
  return (
    <group>
      <Lever position={[-2.7, 0.02, 0.25]} on={state.pe} length={1.0} disabled={!live} onThrow={() => dispatch({ type: 'togglePe' })} />
      <Engraving text={state.pe ? '位置加上了' : '给每个座位加一组数'} height={0.32} color="#f2dcaa" align="left" position={[-3.5, 0.02, -0.62]} rotation={[-Math.PI / 2, 0, 0]} />
      <PushButton position={[0.6, 0.02, 0.2]} radius={0.32} color="#5fae5a" disabled={!live || !state.pe} onPress={() => dispatch({ type: 'comparePositions' })} />
      <Engraving text="比一比两个座位" height={0.32} color={state.pe ? '#f2dcaa' : '#8d8268'} align="left" position={[1.1, 0.02, 0.2]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

function Globe({ state, chosen, secret, live, onPick }: { state: N05LevelState; chosen: number; secret: boolean; live: boolean; onPick: (id: number) => void }) {
  const all = words();
  const table = useRef<THREE.Group>(null);
  const beads = useRef<THREE.InstancedMesh>(null);
  const pins = useRef<THREE.InstancedMesh>(null);
  const wires = useRef<THREE.InstancedMesh>(null);
  const tags = useRef<(THREE.Group | null)[]>([]);
  const [over, setOver] = useState<number | null>(null);
  // a hand on the table keeps its own angle; picking a word turns that word to the front
  const [hand, setHand] = useState<{ word: number; angle: number } | null>(null);
  const here = all.find((p) => p.tokenId === chosen)!;
  const goal = hand && hand.word === chosen ? hand.angle : facing(here);
  const last = useRef(goal);
  last.current += Math.atan2(Math.sin(goal - last.current), Math.cos(goal - last.current));
  const angle = useSpring(last.current, 60, 15);
  const start = useBenchDrag(live);
  const { hot, handlers } = useHot(live, 'grab');

  const linked = useMemo(() => {
    const answered = N05_QUESTIONS.filter((q) => answerOf(state, q.key)).map((q) => [idOf(q.query), idOf(answerOf(state, q.key))] as const);
    const near = secret ? [] : findNearestTokenNeighbors(chosen, 4).map((n) => [chosen, n.tokenId] as const);
    return [...near, ...answered.filter(([a, b]) => !near.some(([x, y]) => x === a && y === b))];
  }, [state, chosen, secret]);
  const named = useMemo(() => {
    const ids = [chosen, ...linked.slice(0, secret ? 0 : 3).map(([, b]) => b)];
    const asked = N05_QUESTIONS.find((q) => idOf(q.query) === chosen);
    if (asked) ids.push(...asked.candidates.map(idOf));
    if (over !== null) ids.push(over);
    return [...new Set(ids)].slice(0, 9).map((id) => all.find((p) => p.tokenId === id)!).filter(Boolean);
  }, [all, chosen, linked, over, secret]);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    all.forEach((p, i) => {
      const [x, y, z] = starAt(p);
      const r = p.tokenId === chosen ? 0.19 : p.tokenId === over ? 0.16 : 0.115;
      beads.current!.setMatrixAt(i, m.makeScale(r, r, r).setPosition(x, y, z));
      beads.current!.setColorAt(i, c.set(HUE[p.category]));
      pins.current!.setMatrixAt(i, m.makeScale(1, y - 0.3, 1).setPosition(x, 0.3 + (y - 0.3) / 2, z));
    });
    for (const mesh of [beads.current!, pins.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    beads.current!.instanceColor!.needsUpdate = true;
  }, [all, chosen, over]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const [a, b, q, s] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    linked.forEach(([from, to], i) => {
      a.set(...starAt(all.find((p) => p.tokenId === from)!));
      b.set(...starAt(all.find((p) => p.tokenId === to)!));
      const len = a.distanceTo(b);
      const thick = 0.012 + 0.045 * Math.max(0, cosToken(MINI_GPT_VOCAB[from], MINI_GPT_VOCAB[to])) ** 2;
      q.setFromUnitVectors(UP, s.copy(b).sub(a).normalize());
      wires.current!.setMatrixAt(i, m.compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(thick, len, thick)));
    });
    wires.current!.count = linked.length;
    wires.current!.instanceMatrix.needsUpdate = true;
  }, [all, linked]);
  useFrame(() => {
    table.current!.rotation.y = angle.current;
    for (const t of tags.current) if (t) t.rotation.y = -angle.current;
  });
  // tags that would cover each other are raised, as seen with the picked word in front
  const lifts = useMemo(() => stack(named, last.current, all), [named, all]);
  const turn = (e: ThreeEvent<PointerEvent>) => {
    const centre = table.current!.getWorldPosition(new THREE.Vector3());
    const a0 = Math.atan2(e.point.x - centre.x, e.point.z - centre.z);
    const from = angle.current;
    start(e, {
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(UP, e.point),
      move: (p) => setHand({ word: chosen, angle: from + Math.atan2(p.x - centre.x, p.z - centre.z) - a0 }),
      finish: () => sfx('tick', { gain: 0.5 }),
    });
  };
  const pickable = (i: number | undefined) => (i === undefined ? null : all[i].tokenId);
  return (
    <group position={[-3.2, 0, 0.2]}>
      <mesh material={material('walnut', '#7d5f46')} position={[0, 0.1, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[RADIUS + 0.3, RADIUS + 0.42, 0.2, 72]} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.2, 0]} material={material('brass')}>
        <torusGeometry args={[RADIUS + 0.24, 0.05, 10, 96]} />
      </mesh>
      {/* the frame the globe turns in */}
      <mesh position={[0, MIDDLE_Y, 0]} material={material('brass')} castShadow>
        <torusGeometry args={[RADIUS + 0.22, 0.055, 12, 120]} />
      </mesh>
      <mesh position={[0, MIDDLE_Y, 0]} rotation={[Math.PI / 2 - 0.41, 0, 0]} material={material('brass', '#e6c37d')} castShadow>
        <torusGeometry args={[RADIUS + 0.12, 0.05, 12, 120]} />
      </mesh>
      <group ref={table}>
        <mesh material={material('beech', hot ? '#ffe9c4' : '#d9b98a')} position={[0, 0.24, 0]} receiveShadow {...handlers} onPointerDown={live ? turn : undefined}>
          <cylinderGeometry args={[RADIUS, RADIUS, 0.12, 72]} />
        </mesh>
        {Array.from({ length: 24 }, (_, i) => (
          <Block key={i} mat="brass" size={[0.035, 0.02, i % 6 ? 0.18 : 0.36]} position={[Math.sin((i * Math.PI) / 12) * (RADIUS - 0.24), 0.305, Math.cos((i * Math.PI) / 12) * (RADIUS - 0.24)]} rotation={[0, (i * Math.PI) / 12, 0]} bevel={0.005} cast={false} />
        ))}
        <instancedMesh ref={pins} args={[undefined, undefined, all.length]} material={material('steel')} raycast={() => null}>
          <cylinderGeometry args={[0.012, 0.012, 1, 6]} />
        </instancedMesh>
        <instancedMesh ref={wires} args={[undefined, undefined, 12]} material={thread} frustumCulled={false} raycast={() => null}>
          <cylinderGeometry args={[1, 1, 1, 8]} />
        </instancedMesh>
        <instancedMesh
          ref={beads}
          args={[undefined, undefined, all.length]}
          material={star}
          castShadow
          onPointerMove={live ? (e) => (e.stopPropagation(), setOver(pickable(e.instanceId))) : undefined}
          onPointerOut={() => setOver(null)}
          onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && e.instanceId !== undefined && (sfx('pluck', { gain: 0.6 }), onPick(all[e.instanceId].tokenId))) : undefined}
        >
          <sphereGeometry args={[1, 22, 16]} />
        </instancedMesh>
        {named.map((p, i) => {
          const [x, y, z] = starAt(p);
          const lift = lifts[i];
          return (
            <group key={p.tokenId} ref={(g) => void (tags.current[i] = g)} position={[x, y, z]} rotation={[0, -last.current, 0]}>
              <Tag position={[0, 0.36 + lift, 0.1]} rotation={[-0.3, 0, 0]} text={p.token} height={p.tokenId === chosen ? 0.4 : 0.33} />
            </group>
          );
        })}
      </group>
    </group>
  );
}

const MIDDLE_Y = 3.05;
