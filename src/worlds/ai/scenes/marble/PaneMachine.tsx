import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Knob, PushButton } from '../../../../platform/three/kit/controls.tsx';
import { GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { fmt } from '../../levels/common.ts';
import { B_RANGE, N01_GATES, PARAM_STEP, W_RANGE, type N01Action, type N01LevelState, type ParamKey } from '../../levels/N01.runtime.ts';
import { evaluateMpGate, proveXorLinearInseparability, type MpNeuronParams } from '../../levels/neuralLevels.ts';
import { Console, KeyRow } from '../observatory/parts.tsx';
import { SETTINGS } from './pose.ts';

const GATE = { AND: '两个都亮', OR: '有一个亮', NAND: '不都亮', XOR: '只亮一个' } as const;
const DIALS: readonly { readonly key: ParamKey; readonly name: string; readonly lo: number; readonly hi: number }[] = [
  { key: 'w1', name: '左右 w₁', lo: W_RANGE[0], hi: W_RANGE[1] },
  { key: 'w2', name: '前后 w₂', lo: W_RANGE[0], hi: W_RANGE[1] },
  { key: 'b', name: '偏置 b', lo: B_RANGE[0], hi: B_RANGE[1] },
];

/** Places the machine tries while it "tries them all": a slow sweep round the board. */
function sweepAt(t: number): MpNeuronParams {
  const a = t * Math.PI * 4;
  const off = Math.sin(t * Math.PI * 7) * 0.45;
  const w1 = Math.cos(a);
  const w2 = Math.sin(a);
  return { w1, w2, b: off - (w1 + w2) / 2 };
}

/** First act: dials, counter and cards round the board. The pane itself stands on the board. */
export function PaneMachine({ state, live, grade, dispatch, onSweep }: { state: N01LevelState; live: boolean; grade: GradeResult | null; dispatch: (a: N01Action) => void; onSweep: (p: MpNeuronParams | null) => void }) {
  const gate = state.activeGate;
  const p = state.params[gate];
  const r = evaluateMpGate(gate, p);
  const xor = gate === 'XOR';
  // the player's own tries on the exclusive-or, as many different panes as were set up
  const tried = useRef(new Set<string>());
  if (xor) tried.current.add(`${p.w1} ${p.w2} ${p.b}`);
  const best = useMemo(() => proveXorLinearInseparability().maxAchievable, []);

  const [run, setRun] = useState<number | null>(null);
  const clock = useRef(0);
  const before = useRef(state.xorTested);
  const go = () => {
    dispatch({ type: 'testXor' });
    if (stageBridge.motionReduced()) return;
    clock.current = 0;
    setRun(0);
  };
  useEffect(() => {
    // a demonstration presses the button by action, not by hand
    if (state.xorTested && !before.current && run === null && !stageBridge.motionReduced()) {
      clock.current = 0;
      setRun(0);
    }
    before.current = state.xorTested;
  }, [state.xorTested]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, raw) => {
    if (run === null) return;
    clock.current += Math.min(raw, 0.05) / 3.4;
    const step = Math.min(24, Math.floor(clock.current * 24));
    if (clock.current >= 1) {
      setRun(null);
      onSweep(null);
    } else if (step !== run) {
      setRun(step);
      onSweep(sweepAt(step / 24));
    }
  });
  const count = run === null ? SETTINGS : Math.round((SETTINGS * run) / 24);
  const failed = grade && !grade.passed ? N01_GATES.filter((_, i) => grade.checks[i] && !grade.checks[i].passed) : [];
  return (
    <group>
      <group position={[5.45, 0.05, -1.5]} rotation={[-0.36, -0.16, 0]} scale={1.13}>
        <CardBoard
          position={[0, 0, 0]}
          rotation={[0, 0, 0]}
          live={live}
          value={N01_GATES.indexOf(gate)}
          onPick={(i) => dispatch({ type: 'setGate', gate: N01_GATES[i] })}
          cards={N01_GATES.map((g) => ({ label: `${{ AND: '与', OR: '或', NAND: '与非', XOR: '异或' }[g]}：${GATE[g]}`, state: failed.includes(g) ? 'fail' : g === 'XOR' ? (state.xorTested && state.xorGuess === best ? 'done' : 'todo') : evaluateMpGate(g, state.params[g]).passed ? 'done' : 'todo' }))}
        />
      </group>
      <GlassDisplay
        position={[5.2, 0.95, 1.5]}
        rotation={[-0.45, -0.16, 0]}
        width={2.5}
        height={1.35}
        lines={
          xor && (state.xorTested || run !== null)
            ? [
                { text: `试了 ${count} 种`, size: 0.33, color: '#cdb98c' },
                { text: `最多 ${best} / 4`, size: 0.5, color: '#ff8f77' },
                { text: '总差一颗', size: 0.33, color: '#cdb98c' },
              ]
            : [
                { text: '分对了', size: 0.33, color: '#cdb98c' },
                { text: `${r.correctCount} / 4`, size: 0.56, color: r.passed ? '#a9e08a' : '#ffc766' },
                { text: xor ? `你摆过 ${tried.current.size} 种` : r.passed ? '两类分开了' : '还有球站错边', size: 0.33, color: '#cdb98c' },
              ]
        }
      />
      <Console position={[0.2, 0, 6.1]} width={10.6} depth={2.1} lean={0.5}>
        {DIALS.map((d, i) => (
          <group key={d.key} position={[-4.2 + i * 2.15, 0.02, 0.16]}>
            <Knob position={[0, 0, 0]} radius={0.4} reach={0.75} steps={Math.round((d.hi - d.lo) / PARAM_STEP) + 1} value={(p[d.key] - d.lo) / (d.hi - d.lo)} disabled={!live} onChange={(v) => dispatch({ type: 'setParam', gate, key: d.key, value: d.lo + v * (d.hi - d.lo) })} />
            <Engraving text={d.name} height={0.29} color="#f2dcaa" position={[0, 0.02, -0.8]} rotation={[-Math.PI / 2, 0, 0]} />
            <Engraving text={fmt(p[d.key], 1)} height={0.34} weight={750} color="#ffd98f" glow position={[0.86, 0.02, 0.3]} rotation={[-Math.PI / 2, 0, 0]} />
          </group>
        ))}
        {xor ? (
          <group position={[1.75, 0.02, 0]}>
            <Engraving text="猜：最多分对几颗" height={0.29} color="#f2dcaa" align="left" position={[-0.1, 0.02, -0.75]} rotation={[-Math.PI / 2, 0, 0]} />
            <KeyRow position={[-0.1, 0, -0.18]} options={[1, 2, 3, 4].map((v) => ({ value: v, label: String(v) }))} value={state.xorGuess} disabled={!live} height={0.29} gap={0.05} onPick={(value) => dispatch({ type: 'setXorGuess', value })} />
            <PushButton position={[0.2, 0.02, 0.58]} radius={0.24} color="#5fae5a" disabled={!live || run !== null} onPress={go} />
            <Engraving text="让机器全试一遍" height={0.29} color="#f2dcaa" align="left" position={[0.55, 0.02, 0.58]} rotation={[-Math.PI / 2, 0, 0]} />
          </group>
        ) : (
          <>
            <Engraving text="推玻璃：平移" height={0.3} color="#cdb98c" align="left" position={[2.0, 0.02, -0.3]} rotation={[-Math.PI / 2, 0, 0]} />
            <Engraving text="拽红球：转向" height={0.3} color="#cdb98c" align="left" position={[2.0, 0.02, 0.3]} rotation={[-Math.PI / 2, 0, 0]} />
          </>
        )}
      </Console>
    </group>
  );
}
