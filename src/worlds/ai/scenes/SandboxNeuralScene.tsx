import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, Label, type V3 } from '../../../platform/three/primitives.tsx';
import { evaluateMlpPoint } from '../engine/autograd.ts';
import type { N08Action } from '../levels/N08.runtime.ts';
import { datasetOf, evalNet, type SandboxAction, type SandboxState } from '../levels/S-NEURAL.runtime.ts';
import { N08Scene } from './N08Scene.tsx';
import { Ribbon } from './Ribbon.tsx';
import { Surface3D, mixRgb, rgb } from './Surface3D.tsx';

const S = 3.8;
const OX = -1.6;
const H = 2.1;
const toWorld = (x1: number, x2: number, y = 0): V3 => [OX + (x1 - 0.5) * S, y, (0.5 - x2) * S];
const fromWorld = (x: number, z: number): [number, number] => [(x - OX) / S + 0.5, 0.5 - z / S];
const RX0 = -12.2;
const RW = 5.6;

function TrainScene({ state, quality }: { state: SandboxState; quality: LevelViewProps<SandboxState, SandboxAction>['quality'] }) {
  const pts = datasetOf(state.dataset);
  const ev = evalNet(state);
  const lo = rgb(COLORS.bit0);
  const hi = rgb(COLORS.world.ai);
  const deps = `${state.dataset}|${state.hidden}|${state.activation}|${state.seed}|${state.steps}`;
  const maxLoss = Math.max(0.3, ...state.history.map((h) => h.loss));
  const maxStep = Math.max(100, state.steps);
  const ribbon = state.history.map((h) => [RX0 + (h.step / maxStep) * RW, 0.2 + (h.loss / maxLoss) * 3.2] as [number, number]);
  return (
    <group>
      <DieFloor size={44} y={-0.4} color={COLORS.world.ai} />
      <Surface3D
        deps={deps}
        res={quality === 'low' ? 24 : 44}
        x={[toWorld(-0.15, 0)[0], toWorld(1.15, 0)[0]]}
        z={[toWorld(0, 1.15)[2], toWorld(0, -0.15)[2]]}
        height={(x, z) => evaluateMlpPoint(state.params, fromWorld(x, z), state.activation).prediction * H}
        color={(y) => mixRgb(lo, hi, y / H)}
        opacity={0.8}
        wire
      />
      {pts.map((p, i) => {
        const out = ev.samples[i]?.prediction ?? 0;
        const ok = (out >= 0.5 ? 1 : 0) === p.target;
        const pos = toWorld(p.input[0], p.input[1], p.target * H);
        return (
          <mesh key={i} position={pos}>
            <sphereGeometry args={[0.17, 16, 16]} />
            <meshStandardMaterial color={ok ? (p.target ? COLORS.gold : COLORS.cyan) : COLORS.coral} emissive={ok ? (p.target ? COLORS.gold : COLORS.cyan) : COLORS.coral} emissiveIntensity={0.7} />
          </mesh>
        );
      })}
      <Label position={[OX, H + 1.6, 0]} size="md" tone={ev.correctCount === ev.totalCount ? 'green' : 'default'}>
        网络的输出曲面：分对 {ev.correctCount}/{ev.totalCount}
      </Label>
      <Label position={[OX, -0.2, S / 2 + 0.8]} size="sm" tone="dim">
        金色点要抬到顶（输出 1），青色点要压到底（输出 0），红色是还没分对的
      </Label>
      {ribbon.length > 1 ? <Ribbon points={ribbon} z={0} width={0.35} color={COLORS.world.ai} deps={`${deps}|${ribbon.length}`} /> : null}
      <Label position={[RX0 + RW / 2, 4.2, 0]} size="sm" tone="dim">
        损失曲线（共 {state.steps} 步）
      </Label>
      <Label position={[RX0 + RW + 0.6, 0.2 + ((state.history[state.history.length - 1]?.loss ?? 0) / maxLoss) * 3.2, 0]} size="sm" tone="accent">
        <span className="mono">{ev.loss.toFixed(3)}</span>
      </Label>
    </group>
  );
}

export function SandboxNeuralScene(props: LevelViewProps<SandboxState, SandboxAction>) {
  const { state, dispatch } = props;
  if (state.tab === 0) return <TrainScene state={state} quality={props.quality} />;
  return <N08Scene {...props} state={state.gen} dispatch={(action: N08Action) => dispatch({ type: 'gen', action })} />;
}
