import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { PushButton, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Carry, Crank } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { MINI_GPT_CONFIG, MINI_GPT_VOCAB } from '../../engine/miniTransformer.ts';
import { parameterCount } from '../../engine/occlusion.ts';
import { focusRound } from '../../levels/common.ts';
import { N08_ROUNDS, ODD_PROMPTS, PROMPT_IDS, TEMP_RANGE, TOPK_OPTIONS, isOdd, promptIds, stuckAt, type N08Action, type N08LevelState } from '../../levels/N08.runtime.ts';
import { getN08AttributionOracle } from '../../levels/neuralLevels.ts';
import { Console, KeyRow, Tag, textWidth } from '../observatory/parts.tsx';
import { Arc } from './Arc.tsx';
import { STOPS, WORD_HEIGHT, seatsOf, trolleyWidth } from './layout.ts';
import { PIPES, pipesOf, type PipeWord } from './organ.ts';
import { PLATE_TOP, Sentence } from './Sentence.tsx';
import { plain } from './stars.ts';

/** Fourth station: an organ whose pipes are the candidates for the next word, and a valve for the temperature. */
const CHEST_X = -2.6;
const CHEST_Z = -2.7;
const GAP = 1.36;
const TALL = 3.5;
const FIT = 14.6;
const mouth = new THREE.MeshStandardMaterial({ color: '#120d09', roughness: 0.9 });
const TUBE = new THREE.CylinderGeometry(0.4, 0.4, 1, 40).translate(0, 0.5, 0);
const TURN = (Math.PI * 3) / 2;

function sentenceOf(s: N08LevelState) {
  const n = promptIds(s).length;
  return s.generatedIds.map((id, i) => ({ id, text: plain(MINI_GPT_VOCAB[id]), tone: i >= n ? ('new' as const) : i === 0 ? ('mark' as const) : ('plain' as const) }));
}

export function OrganMachine({ state, live, grade, closing, dispatch }: { state: N08LevelState; live: boolean; grade: GradeResult | null; closing: boolean; dispatch: (a: N08Action) => void }) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const pipes = useMemo(() => pipesOf(state), [state]);
  const full = state.generatedIds.length >= MINI_GPT_CONFIG.maxSeqLen;
  const odd = isOdd(state.promptId);
  const reading = state.round === 1 && !closing;
  const stuck = reading || closing ? undefined : stuckAt(state);
  // between two notches the hand is already further than the setting
  const raw = useRef(state.temperature);
  if (Math.abs(raw.current - state.temperature) > 0.051) raw.current = state.temperature;
  const next = () => {
    const good = PROMPT_IDS.filter((id) => !isOdd(id));
    dispatch({ type: 'setPrompt', id: good[(good.indexOf(state.promptId) + 1) % good.length] });
  };
  const strange = () => dispatch({ type: 'setPrompt', id: ODD_PROMPTS[(ODD_PROMPTS.findIndex((p) => p.id === state.promptId) + 1) % ODD_PROMPTS.length].id });
  return (
    <group>
      <Block mat="walnut" tint="#7d5f46" size={[PIPES * GAP + 0.5, 1.0, 1.3]} position={[CHEST_X, 0.5, CHEST_Z]} bevel={0.07} />
      <Block mat="brass" size={[PIPES * GAP + 0.56, 0.07, 1.36]} position={[CHEST_X, 1.02, CHEST_Z]} bevel={0.02} cast={false} />
      <Block mat="walnut" tint="#5f4937" size={[PIPES * GAP + 0.7, 0.16, 1.5]} position={[CHEST_X, 0.08, CHEST_Z]} bevel={0.04} />
      {pipes.map((p, i) => (
        <Pipe key={i} low={i % 2 === 1} x={CHEST_X + (i - (PIPES - 1) / 2) * GAP} pipe={p} live={live && !reading && p.kept && !full} onTake={() => (sfx('swell', { pitch: 0.7 + p.prob, gain: 0.7 }), dispatch({ type: 'take', token: p.id }))} />
      ))}
      <group position={[6.75, 0, 0.7]}>
        <mesh material={material('brass')} position={[0, 0.62, -0.35]} castShadow>
          <cylinderGeometry args={[0.2, 0.28, 1.25, 28]} />
        </mesh>
        <Crank position={[0, 1.32, 0]} rotation={[0.95, 0, 0]} radius={0.95} angle={(state.temperature / TEMP_RANGE[1]) * TURN - TURN / 2} disabled={!live || reading} onTurn={(d) => {
          raw.current = Math.min(TEMP_RANGE[1], Math.max(TEMP_RANGE[0], raw.current + (d / TURN) * TEMP_RANGE[1]));
          dispatch({ type: 'setTemperature', value: raw.current });
        }}>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.26, 0]} material={material('enamel', '#b5472b')} castShadow>
            <torusGeometry args={[0.95, 0.085, 14, 64]} />
          </mesh>
          {Array.from({ length: 11 }, (_, i) => {
            const a = (i / 10) * TURN - TURN / 2;
            return <Block key={i} mat="brass" size={[0.05, 0.03, i % 5 ? 0.14 : 0.26]} position={[Math.sin(a) * 1.22, 0.1, -Math.cos(a) * 1.22]} rotation={[0, -a, 0]} bevel={0.01} cast={false} />;
          })}
        </Crank>
        <Tag position={[0, 0.3, 1.5]} text={`温度 ${state.temperature.toFixed(2)}`} height={0.4} />
      </group>
      <GlassDisplay
        position={[9.3, 0.95, 2.1]}
        rotation={[-0.45, -0.24, 0]}
        width={3.2}
        height={1.5}
        lines={
          stuck !== undefined
            ? [
                { text: '只剩一个词可抽', size: 0.36, color: '#ff9d84' },
                ...[
                  stuck && stuck.temperature > state.temperature ? `温度拧到 ${stuck.temperature}` : '',
                  stuck && stuck.topK > state.topK ? `留最高 ${stuck.topK} 根` : '',
                  stuck ? '' : '换一句开头',
                ]
                  .filter(Boolean)
                  .map((text) => ({ text, size: 0.38, color: '#ffc766' })),
              ]
            : odd
            ? [
                { text: '这种开头它没读过', size: 0.34, color: '#ff9d84' },
                { text: '接的话没意思', size: 0.42, color: '#ffc766' },
                { text: `它只有 ${parameterCount()} 个数`, size: 0.34, color: '#cdb98c' },
              ]
            : [
                { text: '它是个很小的模型', size: 0.34, color: '#cdb98c' },
                { text: `${parameterCount()} 个数`, size: 0.46, color: '#ffc766' },
                { text: '读过的句子也很少', size: 0.34, color: '#cdb98c' },
              ]
        }
      />
      {closing ? null : (
        <CardBoard
          position={[9.3, 0.05, 4.4]}
          rotation={[-0.5, -0.24, 0]}
          live={live}
          value={state.round}
          onPick={(index) => dispatch({ type: 'selectRound', index })}
          cards={N08_ROUNDS.map((label, i) => ({ label, state: failed === i ? 'fail' : (i === 0 ? state.greedyRecord && state.highTempRecord : state.attributionChoice) ? 'done' : 'todo' }))}
        />
      )}
      <Console position={[-1.45, 0, 5.8]} width={9.3} depth={1.9} lean={0.5}>
        {reading ? (
          <>
            <Engraving text="看第几层的第几个头，再点它最关注的词" height={0.31} color="#f2dcaa" align="left" position={[-4.4, 0.02, -0.62]} rotation={[-Math.PI / 2, 0, 0]} />
            <KeyRow position={[-4.4, 0, 0.12]} height={0.31} options={['00', '01', '10', '11'].map((v) => ({ value: v, label: `${Number(v[0]) + 1} 层 ${Number(v[1]) + 1} 头` }))} value={`${state.inspectLayer}${state.inspectHead}`} disabled={!live} onPick={(v) => dispatch({ type: 'inspect', layer: Number(v[0]) as 0 | 1, head: Number(v[1]) as 0 | 1 })} />
          </>
        ) : (
          <>
            <Engraving text="温度" height={0.31} color="#f2dcaa" align="left" position={[-4.4, 0.02, -0.62]} rotation={[-Math.PI / 2, 0, 0]} />
            <KeyRow position={[-4.4, 0, 0.12]} height={0.31} gap={0.06} options={[0, 0.7, 1.3, 2].map((v) => ({ value: v, label: String(v) }))} value={state.temperature} disabled={!live} onPick={(value) => dispatch({ type: 'setTemperature', value })} />
            <Engraving text="只留最高几根" height={0.31} color="#f2dcaa" align="left" position={[-1.2, 0.02, -0.62]} rotation={[-Math.PI / 2, 0, 0]} />
            <KeyRow position={[-1.2, 0, 0.12]} height={0.31} gap={0.06} options={TOPK_OPTIONS.map((v) => ({ value: v, label: String(v) }))} value={state.topK} disabled={!live} onPick={(value) => dispatch({ type: 'setTopK', value })} />
            {[
              { x: 2.35, text: '让它抽', color: '#5fae5a', off: full, go: () => dispatch({ type: 'generate' }) },
              { x: 3.75, text: '拿掉重来', color: '#d9662b', off: state.steps.length === 0, go: () => dispatch({ type: 'resetGeneration' }) },
            ].map((b) => (
              <group key={b.text} position={[b.x, 0.02, 0]}>
                <PushButton position={[0, 0, -0.2]} radius={0.3} color={b.color} disabled={!live || b.off} onPress={b.go} />
                <Engraving text={b.text} height={0.3} color="#f2dcaa" position={[0, 0.02, 0.54]} rotation={[-Math.PI / 2, 0, 0]} />
              </group>
            ))}
          </>
        )}
      </Console>
      {[
        { x: 4.9, text: '换一句', color: '#e0a23c', go: next },
        { x: 6.6, text: '它没读过的', color: '#8a6fc0', go: strange },
      ].map((b) => (
        <group key={b.text} position={[b.x, 0, 5.2]}>
          <PushButton position={[0, 0.02, 0]} radius={0.28} color={b.color} disabled={!live} onPress={b.go} />
          <Tag position={[0, 0.16, 0.68]} text={b.text} height={0.31} />
        </group>
      ))}
    </group>
  );
}

function Pipe({ x, low, pipe, live, onTake }: { x: number; /** Word plates hang in two rows, so a long word has room. */ low: boolean; pipe: PipeWord; live: boolean; onTake: () => void }) {
  const h = useSpring(0.22 + pipe.prob * TALL, 90, 13);
  const body = useRef<THREE.Mesh>(null);
  const top = useRef<THREE.Group>(null);
  useFrame(() => {
    body.current!.scale.y = h.current;
    top.current!.position.y = 1.05 + h.current;
  });
  const text = plain(pipe.token);
  const w = textWidth(text, 0.34) + 0.26;
  const metal = pipe.kept ? material('brass') : material('steel', '#6d737a');
  return (
    <group position={[x, 0, CHEST_Z]}>
      <group position={[0, 1.05, 0]}>
        <mesh ref={body} geometry={TUBE} material={metal} castShadow />
      </group>
      <group ref={top}>
        <mesh material={mouth} position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.32, 36]} />
        </mesh>
        <mesh material={metal} position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.38, 0.055, 10, 40]} />
        </mesh>
        <Tag position={[0, 0.42, 0.2]} rotation={[-0.3, 0, 0]} text={pipe.prob >= 0.005 ? `${Math.round(pipe.prob * 100)}%` : '0%'} height={0.33} />
      </group>
      <Carry at={[0, 0, low ? 1.3 : 0.86]} docks={DOCK(x)} disabled={!live} lift={0.6} onDrop={(d) => d && onTake()} onTap={onTake}>
        {({ hot, held }) => (
          <group position={[0, low ? 0.3 : 0.78, 0]} rotation={[-0.42, 0, 0]}>
            <Block mat="ceramic" tint={!pipe.kept ? '#7f858c' : hot || held ? '#fff8e6' : '#e4dac4'} size={[w, 0.46, 0.11]} bevel={0.04} />
            <Engraving text={text} height={0.34} weight={700} color="#1d1208" position={[0, 0, 0.06]} />
          </group>
        )}
      </Carry>
    </group>
  );
}

/** Anywhere along the sentence counts as "put it at the end". */
const DOCK = (x: number) => [-5, -2.5, 0, 2.5, 5].map((d) => ({ id: `end${d}`, at: [STOPS[3][0] + d - x, 0.1, STOPS[3][1] - CHEST_Z] as const, radius: 1.5 }));

/** The sentence at the organ: it grows, shrinks to fit, and in the second question shows where its last word looked. */
export function LongSentence({ state, live, closing, dispatch }: { state: N08LevelState; live: boolean; closing: boolean; dispatch: (a: N08Action) => void }) {
  const list = sentenceOf(state);
  const seats = seatsOf(list.map((w) => w.text));
  const scale = Math.min(1, FIT / (trolleyWidth(seats) + 0.5));
  const reading = state.round === 1 && !closing;
  const n = promptIds(state).length;
  const oracle = getN08AttributionOracle(promptIds(state), state.inspectLayer, state.inspectHead);
  const said = state.attributionChoice;
  return (
    <group scale={scale}>
      <Sentence words={list.map((w, i) => ({ text: w.text, tone: reading && i === n - 1 ? 'lit' : w.tone }))} seats={seats} live={live && reading} onTap={(i) => i < n && dispatch({ type: 'attribute', token: MINI_GPT_VOCAB[list[i].id] })}>
        {reading
          ? oracle.weightsRow.map((v, k) => (k === n - 1 || v < 0.005 ? null : <Arc key={k} from={[seats[n - 1].x, PLATE_TOP + 0.1, -0.15]} to={[seats[k].x, PLATE_TOP + 0.1, -0.15]} weight={v} tone={state.inspectHead ? 'second' : 'first'} rise={0.55} />))
          : null}
        {reading && said ? oracle.weightsRow.map((v, k) => <Tag key={k} position={[seats[k].x, 0.16, 0.62]} text={`${Math.round(v * 100)}%`} height={0.33} bad={MINI_GPT_VOCAB[list[k].id] === said && said !== oracle.topToken} />) : null}
        {!reading && state.generatedIds.length < MINI_GPT_CONFIG.maxSeqLen ? <Gap x={seats[seats.length - 1].x + seats[seats.length - 1].w / 2 + 0.55} /> : null}
      </Sentence>
    </group>
  );
}

/** An empty seat at the end: where the next word goes. */
function Gap({ x }: { x: number }) {
  return (
    <group position={[x, 0, 0]}>
      <Block mat="felt" tint="#2f3b4c" size={[0.72, 0.72, 0.06]} position={[0, PLATE_TOP - 0.4, 0]} rotation={[-0.2, 0, 0]} bevel={0.02} cast={false} />
      <Engraving text="？" height={WORD_HEIGHT} weight={700} color="#ffd98f" glow position={[0, PLATE_TOP - 0.38, 0.06]} rotation={[-0.2, 0, 0]} />
    </group>
  );
}
