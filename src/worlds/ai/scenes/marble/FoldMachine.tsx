import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import type * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { applyActivation, applyActivationDeriv, type ActivationName } from '../../engine/tensor.ts';
import { fmt } from '../../levels/common.ts';
import { ACTIVATIONS, N02_QUESTIONS, PROBE_RANGE, foldSeparates, type N02Action, type N02LevelState, type N02Question } from '../../levels/N02.runtime.ts';
import { Hang } from '../observatory/Hang.tsx';
import { Plate, Tag } from '../observatory/parts.tsx';

/** Second act: four brass templates, one probe that rolls along all of them, and the folding table. */
const TEMPLATE_X = [-6.5, -3.35, -0.2, 2.95] as const;
const NAME: Record<ActivationName, string> = { step: '阶跃', sigmoid: 'Sigmoid', tanh: 'Tanh', relu: 'ReLU' };
const W = 2.75;
const H = 2.05;
const X = (x: number) => (x / 6) * (W / 2 - 0.16);
const Y = (v: number) => -0.42 + Math.min(v, 1.75) * 0.62;
const TAGS: Record<N02Question, string> = { saturatedFn: '0 到 1，慢慢变平', zeroGradientFn: '处处没有坡', nonSaturatingPosFn: '右边坡总是 1' };

export function FoldMachine({ state, live, grade, dispatch }: { state: N02LevelState; live: boolean; grade: GradeResult | null; dispatch: (a: N02Action) => void }) {
  const [hand, setHand] = useState<N02Question | null>(null);
  const [over, setOver] = useState(-1);
  const wrong = (q: number) => Boolean(grade && !grade.passed && grade.checks[q + 1] && !grade.checks[q + 1].passed);
  const press = (fn: ActivationName) => {
    if (hand) {
      dispatch({ type: 'answer', question: hand, fn });
      setHand(null);
      sfx('relay');
    } else {
      sfx('press');
      dispatch({ type: 'mount', fold: state.fold === fn ? 'none' : fn });
    }
  };
  return (
    <group>
      <Block mat="walnut" tint="#7d5f46" size={[12.8, 1.2, 0.9]} position={[-1.78, 0.6, -4.1]} bevel={0.05} />
      <Block mat="brass" size={[12.9, 0.05, 0.96]} position={[-1.78, 1.22, -4.1]} bevel={0.02} cast={false} />
      {ACTIVATIONS.map((fn, i) => (
        <Template key={fn} x={TEMPLATE_X[i]} fn={fn} probe={state.probeX} shown={state.visibleActivations[fn]} mounted={state.fold === fn} aimed={hand !== null || over === i} live={live} onPress={() => press(fn)} />
      ))}
      {N02_QUESTIONS.map((q, k) => {
        const put = state[q.key];
        // on the top edge, the first tag lowest: below the templates the folding board would cover it
        const under = N02_QUESTIONS.slice(0, k).filter((o) => put && state[o.key] === put).length;
        const at = put ? ([TEMPLATE_X[ACTIVATIONS.indexOf(put)], 3.52 + under * 0.42, -3.95] as const) : ([4.9, 0.16, 1.75 + k * 0.9] as const);
        return (
          <Hang
            key={q.key}
            at={at}
            xs={TEMPLATE_X}
            face={-3.4}
            disabled={!live}
            onOver={setOver}
            onDrop={(i) => dispatch({ type: 'answer', question: q.key, fn: ACTIVATIONS[i] })}
            onTap={() => setHand(hand === q.key ? null : q.key)}
          >
            {({ hot, held }) => (
              <group rotation={[-0.95, 0, 0]} position={[0, 0.16, 0]}>
                <Plate position={[0, 0, 0]} text={TAGS[q.key]} height={0.4} tint={wrong(k) ? '#d97462' : hand === q.key || held ? '#ffe0a0' : hot ? '#f0cf92' : undefined} />
              </group>
            )}
          </Hang>
        );
      })}
      <Block mat="walnut" tint="#8d6d51" size={[3.7, 0.12, 4.2]} position={[4.9, 0.06, 2.2]} bevel={0.05} />
      <Block mat="felt" tint="#2f4a4a" size={[3.4, 0.03, 3.9]} position={[4.9, 0.12, 2.2]} bevel={0.01} cast={false} />
      <Tag position={[4.9, 0.36, 0.5]} text={hand ? '点一块模板' : '各挂到哪块模板'} height={0.33} />
      <Slider position={[-3.3, 0.02, 5.55]} length={6} steps={49} value={(state.probeX - PROBE_RANGE[0]) / (PROBE_RANGE[1] - PROBE_RANGE[0])} disabled={!live} onChange={(v) => dispatch({ type: 'setProbe', x: PROBE_RANGE[0] + v * (PROBE_RANGE[1] - PROBE_RANGE[0]) })}>
        <group position={[0, 0.62, 0]} rotation={[-0.4, 0, 0]}>
          <Block mat="enamel" tint="#17212b" size={[1.25, 0.42, 0.06]} bevel={0.03} />
          <Engraving text={`x ${fmt(state.probeX, 2)}`} height={0.34} weight={700} color="#ffd98f" glow position={[0, 0, 0.035]} />
        </group>
      </Slider>
      <GlassDisplay
        position={[1.15, 1.0, 2.4]}
        rotation={[-0.42, -0.12, 0]}
        width={2.7}
        height={1.35}
        lines={[
          { text: '两层叠起来', size: 0.33, color: '#cdb98c' },
          { text: state.fold === 'none' ? '还是平板' : '折了一道', size: 0.46, color: state.fold === 'none' ? '#ff8f77' : '#ffc766' },
          { text: foldSeparates(state.fold) ? '一刀能分开' : '一刀分不开', size: 0.33, color: foldSeparates(state.fold) ? '#a9e08a' : '#ff8f77' },
        ]}
      />
    </group>
  );
}

function Template({ x, fn, probe, shown, mounted, aimed, live, onPress }: { x: number; fn: ActivationName; probe: number; shown: boolean; mounted: boolean; aimed: boolean; live: boolean; onPress: () => void }) {
  const roller = useRef<THREE.Group>(null);
  const rise = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const px = useSpring(probe, 260, 26);
  const up = useSpring(mounted ? 0.28 : hot || aimed ? 0.1 : 0, 240, 22);
  useFrame(() => {
    const v = applyActivation(fn, px.current);
    const s = applyActivationDeriv(fn, px.current);
    roller.current!.position.set(X(px.current), Y(v), 0.13);
    // scene units are not square: the bar leans by the slope as it is drawn
    roller.current!.rotation.z = Math.atan2(s * 0.62, (W / 2 - 0.16) / 6);
    rise.current!.position.set(x, 1.25 + H / 2 + 0.06 + up.current * 0.4, -4.2 + up.current * 0.9);
  });
  const value = applyActivation(fn, probe);
  const slope = applyActivationDeriv(fn, probe);
  return (
    <group ref={rise} rotation={[-0.12, 0, 0]} {...handlers} onClick={live ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onPress()) : undefined}>
      <Block mat="brass" tint={mounted ? '#ffd98c' : hot ? '#e8c485' : undefined} size={[W + 0.16, H + 0.16, 0.12]} position={[0, 0, -0.07]} bevel={0.05} />
      <Block mat="enamel" tint="#18222c" size={[W, H, 0.05]} bevel={0.02} cast={false} />
      <Painting
        width={W}
        height={H}
        px={150}
        transparent
        position={[0, 0, 0.03]}
        deps={[fn, shown]}
        draw={(c, w, h) => {
          const cx = (v: number) => (X(v) / W + 0.5) * w;
          const cy = (v: number) => (0.5 - Y(v) / H) * h;
          c.strokeStyle = 'rgba(190,200,215,0.32)';
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(cx(-6), cy(0));
          c.lineTo(cx(6), cy(0));
          c.moveTo(cx(0), cy(-1.1));
          c.lineTo(cx(0), cy(1.75));
          c.stroke();
          if (!shown) return;
          const line = (f: (v: number) => number, color: string, width: number) => {
            c.strokeStyle = color;
            c.lineWidth = width;
            c.lineJoin = 'round';
            c.beginPath();
            for (let i = 0; i <= 480; i += 1) {
              const v = -6 + i / 40;
              const y = f(v);
              if (y > 1.8) break;
              if (i === 0) c.moveTo(cx(v), cy(y));
              else c.lineTo(cx(v), cy(y));
            }
            c.stroke();
          };
          line((v) => applyActivationDeriv(fn, v), 'rgba(238,120,96,0.9)', 5);
          line((v) => applyActivation(fn, v), '#f3c463', 10);
        }}
      />
      <Engraving text={NAME[fn]} height={0.33} weight={700} color="#f7e3b4" align="left" position={[-W / 2 + 0.12, H / 2 - 0.24, 0.04]} />
      <Engraving text={`${fmt(value, 2)}`} height={0.34} weight={700} color="#ffcf6a" glow align="left" position={[-W / 2 + 0.12, -H / 2 + 0.22, 0.04]} />
      <Engraving text={`坡 ${fmt(slope, 2)}`} height={0.34} weight={700} color="#ff9a80" glow align="right" position={[W / 2 - 0.12, -H / 2 + 0.22, 0.04]} />
      <group ref={roller} visible={shown}>
        <mesh material={material('steel')} castShadow>
          <sphereGeometry args={[0.13, 24, 18]} />
        </mesh>
        <mesh position={[0, 0, 0.02]}>
          <boxGeometry args={[0.95, 0.035, 0.035]} />
          <meshBasicMaterial color="#ff8d70" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
