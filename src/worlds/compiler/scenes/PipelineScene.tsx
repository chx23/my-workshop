import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { ChipBlock, COLORS, DieFloor, FlowPath, GlowLine, InstancedCells, Label, PulseRing, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { MEM_MAP, PALETTE_16, formatHex12, toI16 } from '../../cpu/engine/isa.ts';
import type { AstNode } from '../engine/parser.ts';
import { findMostSpecificSourceMapForAddr } from '../engine/pipeline.ts';
import { execAsmLine, linkedView, selectionForAsmLine, type CompilerAction, type CompilerState } from '../levels/compilerRuntime.ts';
import { ASM_STEP, ASM_X, ASM_Z, BELT_X, BELT_Z, CPU_POS, buildPipelineLayout, focusRootFor, type V3 } from './pipelineLayout.ts';

export interface PipelineSceneOptions {
  /** Source line pattern the stage focuses on before the player selects anything. */
  readonly focusPattern: string;
  /** Show the live call-frame tower next to the CPU (C04 / C05). */
  readonly frames?: boolean;
  /** Show the 16×16 LED screen (C06 / sandbox). */
  readonly screen?: boolean;
}

const BUILD_END = 4.4;
const ACCENT = COLORS.world.compiler;

const ease = (p: number) => 1 - (1 - p) ** 3;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Seconds since the last explicit compile; stays at BUILD_END when idle or with reduced motion. */
function useBuildClock(trigger: number): number {
  const [t, setT] = useState(BUILD_END);
  const start = useRef<number | null>(null);
  const first = useRef(true);
  const last = useRef(0);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (prefersReducedMotion()) return;
    start.current = performance.now();
    last.current = 0;
    setT(0);
  }, [trigger]);
  useFrame(() => {
    if (start.current === null) return;
    const e = (performance.now() - start.current) / 1000;
    if (e >= BUILD_END) {
      start.current = null;
      setT(BUILD_END);
    } else if (e - last.current > 1 / 30) {
      last.current = e;
      setT(e);
    }
  });
  return t;
}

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

function focusLineOf(source: string, pattern: string): number {
  const idx = source.split('\n').findIndex((l) => l.includes(pattern));
  return idx >= 0 ? idx + 1 : 1;
}

function Screen({ fb }: { fb: Uint8Array | null }) {
  const cell = 0.15;
  const origin: V3 = [-2.3, 4.25, -3.2];
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let i = 0; i < MEM_MAP.FB_PIXELS; i += 1) {
      const v = fb ? fb[i] : 0;
      out.push({ position: [origin[0] + (i % 16) * cell, origin[1] + (15 - Math.floor(i / 16)) * cell, origin[2]], scale: [1, 1, 0.3], color: v === 0 ? '#1b1f48' : PALETTE_16[v] });
    }
    return out;
  }, [fb]);
  return (
    <group>
      <ChipBlock position={[origin[0] + 7.5 * cell, origin[1] + 7.5 * cell, origin[2] - 0.1]} size={[16 * cell + 0.24, 16 * cell + 0.24, 0.08]} color={COLORS.oxide} />
      <InstancedCells cells={cells} size={cell * 0.86} emissive={1.1} />
      <Label position={[origin[0] + 7.5 * cell, origin[1] - 0.3, origin[2]]} tone="dim" size="sm">
        显存 16×16
      </Label>
    </group>
  );
}

function FrameTower({ state }: { state: CompilerState }) {
  const frames = state.machine?.callFrames ?? [];
  const shown = frames.slice(-6);
  const base: V3 = [ASM_X + 0.1, 0.12, 1.25];
  return (
    <group>
      {shown.map((f, i) => {
        const top = i === shown.length - 1;
        const args = f.args.map((a) => toI16(a.value)).join(', ');
        return (
          <group key={`${f.index}-${f.fp}`}>
            <ChipBlock position={[base[0], base[1] + 0.18 + i * 0.36, base[2]]} size={[1.6, 0.3, 0.5]} color={top ? COLORS.gold : COLORS.world.cpu} glow={top ? 0.9 : 0.3} />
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

export function PipelineScene({ state, dispatch, quality, options }: LevelViewProps<CompilerState, CompilerAction> & { options: PipelineSceneOptions }) {
  const view = useMemo(() => linkedView(state), [state.compiled, state.selection, state.source]);
  const fallbackLine = focusLineOf(state.source, options.focusPattern);
  const root = useMemo(() => focusRootFor(state.compiled, state.source, view.primaryNodeId, fallbackLine), [state.compiled, state.source, view.primaryNodeId, fallbackLine]);
  const layout = useMemo(() => buildPipelineLayout(state.compiled, root, { treeTop: options.screen ? 3.9 : undefined }), [state.compiled, root, options.screen]);
  const t = useBuildClock(state.compileTick);
  const m = state.machine;

  const execLine = execAsmLine(state);
  const execNodeId = useMemo(() => {
    if (!m) return null;
    const e = findMostSpecificSourceMapForAddr(state.compiled.sourceMap, m.halted ? (m.fetchedPc ?? m.pc) : m.pc);
    return e?.astNodeId ?? null;
  }, [m, state.compiled.sourceMap]);
  const asmHot = new Set(view.asmLines);
  const posOf = new Map(layout.nodes.map((n) => [n.node.nodeId, n.position]));
  const tokenPos = new Map(layout.tokens.map((tk) => [tk.token.span.start, tk.position]));

  const nodeAppear = (depth: number) => 1.0 + (layout.maxDepth - depth) * (1.1 / Math.max(1, layout.maxDepth));
  const asmAppear = (i: number) => 2.4 + i * 0.06;
  const lastAsmY = layout.asm.length > 0 ? layout.asm[layout.asm.length - 1].position[1] : CPU_POS[1] + 1.2;
  const feeding = (t > 3.1 && t < BUILD_END) || state.playing;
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
      <ChipBlock position={[(BELT_X[0] + BELT_X[1]) / 2, 0.04, BELT_Z]} size={[BELT_X[1] - BELT_X[0] + 1.1, 0.08, 0.62]} color={COLORS.oxide2} />
      <ChipBlock position={[BELT_X[0] - 0.8, 0.3, BELT_Z]} size={[0.7, 0.6, 0.8]} color={ACCENT} glow={t < 1 ? 0.9 : 0.25} />
      <Label position={[BELT_X[0] - 0.8, 0.9, BELT_Z]} tone="dim" size="sm">
        源码
      </Label>
      {layout.tokens.map((tk, i) => {
        const p = ease(clamp01((t - i * 0.05) / 0.45));
        if (p <= 0) return null;
        const hot = view.tokenIds.has(tk.token.id);
        const x = BELT_X[0] - 0.8 + (tk.position[0] - (BELT_X[0] - 0.8)) * p;
        const pos: V3 = [x, tk.position[1], tk.position[2]];
        return (
          <group key={tk.token.id}>
            <ChipBlock
              position={pos}
              size={[0.44, 0.2, 0.4]}
              color={hot ? COLORS.gold : tokenColor(tk.token.kind)}
              glow={hot ? 1 : 0.35}
              onClick={(e) => {
                e.stopPropagation();
                dispatch({ type: 'select', selection: { kind: 'line', line: tk.token.span.line } });
              }}
            />
            <Label position={[pos[0], pos[1] + 0.3, pos[2] + 0.1]} tone={hot ? 'gold' : 'default'} size="sm" className="mc-token-label">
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
        if (!a || t < nodeAppear(n.depth) + 0.2) return null;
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
        const exec = execNodeId === id;
        const color = primary ? COLORS.gold : exec ? COLORS.green : hot ? lerpColor(nodeColor(n.node), COLORS.gold, 0.45) : nodeColor(n.node);
        const leaf = n.node.kind === 'IdentExpr' || n.node.kind === 'IntLiteral';
        const w = leaf ? 0.56 : 0.78;
        return (
          <group key={id} position={[...n.position]} scale={[s, s, s]}>
            <ChipBlock
              position={[0, 0, 0]}
              size={[w, 0.34, 0.5]}
              color={color}
              glow={primary ? 1 : exec ? 0.9 : hot ? 0.6 : 0.2}
              onClick={(e) => {
                e.stopPropagation();
                dispatch({ type: 'select', selection: { kind: 'node', nodeId: id } });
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
      {layout.asm.map((a, i) => {
        if (t < asmAppear(i)) return null;
        const hot = asmHot.has(a.line);
        const exec = execLine === a.line;
        return (
          <group key={`a-${a.line}`}>
            <ChipBlock
              position={a.position}
              size={[1.7, 0.26, 0.3]}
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
        <Label position={[ASM_X, lastAsmY - ASM_STEP, ASM_Z + 0.2]} tone="dim" size="sm">
          还有 {layout.asmHidden} 条
        </Label>
      ) : null}
      {layout.asm.length > 0 ? (
        <FlowPath
          points={[
            [ASM_X, lastAsmY - (layout.asmHidden > 0 ? 0.55 : 0.25), ASM_Z],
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
      <ChipBlock position={CPU_POS} size={[1.7, 0.7, 1.1]} color={m?.fault ? COLORS.coral : m?.halted ? COLORS.green : COLORS.world.cpu} glow={state.playing || feeding ? 0.9 : 0.35} />
      <Label position={[CPU_POS[0], CPU_POS[1] + 0.02, CPU_POS[2] + 0.62]} tone={m?.fault ? 'coral' : 'accent'} size="sm">
        CPU {status}
      </Label>
      <Label position={[CPU_POS[0] - 0.2, CPU_POS[1] - 0.3, CPU_POS[2] + 1.4]} tone={out.length > 0 ? 'gold' : 'dim'} size="lg">
        OUT {out.length > 0 ? out.slice(-8).map((v) => toI16(v)).join('  ') : '—'}
      </Label>
      {m?.halted && !m.fault ? <PulseRing position={[CPU_POS[0], 0.05, CPU_POS[2]]} color={COLORS.green} radius={1.6} trigger={state.tick} /> : null}

      {options.frames ? <FrameTower state={state} /> : null}
      {options.screen ? <Screen fb={m?.framebuffer ?? null} /> : null}
    </group>
  );
}
