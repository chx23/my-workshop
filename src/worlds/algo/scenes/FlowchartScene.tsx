import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { OP_TEXT, type LoopKind, type LoopProgram } from '../engine/loops.ts';
import { caseTrace, LOOP_CASES, loopUnlocked, type LoopAction, type LoopState } from '../levels/loopRuntime.ts';
import { Glide } from './common.tsx';

/*
 * Two flowcharts side by side, standing up like circuit boards: the pretest loop (diamond
 * before the body) and the posttest loop (body before the diamond). The chart of the current
 * case is lit; a glowing token walks it node by node as the replay advances, and every pass
 * through the body drops the printed value onto a little stack of outputs.
 */

type NodeId = 'init' | 'test' | 'body' | 'end';

const CHART_X: Record<LoopKind, number> = { while: -2.6, repeat: 2.2 };

function nodes(kind: LoopKind): Record<NodeId, V3> {
  const x = CHART_X[kind];
  return kind === 'while'
    ? { init: [x, 4.1, 0], test: [x, 2.85, 0], body: [x, 1.45, 0], end: [x + 2.0, 2.85, 0] }
    : { init: [x, 4.1, 0], body: [x, 2.85, 0], test: [x, 1.45, 0], end: [x + 2.0, 1.45, 0] };
}

function Diamond({ at, color, glow }: { at: V3; color: string; glow: number }) {
  return (
    <group position={[...at]} rotation={[0, 0, Math.PI / 4]}>
      <ChipBlock position={[0, 0, 0]} size={[0.78, 0.78, 0.3]} color={color} glow={glow} />
    </group>
  );
}

function Chart({ kind, program, lit, at }: { kind: LoopKind; program: LoopProgram | null; lit: boolean; at: NodeId | null }) {
  const n = nodes(kind);
  const col = (id: NodeId) => (lit && at === id ? COLORS.gold : lit ? COLORS.world.algo : COLORS.ink3);
  const glow = (id: NodeId) => (lit && at === id ? 1 : lit ? 0.35 : 0.05);
  const line = lit ? COLORS.cyan : COLORS.ink3;
  const back = kind === 'while' ? [n.body, [n.body[0] - 1.35, n.body[1], 0], [n.test[0] - 1.35, n.test[1], 0], [n.test[0] - 0.45, n.test[1], 0]] : [n.test, [n.test[0] - 1.35, n.test[1], 0], [n.body[0] - 1.35, n.body[1], 0], [n.body[0] - 0.75, n.body[1], 0]];
  const cond = program ? `Count ${OP_TEXT[program.op]} ${program.limit}` : kind === 'while' ? '条件' : '条件';
  return (
    <group>
      <ChipBlock position={n.init} size={[1.5, 0.42, 0.3]} color={col('init')} glow={glow('init')} />
      <ChipBlock position={n.body} size={[1.5, 0.5, 0.3]} color={col('body')} glow={glow('body')} />
      <Diamond at={n.test} color={col('test')} glow={glow('test')} />
      <ChipBlock position={n.end} size={[0.9, 0.38, 0.3]} color={col('end')} glow={glow('end')} />
      <GlowLine points={[[n.init[0], n.init[1] - 0.22, 0], [n.init[0], (kind === 'while' ? n.test[1] + 0.56 : n.body[1] + 0.26), 0]]} color={line} width={1.6} intensity={lit ? 0.6 : 0.15} />
      <GlowLine points={kind === 'while' ? [[n.test[0], n.test[1] - 0.56, 0], [n.body[0], n.body[1] + 0.26, 0]] : [[n.body[0], n.body[1] - 0.26, 0], [n.test[0], n.test[1] + 0.56, 0]]} color={line} width={1.6} intensity={lit ? 0.6 : 0.15} />
      <GlowLine points={[[n.test[0] + 0.56, n.test[1], 0], [n.end[0] - 0.46, n.end[1], 0]]} color={line} width={1.6} intensity={lit ? 0.6 : 0.15} />
      <GlowLine points={back as V3[]} color={line} width={1.6} intensity={lit ? 0.6 : 0.15} />
      <Label position={[n.init[0], n.init[1], 0.25]} size="sm" tone={lit ? 'default' : 'dim'}>
        <span className="mono">Count ← {program?.init ?? 'x'}</span>
      </Label>
      <Label position={[n.body[0], n.body[1], 0.25]} size="sm" tone={lit ? 'default' : 'dim'}>
        <span className="mono">print; Count + {program?.step ?? 'k'}</span>
      </Label>
      <Label position={[n.test[0], n.test[1], 0.3]} size="sm" tone={lit ? 'gold' : 'dim'}>
        <span className="mono">{cond}</span>
      </Label>
      <Label position={[n.end[0], n.end[1], 0.25]} size="sm" tone={lit ? 'default' : 'dim'}>
        结束
      </Label>
      <Label position={[n.test[0] + 1.0, n.test[1] + 0.25, 0.1]} size="sm" tone="dim">
        {kind === 'while' ? '不成立' : '成立'}
      </Label>
      <Label position={[n.test[0] - 1.6, (n.test[1] + n.body[1]) / 2, 0.1]} size="sm" tone="dim">
        {kind === 'while' ? '成立时' : '不成立时'}
      </Label>
      <Label position={[CHART_X[kind] + 0.4, 5.0, 0]} size="md" tone={lit ? 'accent' : 'dim'}>
        {kind === 'while' ? 'while：先判断，再执行' : 'repeat：先执行，再判断'}
      </Label>
    </group>
  );
}

export function FlowchartScene({ state }: LevelViewProps<LoopState, LoopAction>) {
  const c = LOOP_CASES[state.caseIndex];
  const trace = caseTrace(state.caseIndex);
  const unlocked = loopUnlocked(state);
  const cursor = unlocked ? state.cursor : 0;
  const ev = cursor > 0 ? trace.events[cursor - 1] : null;
  const at = ev && ev.kind === 'node' ? ev.node : null;
  const n = nodes(c.program.kind);
  const tokenAt = at ? n[at] : n.init;
  const printed = trace.events.slice(0, cursor).filter((e) => e.kind === 'node' && e.node === 'body');
  const count = ev && ev.kind === 'node' ? ev.count : c.program.init;
  const runaway = !trace.result.halted && cursor >= trace.events.length;
  const outX = 4.4;
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <Chart kind="while" program={c.program.kind === 'while' ? c.program : null} lit={c.program.kind === 'while'} at={at} />
      <Chart kind="repeat" program={c.program.kind === 'repeat' ? c.program : null} lit={c.program.kind === 'repeat'} at={at} />
      {cursor > 0 ? (
        <Glide to={[tokenAt[0], tokenAt[1], 0.45]} speed={9}>
          <mesh>
            <sphereGeometry args={[0.13, 16, 16]} />
            <meshBasicMaterial color={COLORS.gold} toneMapped={false} />
          </mesh>
        </Glide>
      ) : null}
      {ev ? <PulseRing position={[tokenAt[0], tokenAt[1], 0.2]} color={at === 'end' ? COLORS.green : COLORS.gold} radius={0.5} trigger={cursor} /> : null}
      <Label position={[outX, 3.9, 0]} size="md" tone="cyan">
        <span className="mono">Count = {count}</span>
      </Label>
      {printed.slice(-6).map((e, k) => (
        <ChipBlock key={k} position={[outX + 0.9, 0.22 + k * 0.36, 0]} size={[0.5, 0.3, 0.4]} color={COLORS.cyan} glow={k === printed.slice(-6).length - 1 ? 0.9 : 0.3} />
      ))}
      <Label position={[outX + 0.9, 0.3 + Math.min(printed.length, 6) * 0.36 + 0.2, 0]} size="sm" tone={runaway ? 'coral' : 'default'}>
        {runaway ? `转了 ${printed.length} 圈还没停` : `循环体执行 ${printed.length} 次${printed.length ? `：${printed.map((e) => (e.kind === 'node' ? e.printed : '')).join(' ')}` : ''}`}
      </Label>
      {!unlocked ? (
        <Label position={[0, 0.25, 1.2]} size="md" tone="default">
          先在下面选出你的预测，确认后小球才会沿着流程图走
        </Label>
      ) : null}
    </group>
  );
}
