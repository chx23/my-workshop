import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { toI16 } from '../../../cpu/engine/isa.ts';
import type { CompilerAction, CompilerState } from '../../levels/compilerRuntime.ts';
import { DESK } from '../pipelineLayout.ts';
import { signed } from './bench.tsx';
import { LineMachine } from './LineMachine.tsx';
import { INK, Printed } from './parts.tsx';
import { Picture } from './PrintBed.tsx';
import { Room } from './Room.tsx';

const ROWS = 5;

/** The composing line on its own, with the screen and the call stack of the machine where the type case stood. */
export function SandboxScene({ state, dispatch, phase, autoPlaying }: LevelViewProps<CompilerState, CompilerAction>) {
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading';
  const m = state.machine;
  const frames = m ? [...m.callFrames].reverse() : [];
  const hidden = Math.max(0, frames.length - ROWS);
  return (
    <group>
      <Room stations={1} wall="cases" />
      <LineMachine state={state} dispatch={dispatch} live={live} pattern="return fib" spares={false} />
      <group position={[0, DESK.y, DESK.z]} rotation={[DESK.tilt - Math.PI / 2, 0, 0]}>
        <Picture width={16} height={16} pixels={m ? Array.from(m.framebuffer) : BLANK} size={1.5} position={[0.66, -1.0, 0.1]} label="屏幕" />
        <Block mat="walnut" tint="#4b382b" size={[1.62, 1.95, 0.08]} position={[2.42, -1.08, 0.02]} />
        <Printed text={hidden ? `下面还有 ${hidden} 层` : '调用栈'} height={0.25} color="#e6d6b4" position={[2.42, -0.26, 0.07]} />
        {frames.length ? null : <Printed text={m ? '空了，都已返回' : '还没运行'} height={0.24} color="#b9a98a" position={[2.42, -1.1, 0.07]} />}
        {frames.slice(-ROWS).map((f, i) => {
          const params = state.compiled.functions[f.functionName]?.params ?? [];
          const text = `${f.functionName}(${params.map((p, k) => (p.kind === 'ref-param' ? '&' : signed(toI16(f.args[k]?.value ?? 0)))).join(', ')})`;
          return (
            <group key={i} position={[2.42, -1.85 + i * 0.33, 0.09]}>
              <Block mat="paper" tint="#d8ccb0" size={[1.5, 0.29, 0.04]} />
              <Printed mono text={text} height={Math.min(0.27, 1.42 / (text.length * 0.445))} weight={700} color={INK} position={[0, 0, 0.026]} />
            </group>
          );
        })}
      </group>
    </group>
  );
}
const BLANK: readonly number[] = new Array(256).fill(0);
