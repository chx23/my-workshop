import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useJourney } from '../../../../platform/journey.ts';
import { carriedAs, carriedInto } from '../../../../platform/relics.ts';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { MEM_MAP, PALETTE_16 } from '../../../cpu/engine/isa.ts';
import { findMostSpecificSourceMapForAddr } from '../../engine/pipeline.ts';
import { buildC06TargetFramebuffer } from '../../levels/compilerLevels.ts';
import { lineOfOffset, lineStarts, type CompilerAction, type CompilerState } from '../../levels/compilerRuntime.ts';
import { passport, reprint, tracePixels, type PrintRun } from '../pressPlan.ts';
import { stripText } from '../pipelineLayout.ts';
import { listProgram } from '../sortPlan.ts';
import { visitsAt } from '../trackPlan.ts';
import { Bell, Bet, Board, Desk, Fault, Hand, Opening, Pieces, SetLine, hex3, useGalley, type Piece } from './bench.tsx';
import { BOARD_Y, BOARD_Z, LEAN, SHEET, sheetSpot } from './layout.ts';
import { HungTree } from './HungTree.tsx';
import { INK, Printed, Tag, type Socket } from './parts.tsx';

const PIECES: readonly Piece[] = [
  { label: '下边', text: 'pixel(i, 15, 3);', width: 0.9, at: [-3.2, -0.34], ui: true },
  { label: '左边', text: 'pixel(0, i, 3);', width: 0.9, at: [-2.2, -0.34], ui: true },
  { label: '右边', text: 'pixel(15, i, 3);', width: 0.9, at: [-1.2, -0.34], ui: true },
  { label: '两条对角线', text: 'if (i > 0 && i < 15) {\n  pixel(i, i, 5);\n  pixel(15 - i, i, 5);\n}', width: 1.75, at: [0.22, -0.34], ui: true },
  { label: '中心四点', text: 'pixel(7, 7, 4);\npixel(8, 7, 4);\npixel(7, 8, 4);\npixel(8, 8, 4);', width: 1.5, at: [-2.9, 0.3], ui: true },
];

const N = MEM_MAP.FB_WIDTH;
const { cell: CELL, x: BED_X, y: BED_Y } = SHEET;
const HOOK = 0.36;
const LIST = { x: 1.37, width: 3.72, indent: 0.2 } as const;
const STEP = 0.5;
const TARGET = buildC06TargetFramebuffer();

/** A press that puts down one square of ink for every `STR` the program sends to the screen. */
export function PrintBed({ state, dispatch, live, grade, closing }: { state: CompilerState; dispatch: (a: CompilerAction) => void; live: boolean; grade: GradeResult | null; closing: boolean }) {
  const { compiled, source, machine, selection } = state;
  const run = useMemo(() => tracePixels(compiled), [compiled]);
  const listing = useMemo(() => listProgram(compiled, source), [compiled, source]);
  const reached = machine ? visitsAt(run.strokes, machine.instructionCount) : closing ? run.strokes.length : 0;
  const [settled, setSettled] = useState(true);
  const picked = selection?.kind === 'pixel' ? selection.index : null;
  const done = Boolean(machine?.halted) && settled;
  const next = run.strokes[reached];
  const step = () => dispatch({ type: 'step', count: next ? Math.max(1, next.at - (machine && !machine.halted ? machine.instructionCount : 0)) : 60 });

  // a new stroke goes to the end of the first loop, before its counter moves on
  const loop = listing.rows.find((r) => r.test && r.depth === 0);
  const inLoop = loop ? listing.gaps.filter((g) => g.depth === 1 && g.gap.block.startsWith('main/') && g.gap.offset > loop.span.start && g.gap.offset < loop.span.end) : [];
  const galley = useGalley({ source, dispatch, places: listing.gaps, fallback: inLoop[inLoop.length - 2]?.gap.id ?? null });
  const k = Math.min(0.73, 5.5 / (listing.height * STEP + 0.1));
  const sockets: Socket[] = listing.gaps.map((g) => {
    const y = g.y * STEP * k;
    return { id: g.gap.id, at: [LIST.x + 1.3, BOARD_Y + y * Math.cos(LEAN), BOARD_Z - y * Math.sin(LEAN) + 0.2], radius: 0.6 };
  });
  const store = picked !== null ? machine?.pixelStores[picked] : undefined;
  const from = store ? findMostSpecificSourceMapForAddr(compiled.sourceMap, store.pc)?.sourceSpan.start ?? -1 : -1;
  const distinct = new Set(run.strokes.map((s) => s.pixel)).size;
  const choices = [...new Set([distinct, run.strokes.length, MEM_MAP.FB_PIXELS])].sort((a, b) => a - b).map((value) => ({ value, text: String(value) }));

  return (
    <group userData={{ station: true }}>
      <Board />
      <group position={[0, BOARD_Y, BOARD_Z]} rotation={[-LEAN, 0, 0]}>
        <Sheet run={run} reached={reached} picked={picked} framed={closing} onSettled={setSettled} onPick={live || closing ? (index) => dispatch({ type: 'select', selection: { kind: 'pixel', index } }) : undefined} />
        {closing ? (
          <Papers state={state} />
        ) : (
          <group position={[LIST.x, 0.12, 0]} scale={k}>
            {listing.rows.map((r) => {
              const w = LIST.width - r.depth * LIST.indent;
              return (
                <SetLine
                  key={r.id}
                  at={[r.depth * LIST.indent + w / 2, r.y * STEP, 0.04]}
                  span={r.span}
                  text={r.text}
                  width={w}
                  test={r.test}
                  hot={(from >= r.span.start && from < r.span.end) || (selection?.kind === 'node' && selection.nodeId === r.nodeId)}
                  live={live}
                  galley={galley}
                  sockets={sockets}
                  onPick={() => dispatch({ type: 'select', selection: { kind: 'node', nodeId: r.nodeId } })}
                />
              );
            })}
            {live
              ? listing.gaps.map((g) => {
                  const lit = galley.over === g.gap.id;
                  const main = g.gap === galley.spare;
                  const w = LIST.width - g.depth * LIST.indent;
                  return lit || galley.holding || main ? <Opening key={g.gap.id} position={[g.depth * LIST.indent + w / 2, g.y * STEP, 0.08]} width={w} lit={lit} main={main} /> : null;
                })
              : null}
          </group>
        )}
        <OldPicture closing={closing} />
        {closing ? null : store ? (
          <Trace x={0.95} pixel={picked!} color={store.after} pc={store.pc} state={state} from={from} />
        ) : picked !== null ? (
          <Tag text="这一格没有印过，还是底色" width={3.1} height={0.42} size={0.28} position={[0.95, -6.1, 0.1]} />
        ) : run.strokes.length ? (
          <Bet
            inline
            position={[1.12, -6.1, 0.1]}
            question="猜：要印几下？"
            answer={done ? `印了 ${run.strokes.length} 下，点一格看看` : null}
            verdict={null}
            choices={choices}
            guess={state.guess}
            live={live && compiled.ok}
            keyWidth={0.72}
            onGuess={(value) => dispatch({ type: 'guess', value })}
          />
        ) : null}
      </group>
      <Bell grade={grade} position={[3.72, 2.45, 1.2]} />
      {!compiled.ok ? <Fault text={compiled.diagnostics[0].message} /> : null}
      <Desk>
        {closing ? null : (
          <>
            <Pieces pieces={PIECES} galley={galley} sockets={sockets} live={live} />
            <Printed text="放进环里，每转一圈印一次" height={0.27} color="#d8cfba" position={[0.18, 0.05, 0.3]} rotation={[-Math.PI / 2, 0, 0]} />
          </>
        )}
        <Hand live={live && compiled.ok} done={Boolean(machine?.halted)} onStep={step} onRun={() => dispatch({ type: machine?.halted ? 'resetMachine' : 'run' })} />
      </Desk>
    </group>
  );
}

/* ---------------- the sheet ---------------- */

const tile = blockGeometry(CELL * 0.92, CELL * 0.92, 0.07, 0.015);
const ink = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
const PAPER = new THREE.Color('#a3977d');
const INKS = PALETTE_16.map((c) => new THREE.Color(c).multiplyScalar(0.92));
/** Where ink belongs the bed is engraved, so the plan can be read before anything is printed. */
const PLAN = TARGET.map((c) => (c ? PAPER.clone().lerp(new THREE.Color(PALETTE_16[c]), 0.3) : PAPER));

function Sheet({ run, reached, picked, framed, onSettled, onPick }: { run: PrintRun; reached: number; picked: number | null; framed: boolean; onSettled: (v: boolean) => void; onPick?: (pixel: number) => void }) {
  const tiles = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.Group>(null);
  const shown = useRef(0);
  const clock = useRef(0);
  const press = useRef(1);
  const hung = useRef<THREE.Group>(null);
  const sway = useRef(9);
  const quiet = useRef(true);
  const [hover, setHover] = useState<number | null>(null);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const lay = (i: number, inked: boolean) => {
    const [x, y] = sheetSpot(i);
    tiles.current!.setMatrixAt(i, m.makeTranslation(x, y, inked ? 0.05 : 0));
  };
  const paint = (upTo: number) => {
    const mesh = tiles.current!;
    if (upTo < shown.current) {
      for (let i = 0; i < N * N; i += 1) {
        mesh.setColorAt(i, PLAN[i]);
        lay(i, false);
      }
      shown.current = 0;
    }
    for (let i = shown.current; i < upTo; i += 1) {
      const s = run.strokes[i];
      mesh.setColorAt(s.pixel, s.color ? INKS[s.color] : PAPER);
      lay(s.pixel, s.color > 0);
    }
    shown.current = upTo;
    mesh.instanceColor!.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => {
    shown.current = Infinity;
    clock.current = 0;
    paint(0);
    tiles.current!.computeBoundingSphere();
    // a different program starts on a clean sheet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  useEffect(() => {
    if (reached < clock.current) clock.current = reached;
    const still = stageBridge.motionReduced() || clock.current >= reached;
    quiet.current = still;
    onSettled(still);
  }, [reached, run, onSettled]);
  // the finished sheet is hung on a nail and swings a little before it hangs still
  useEffect(() => {
    if (framed && !stageBridge.motionReduced()) sway.current = 0;
  }, [framed]);
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    const left = reached - clock.current;
    if (stageBridge.motionReduced()) clock.current = reached;
    else if (left > 0) clock.current = Math.min(reached, clock.current + step * Math.max(9, Math.min(60, left * 0.9)));
    const now = Math.floor(clock.current + 1e-6);
    if (now !== shown.current) {
      paint(now);
      press.current = 0;
      if (!stageBridge.motionReduced()) sfx('pixel', { gain: 0.3 });
    }
    if (!quiet.current && clock.current >= reached) {
      quiet.current = true;
      onSettled(true);
    }
    press.current = Math.min(1, press.current + step * 6);
    const last = run.strokes[Math.max(0, now - 1)];
    const [x, y] = now && last && !(framed && now >= reached) ? sheetSpot(last.pixel) : [BED_X + 2.86, BED_Y + 2.75];
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-22 * step);
    head.current!.position.x += (x - head.current!.position.x) * k;
    head.current!.position.y += (y - head.current!.position.y) * k;
    head.current!.position.z = 0.24 + press.current * 0.3;
    head.current!.visible = !(framed && now >= reached);
    sway.current += step;
    hung.current!.rotation.z = Math.sin(sway.current * 3.2) * 0.028 * Math.exp(-sway.current * 0.9);
  });
  const over = hover !== null ? sheetSpot(hover) : null;
  const mark = picked !== null ? sheetSpot(picked) : null;
  const size = N * CELL + 0.2;
  return (
    <group ref={hung} position={[BED_X, HOOK, 0]}>
      <group position={[-BED_X, -HOOK, 0]}>
      <Block mat={framed ? 'brass' : 'iron'} tint={framed ? undefined : '#3a4341'} size={[size + 0.26, size + 0.26, 0.16]} position={[BED_X, BED_Y, -0.14]} bevel={0.05} />
      <Block mat="blackSteel" tint="#171b1a" size={[size, size, 0.1]} position={[BED_X, BED_Y, -0.09]} cast={false} />
      <instancedMesh
        ref={tiles}
        args={[tile, ink, N * N]}
        receiveShadow
        onPointerMove={onPick ? (e: ThreeEvent<PointerEvent>) => (e.stopPropagation(), setHover(e.instanceId ?? null)) : undefined}
        onPointerOut={() => setHover(null)}
        onClick={onPick ? (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 6 || e.instanceId === undefined) return;
          sfx('press', { gain: 0.5 });
          onPick(e.instanceId);
        } : undefined}
      />
      {over ? <Corner x={over[0]} y={over[1]} dim /> : null}
      {mark ? <Corner x={mark[0]} y={mark[1]} /> : null}
      <group ref={head} position={[BED_X + 2.86, BED_Y + 2.75, 0.5]}>
        <Block mat="iron" tint="#59635f" size={[CELL * 1.05, CELL * 1.05, 0.2]} bevel={0.03} />
        <mesh position={[0, 0, 0.32]} rotation={[Math.PI / 2, 0, 0]} material={material('brass')} castShadow>
          <cylinderGeometry args={[0.055, 0.075, 0.5, 18]} />
        </mesh>
      </group>
      </group>
      {framed ? (
        <>
          <mesh position={[0, 0, -0.02]} rotation={[Math.PI / 2, 0, 0]} material={material('brass')}>
            <cylinderGeometry args={[0.07, 0.07, 0.24, 18]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.62, -0.16, -0.06]} rotation={[0, 0, s * 1.32]} material={material('brass')}>
              <cylinderGeometry args={[0.018, 0.018, 1.28, 8]} />
            </mesh>
          ))}
        </>
      ) : null}
    </group>
  );
}
const cornerLit = new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false });
const cornerDim = new THREE.MeshBasicMaterial({ color: '#8d7c52', toneMapped: false });
/** Four thin bars round one square. */
function Corner({ x, y, dim = false }: { x: number; y: number; dim?: boolean }) {
  const h = CELL / 2 + 0.02;
  return (
    <group position={[x, y, 0.11]}>
      {([[0, h, 1], [0, -h, 1], [h, 0, 0], [-h, 0, 0]] as const).map(([dx, dy, flat], i) => (
        <mesh key={i} position={[dx, dy, 0]} material={dim ? cornerDim : cornerLit} raycast={() => null}>
          <boxGeometry args={flat ? [CELL + 0.08, 0.04, 0.03] : [0.04, CELL + 0.08, 0.03]} />
        </mesh>
      ))}
    </group>
  );
}

/** Where a square of ink came from: its place in memory, the instruction, the line of source. */
function Trace({ x, pixel, color, pc, state, from }: { x: number; pixel: number; color: number; pc: number; state: CompilerState; from: number }) {
  const { compiled, source } = state;
  const line = compiled.assembled?.addrToLine[pc];
  const asm = line ? stripText(compiled.assembly.split('\n')[line - 1] ?? '') : '';
  const at = from >= 0 ? lineOfOffset(lineStarts(source), from) : 0;
  const text = at ? source.split('\n')[at - 1].trim().replace(/\s*\/\/.*$/, '') : '';
  const px = pixel % N;
  const py = Math.floor(pixel / N);
  const rows = [`F00 + ${py} × 16 + ${px} = ${hex3(MEM_MAP.FB_START + pixel)}`, `${hex3(pc)}  ${asm}  写入 ${color}`, `第 ${at} 行  ${text.length > 24 ? `${text.slice(0, 23)}…` : text}`];
  return (
    <group position={[x, -6.05, 0.1]}>
      <Block mat="paper" tint="#d8ccb0" size={[4.2, 1.16, 0.04]} />
      {rows.map((r, i) => (
        <Printed key={i} mono={i < 2} align="left" text={r} height={0.32} weight={700} color={i === 1 ? '#8c4a22' : INK} position={[-2.0, 0.36 - i * 0.36, 0.03]} />
      ))}
    </group>
  );
}

/* ---------------- pictures on the wall ---------------- */

export function Picture({ width, height, pixels, size, position, label }: { width: number; height: number; pixels: readonly number[]; size: number; position: V3; label: string }) {
  const h = (size * height) / width;
  return (
    <group position={[...position]}>
      <Block mat="walnut" tint="#6b4a33" size={[size + 0.18, h + 0.18, 0.1]} position={[0, 0, -0.04]} bevel={0.04} />
      <Painting
        lit
        width={size}
        height={h}
        px={160}
        position={[0, 0, 0.02]}
        deps={[pixels, width, height]}
        draw={(c, w, hh) => {
          c.fillStyle = PALETTE_16[0];
          c.fillRect(0, 0, w, hh);
          const s = w / width;
          pixels.forEach((p, i) => {
            if (!p) return;
            c.fillStyle = PALETTE_16[p];
            c.fillRect((i % width) * s + 1, Math.floor(i / width) * s + 1, s - 2, s - 2);
          });
        }}
      />
      <Printed text={label} height={0.28} color="#e6d6b4" position={[0, -h / 2 - 0.24, 0]} />
    </group>
  );
}

/** The drawing of the last world, once set by hand in assembly; in the end a function prints it again. */
function OldPicture({ closing }: { closing: boolean }) {
  const journey = useJourney((s) => s.journey);
  const carried = useMemo(() => carriedInto('C01', journey), [journey]);
  const old = useMemo(() => carriedAs(carried, 'drawing'), [carried]);
  const again = useMemo(() => (closing && old ? reprint(old.width, old.height, old.pixels) : null), [closing, old]);
  if (!old) return null;
  return (
    <group>
      <Picture {...old} size={0.98} position={[-3.42, -6.12, 0.06]} label={carried?.own ? '手写的汇编' : '示例：手写的汇编'} />
      {again ? (
        <>
          <Picture width={old.width} height={old.height} pixels={again.pixels} size={0.98} position={[-1.5, -6.12, 0.06]} label="函数 row 印的" />
          <Tag text={`Mini-C ${again.lines} 行，编出 ${again.instructions} 条指令`} width={3.5} height={0.42} size={0.29} position={[1.05, -5.95, 0.02]} />
          <Printed text="同一张画，不用再一格一格算地址" height={0.27} color="#d8cfba" position={[1.05, -6.45, 0.02]} />
        </>
      ) : null}
    </group>
  );
}

/** What the picture went through on its way from the source to the sheet. */
function Papers({ state }: { state: CompilerState }) {
  const way = useMemo(() => passport(state.compiled, state.source), [state.compiled, state.source]);
  const run = useMemo(() => tracePixels(state.compiled), [state.compiled]);
  if (!way) return null;
  const rows = [`源码 ${way.lines} 行`, `语法树 ${way.nodes} 个结点`, `机器指令 ${way.instructions} 条`, `执行 ${run.steps} 条，印 ${run.strokes.length} 下`];
  return (
    <group position={[2.84, 0, 0]}>
      <Printed mono text={way.expr} height={Math.min(0.32, 2.3 / (way.expr.length * 0.445))} weight={700} color="#f0e2c2" position={[0, 0.02, 0]} />
      <HungTree tree={way.tree} position={[0, -0.55, 0]} width={1.95} height={1.8} scale={0.8} />
      {rows.map((r, i) => (
        <group key={r} position={[0, -3.0 - i * 0.52, 0]}>
          <Block mat="paper" tint="#d8ccb0" size={[2.4, 0.44, 0.04]} />
          <Printed text={r} height={0.29} weight={700} color={INK} position={[0, 0, 0.026]} />
        </group>
      ))}
    </group>
  );
}
