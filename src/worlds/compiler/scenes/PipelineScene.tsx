import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { ChipBlock, COLORS, DieFloor, FlowPath, GlowLine, InstancedCells, Label, PulseRing, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { MEM_MAP, PALETTE_16, formatHex12, toI16 } from '../../cpu/engine/isa.ts';
import type { AstNode } from '../engine/parser.ts';
import { execAsmLine, execNodeId, linkedView, selectionForAsmLine, type CompilerAction, type CompilerState } from '../levels/compilerRuntime.ts';
import { useReplayClock } from './useReplayClock.ts';
import { ASM_STEP, ASM_W, ASM_X, ASM_Z, TREE_RIGHT, BELT_X, BELT_Z, CPU_POS, buildPipelineLayout, focusRootFor, type V3 } from './pipelineLayout.ts';
import { ConveyorBelt, EdgePulses, TokenWafer, WAFER_CENTRE_Y, useWaferKit } from './pipelineParts.tsx';
import { growthPulses, nodeAppearAt, passPulses, type PulseKind } from './pipelinePulses.ts';

export interface PipelineSceneOptions {
  /** Source line patterns (first match wins, comments skipped) the stage focuses on before the player selects anything. */
  readonly focusPattern: string | readonly string[];
  /** Show the live call-frame tower next to the CPU (C04 / C05). */
  readonly frames?: boolean;
  /** Show the 16×16 LED screen (C06 / sandbox). */
  readonly screen?: boolean;
}

const BUILD_END = 4.4;
const ACCENT = COLORS.world.compiler;
const GROW_COLORS: Record<PulseKind, string> = { edge: ACCENT, leaf: COLORS.cyan, code: COLORS.gold };
const PASS_COLORS: Record<PulseKind, string> = { edge: COLORS.gold, leaf: COLORS.gold, code: COLORS.gold };
/** Camera distance when the player clicks a tree node. */
const NODE_FOCUS_DIST = 6.2;
/** Seconds between repeats of the pass show. */
const PASS_REST = 3.2;

const ease = (p: number) => 1 - (1 - p) ** 3;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function tokenColor(kind: string): string {
  switch (kind) {
    case 'keyword':
      return COLORS.violet;
    case 'number':
      return COLORS.gold;
    case 'operator':
      return COLORS.cyan;
    case 'builtin':
      return COLORS.world.cpu;
    case 'punct':
      return COLORS.ink3;
    default:
      return COLORS.ink2;
  }
}

function nodeColor(n: AstNode): string {
  switch (n.kind) {
    case 'IdentExpr':
    case 'IntLiteral':
      return COLORS.ink3;
    case 'CallExpr':
      return COLORS.world.cpu;
    case 'BinaryExpr':
    case 'UnaryExpr':
    case 'AssignExpr':
    case 'IndexExpr':
      return COLORS.cyan;
    default:
      return ACCENT;
  }
}

function focusLineOf(source: string, pattern: string | readonly string[]): number {
  const lines = source.split('\n');
  for (const p of typeof pattern === 'string' ? [pattern] : pattern) {
    const idx = lines.findIndex((l) => !l.trim().startsWith('//') && l.includes(p));
    if (idx >= 0) return idx + 1;
  }
  return 1;
}

function Screen({ fb, pixel, onPick, storeAt }: {
  fb: Uint8Array | null;
  pixel?: number;
  onPick?: (index: number) => void;
  storeAt?: V3;
}) {
  const cell = 0.15;
  const origin: V3 = [-2.3, 4.7, -3.4];
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let i = 0; i < MEM_MAP.FB_PIXELS; i += 1) {
      const v = fb ? fb[i] : 0;
      out.push({ position: [origin[0] + (i % 16) * cell, origin[1] + (15 - Math.floor(i / 16)) * cell, origin[2]], scale: [1, 1, 0.3], color: v === 0 ? '#1b1f48' : PALETTE_16[v] });
    }
    return out;
  }, [fb]);
  const link = useMemo<V3[] | null>(() => {
    if (pixel === undefined || !storeAt) return null;
    const [x, y, z] = cells[pixel].position;
    return [[x, y, z + 0.02], [1.15, y, z], [1.4, storeAt[1], storeAt[2]], [storeAt[0] - 0.84, storeAt[1], storeAt[2]]];
  }, [cells, pixel, storeAt]);
  return (
    <group>
      <ChipBlock position={[origin[0] + 7.5 * cell, origin[1] + 7.5 * cell, origin[2] - 0.1]} size={[16 * cell + 0.24, 16 * cell + 0.24, 0.08]} color={COLORS.oxide} />
      {link && <FlowPath points={link} active color={COLORS.cyan} radius={0.018} packets={2} />}
      <InstancedCells cells={cells} size={cell * 0.86} emissive={1.1} onPick={onPick} />
      {pixel !== undefined && (
        <mesh position={[cells[pixel].position[0], cells[pixel].position[1], origin[2] + 0.04]} rotation={[0, 0, Math.PI / 4]}>
          <ringGeometry args={[cell * 0.56, cell * 0.74, 4]} />
          <meshBasicMaterial color={COLORS.gold} toneMapped={false} />
        </mesh>
      )}
      <Label position={[origin[0] + 7.5 * cell, origin[1] + 16 * cell + 0.25, origin[2]]} tone="dim" size="sm">
        {pixel !== undefined ? formatHex12(MEM_MAP.FB_START + pixel) : onPick ? '点选像素，反查源码' : '显存 16×16'}
      </Label>
    </group>
  );
}

function FrameTower({ state }: { state: CompilerState }) {
  const frames = state.machine?.callFrames ?? [];
  const shown = frames.slice(-6);
  const base: V3 = [-3.45, 0.12, -0.4];
  return (
    <group>
      {shown.map((f, i) => {
        const top = i === shown.length - 1;
        const args = f.args.map((a) => toI16(a.value)).join(', ');
        return (
          <group key={`${f.index}-${f.fp}`}>
            <ChipBlock position={[base[0], base[1] + 0.18 + i * 0.36, base[2]]} size={[1.3, 0.3, 0.5]} color={top ? COLORS.gold : COLORS.world.cpu} glow={top ? 0.9 : 0.3} />
            <Label position={[base[0], base[1] + 0.18 + i * 0.36, base[2] + 0.32]} tone={top ? 'gold' : 'dim'} size="sm">
              {f.functionName}({args})
            </Label>
          </group>
        );
      })}
      <Label position={[base[0], 0.02, base[2] + 0.62]} tone="dim" size="sm">
        {frames.length > 0 ? `调用栈 ${frames.length} 层` : '调用栈'}
      </Label>
    </group>
  );
}

/** Rack posts stand just outside the instruction slabs. */
const POST_X = ASM_W / 2 + 0.08;

/** Index the instruction rack by the source map and the actual execution line.
 * The scanner follows emitted instructions during compilation, stopping on selection. */
function InstructionRack({ top, scan, executing }: { top: number; scan: number | undefined; executing: boolean }) {
  const carriage = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = carriage.current;
    if (g && scan !== undefined) {
      g.position.y += (scan - g.position.y) * (stageBridge.motionReduced() ? 1 : 1 - Math.exp(-19 * dt));
    }
  });
  return (
    <group position={[ASM_X, 0, ASM_Z]}>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * POST_X, (top + 1) / 2, -0.06]}>
          <cylinderGeometry args={[0.055, 0.055, top - 0.45, 12]} />
          <meshStandardMaterial color={COLORS.ink2} metalness={0.86} roughness={0.25} />
        </mesh>
      ))}
      <mesh position={[0, top + 0.25, -0.1]}>
        <boxGeometry args={[ASM_W + 0.33, 0.16, 0.43]} />
        <meshStandardMaterial color={COLORS.ink3} metalness={0.67} roughness={0.38} />
      </mesh>
      <group ref={carriage} visible={scan !== undefined}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * POST_X, 0, -0.06]}>
            <cylinderGeometry args={[0.095, 0.095, 0.27, 12]} />
            <meshStandardMaterial color={COLORS.ink} metalness={0.8} roughness={0.23} />
          </mesh>
        ))}
        <mesh position={[0, -0.14, 0.18]}>
          <boxGeometry args={[ASM_W + 0.26, 0.038, 0.09]} />
          <meshBasicMaterial color={executing ? COLORS.green : COLORS.gold} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

export function PipelineScene({ state, dispatch, quality, phase, grade, options, autoPlaying }: LevelViewProps<CompilerState, CompilerAction> & { options: PipelineSceneOptions }) {
  const view = useMemo(() => linkedView(state), [state.compiled, state.selection, state.source]);
  const fallbackLine = focusLineOf(state.source, options.focusPattern);
  const execId = execNodeId(state);
  // With nothing selected, the stage follows the statement the CPU is running.
  const focusId = view.primaryNodeId ?? (state.machine && !state.machine.halted ? execId : null);
  const root = useMemo(() => focusRootFor(state.compiled, state.source, focusId, fallbackLine), [state.compiled, state.source, focusId, fallbackLine]);
  const storeLine = state.selection?.kind === 'pixel' ? view.asmLines[0] : undefined;
  const layout = useMemo(() => buildPipelineLayout(state.compiled, root, {
    treeTop: options.screen ? 3.9 : undefined,
    treeX: options.frames ? [-2.1, TREE_RIGHT + 0.1] : undefined,
    storeLine,
  }), [state.compiled, root, options.screen, options.frames, storeLine]);
  const t = useReplayClock(state.compileTick, BUILD_END);
  const m = state.machine;

  const execLine = execAsmLine(state);
  const asmHot = new Set(view.asmLines);
  const posOf = new Map(layout.nodes.map((n) => [n.node.nodeId, n.position]));
  const tokenPos = new Map(layout.tokens.map((tk) => [tk.token.span.start, tk.position]));

  const nodeAppear = (depth: number) => nodeAppearAt(layout.maxDepth, depth);
  const depthOf = new Map(layout.nodes.map((n) => [n.node.nodeId, n.depth]));
  const growth = useMemo(() => growthPulses(layout), [layout]);
  const pass = useMemo(() => passPulses(layout), [layout]);
  const wafers = useWaferKit();
  const beltActive = t < layout.tokens.length * 0.05 + 0.5;

  // Level-specific pass show: the value climbs the tree in evaluation order and pours into the CPU.
  const passed = phase === 'result' && Boolean(grade?.passed);
  const [passKey, setPassKey] = useState(0);
  const [ringKey, setRingKey] = useState(0);
  const passEnd = pass.arrive + 1;
  const passT = useReplayClock(passKey, passEnd);
  /** 0..1 gold afterglow of a node in the pass show, lit in evaluation order. */
  const passGlow = (id: string) => {
    const at = pass.litAt.get(id);
    if (at === undefined || passT >= passEnd || passT < at) return 0;
    return Math.max(0, 1 - (passT - at) / 1.1);
  };
  useEffect(() => {
    if (!passed) return;
    // Repeats calmly while the result is up, so it is still there after the payoff card closes.
    const timers: number[] = [];
    const reduced = stageBridge.motionReduced();
    const play = () => {
      setPassKey((k) => k + 1);
      if (!reduced) timers.push(window.setTimeout(() => setRingKey((k) => k + 1), pass.arrive * 1000));
    };
    play();
    const loop = reduced ? 0 : window.setInterval(play, (pass.arrive + PASS_REST) * 1000);
    return () => {
      window.clearInterval(loop);
      timers.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passed]);

  // Click a tree node: select it, and glide the camera to it once the stage has re-laid itself out.
  const pendingFocus = useRef<{ id: string; at: V3 | null } | null>(null);
  const focusNode = (id: string) => {
    const at = posOf.get(id) ?? null;
    if (at) useStageCamera.getState().focusPoint(at, NODE_FOCUS_DIST);
    pendingFocus.current = { id, at };
  };
  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const now = layout.nodes.find((x) => x.node.nodeId === pending.id)?.position;
    const moved = now && (!pending.at || Math.abs(now[0] - pending.at[0]) + Math.abs(now[1] - pending.at[1]) > 0.01);
    if (now && moved) useStageCamera.getState().focusPoint(now, NODE_FOCUS_DIST);
  }, [layout, state.selection]);
  const asmAppear = (i: number) => 2.4 + i * 0.06;
  const lastAsmY = layout.asm.length > 0 ? layout.asm[layout.asm.length - 1].position[1] : CPU_POS[1] + 1.2;
  const feeding = (t > 3.1 && t < BUILD_END) || state.playing;
  const scan = t < BUILD_END && !stageBridge.motionReduced()
    ? layout.asm.filter((_, i) => t >= asmAppear(i)).at(-1)
    : layout.asm.find((a) => asmHot.has(a.line)) ?? layout.asm.find((a) => a.line === execLine);
  const out = m?.outNum ?? [];
  const status = !state.compiled.ok
    ? `编译失败 ${state.compiled.diagnostics.length} 处`
    : !m
      ? `已编译 ${state.compiled.assembled?.instructions.length ?? 0} 条指令`
      : m.fault
        ? m.fault.code
        : m.halted
          ? `停机，执行 ${m.instructionCount} 条`
          : `PC ${formatHex12(m.pc)}`;

  return (
    <group>
      <DieFloor size={34} color={ACCENT} />

      {/* token conveyor belt */}
      <ConveyorBelt x0={BELT_X[0] - 0.55} x1={BELT_X[1] + 0.55} z={BELT_Z} active={beltActive} />
      <ChipBlock position={[BELT_X[0] - 0.8, 0.3, BELT_Z]} size={[0.7, 0.6, 0.8]} color={ACCENT} glow={t < 1 ? 0.9 : 0.25} />
      <Label position={[BELT_X[0] - 0.8, 0.9, BELT_Z]} tone="dim" size="sm">
        源码
      </Label>
      {layout.tokens.map((tk, i) => {
        const p = ease(clamp01((t - i * 0.05) / 0.45));
        if (p <= 0) return null;
        const hot = view.tokenIds.has(tk.token.id);
        const x = BELT_X[0] - 0.8 + (tk.position[0] - (BELT_X[0] - 0.8)) * p;
        const pos: V3 = [x, WAFER_CENTRE_Y + (hot ? 0.17 : 0), tk.position[2]];
        return (
          <group key={tk.token.id}>
            {hot && <mesh position={[x, WAFER_CENTRE_Y - 0.11, tk.position[2]]}>
              <cylinderGeometry args={[0.11, 0.13, 0.24, 10]} />
              <meshStandardMaterial color={COLORS.gold} metalness={0.81} roughness={0.27} />
            </mesh>}
            <TokenWafer
              kit={wafers}
              position={pos}
              text={tk.token.value}
              color={tokenColor(tk.token.kind)}
              hot={hot}
              onClick={(e) => {
                e.stopPropagation();
                dispatch({ type: 'select', selection: { kind: 'line', line: tk.token.span.line } });
              }}
            />
            <Label position={[pos[0], pos[1] + 0.36, pos[2] - 0.08]} tone={hot ? 'gold' : 'default'} size="sm" className="mc-token-label">
              {tk.token.value}
            </Label>
          </group>
        );
      })}
      {layout.root ? (
        <Label position={[(BELT_X[0] + BELT_X[1]) / 2, 0.02, BELT_Z + 0.6]} tone="dim" size="sm">
          词法：第 {layout.root.span.line} 行切成 {layout.tokens.length} 个单词
        </Label>
      ) : null}

      {/* AST tree growing upward from the belt */}
      {layout.nodes.map((n) => {
        if (!n.parentId) return null;
        const a = posOf.get(n.parentId);
        if (!a || t < nodeAppear(depthOf.get(n.parentId) ?? 0)) return null;
        const hot = view.nodeIds.has(n.node.nodeId);
        return <GlowLine key={`e-${n.node.nodeId}`} points={[a, n.position]} color={hot ? COLORS.gold : ACCENT} width={hot ? 2.4 : 1.4} intensity={hot ? 1 : 0.35} opacity={hot ? 1 : 0.7} />;
      })}
      {layout.nodes.map((n) => {
        if (n.node.kind !== 'IdentExpr' && n.node.kind !== 'IntLiteral') return null;
        const tp = tokenPos.get(n.node.span.start);
        if (!tp || t < nodeAppear(n.depth)) return null;
        return <GlowLine key={`l-${n.node.nodeId}`} points={[n.position, [tp[0], tp[1] + 0.12, tp[2]]]} color={COLORS.ink3} width={1} dashed intensity={0.2} opacity={0.5} />;
      })}
      {layout.nodes.map((n) => {
        const s = ease(clamp01((t - nodeAppear(n.depth)) / 0.35));
        if (s <= 0) return null;
        const id = n.node.nodeId;
        const primary = view.primaryNodeId === id;
        const hot = view.nodeIds.has(id);
        const exec = execId === id;
        const won = passGlow(id);
        const base = primary ? COLORS.gold : exec ? COLORS.green : hot ? lerpColor(nodeColor(n.node), COLORS.gold, 0.45) : nodeColor(n.node);
        const color = won > 0 ? lerpColor(base, COLORS.gold, won) : base;
        const leaf = n.node.kind === 'IdentExpr' || n.node.kind === 'IntLiteral';
        const w = leaf ? 0.56 : 0.78;
        const flash = Math.max(0, 1 - (t - nodeAppear(n.depth)) / 0.7);
        return (
          <group key={id} position={[...n.position]} scale={[s, s, s]}>
            <ChipBlock
              position={[0, 0, 0]}
              size={[w, 0.34, 0.5]}
              color={color}
              glow={Math.min(1, (primary ? 1 : exec ? 0.9 : hot ? 0.6 : 0.2) + Math.max(flash, won) * 0.8)}
              onClick={(e) => {
                e.stopPropagation();
                dispatch({ type: 'select', selection: { kind: 'node', nodeId: id } });
                focusNode(id);
              }}
            />
            {s > 0.6 ? (
              <Label position={[0, 0.36, 0.1]} tone={primary ? 'gold' : exec ? 'green' : hot ? 'cyan' : 'default'} size="sm" className="mc-node-label">
                <b>{n.text}</b>
                {leaf ? null : <span className="mc-node-kind">{n.kind}</span>}
                {n.hidden > 0 ? <span className="mc-node-kind">+{n.hidden}</span> : null}
              </Label>
            ) : null}
          </group>
        );
      })}

      <EdgePulses segs={growth} trigger={state.compileTick} colors={GROW_COLORS} size={0.08} trail={quality === 'low' ? 1 : 3} />
      <EdgePulses segs={pass.pulses} trigger={passKey} colors={PASS_COLORS} size={0.12} trail={quality === 'low' ? 1 : 3} />
      {ringKey > 0 ? <PulseRing position={[CPU_POS[0], 0.06, CPU_POS[2]]} color={COLORS.gold} radius={2.2} trigger={ringKey} /> : null}

      {/* light beams: AST node → the instructions it produced */}
      {layout.beams.map((b) => {
        const node = layout.nodes.find((n) => n.node.nodeId === b.nodeId);
        if (!node || t < Math.max(nodeAppear(node.depth), 2.6)) return null;
        const hot = view.primaryNodeId === b.nodeId;
        const leaf = node.node.kind === 'IdentExpr' || node.node.kind === 'IntLiteral';
        if (!hot && (leaf || (view.primaryNodeId !== null && !view.nodeIds.has(b.nodeId)))) return null;
        const mid: V3 = [(b.from[0] + b.to[0]) / 2 + 0.6, Math.max(b.from[1], b.to[1]) + 0.3, (b.from[2] + b.to[2]) / 2];
        return (
          <GlowLine
            key={`b-${b.nodeId}`}
            points={[b.from, mid, b.to]}
            color={hot ? COLORS.gold : COLORS.violet}
            width={hot ? 2.6 : 1}
            intensity={hot ? 1.2 : 0.3}
            opacity={hot ? 1 : quality === 'low' ? 0.35 : 0.45}
          />
        );
      })}

      {/* assembly column */}
      {layout.asm.length > 0 && <InstructionRack top={layout.asm[0].position[1]} scan={scan?.position[1]} executing={scan !== undefined && scan.line === execLine} />}
      {layout.asm.map((a, i) => {
        if (t < asmAppear(i)) return null;
        const hot = asmHot.has(a.line);
        const exec = execLine === a.line;
        return (
          <group key={`a-${a.line}`}>
            <ChipBlock
              position={a.position}
              size={[ASM_W, 0.26, 0.3]}
              color={exec ? COLORS.green : hot ? COLORS.gold : ACCENT}
              glow={exec ? 1 : hot ? 0.8 : 0.15}
              onClick={(e) => {
                e.stopPropagation();
                dispatch({ type: 'select', selection: selectionForAsmLine(state.compiled, a.line) });
              }}
            />
            <Label position={[a.position[0], a.position[1], a.position[2] + 0.2]} tone={exec ? 'green' : hot ? 'gold' : 'default'} size="sm" className="mc-asm-label">
              {a.text}
            </Label>
          </group>
        );
      })}
      {layout.asmHidden > 0 && t >= asmAppear(layout.asm.length) ? (
        <Label position={[ASM_X, lastAsmY - ASM_STEP, ASM_Z + 0.2]} tone="dim" size="sm" className="mc-asm-label">
          略去 {layout.asmHidden} 条
        </Label>
      ) : null}
      {layout.asm.length > 0 ? (
        <FlowPath
          points={[
            [ASM_X, lastAsmY - (layout.asmHidden > 0 ? ASM_STEP + 0.15 : 0.15), ASM_Z],
            [ASM_X, CPU_POS[1] + 0.42, ASM_Z],
          ]}
          color={COLORS.cyan}
          active={feeding}
          radius={0.05}
          speed={1.8}
          packets={feeding ? 3 : 0}
        />
      ) : null}

      {/* the real CS-RISC-16 machine */}
      <ChipBlock position={CPU_POS} size={[ASM_W, 0.7, 1.1]} color={m?.fault ? COLORS.coral : m?.halted ? COLORS.green : COLORS.world.cpu} glow={state.playing || feeding ? 0.9 : 0.35} />
      <Label position={[CPU_POS[0], CPU_POS[1] + 0.02, CPU_POS[2] + 0.62]} tone={m?.fault ? 'coral' : 'accent'} size="sm">
        CPU {status}
      </Label>
      <Label position={[CPU_POS[0] - 0.2, CPU_POS[1] - 0.3, CPU_POS[2] + 1.4]} tone={out.length > 0 ? 'gold' : 'dim'} size="lg">
        OUT {out.length > 0 ? out.slice(-8).map((v) => toI16(v)).join('  ') : '—'}
      </Label>
      {m?.halted && !m.fault ? <PulseRing position={[CPU_POS[0], 0.05, CPU_POS[2]]} color={COLORS.green} radius={1.6} trigger={state.tick} /> : null}

      {options.frames ? <FrameTower state={state} /> : null}
      {options.screen ? <Screen fb={m?.framebuffer ?? null}
        storeAt={layout.asm.find(a => a.line === storeLine)?.position}
        pixel={state.selection?.kind === 'pixel' ? state.selection.index : undefined}
        onPick={state.levelId === 'C06' && !autoPlaying ? index => dispatch({ type: 'select', selection: { kind: 'pixel', index } }) : undefined} /> : null}
    </group>
  );
}
