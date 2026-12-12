import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, InstancedCells, Label, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { usePatchCable } from '../../../platform/three/useBenchDrag.ts';
import { hex, readNode, unreachable, traverseTrace } from '../engine/linkedList.ts';
import { CAROL, listEvents, MEM_BASE, MEM_SIZE, NODE_ADDRESSES, reduceList, traversalUnlocked, type ListAction, type ListState } from '../levels/listRuntime.ts';
import { arcPoints } from './common.tsx';

/*
 * 32 memory cells laid out on the die like a little RAM chip, 8 per row, addresses running
 * left to right, back to front. List entries are scattered: a name cell and its pointer cell
 * side by side. Every pointer is drawn as a glowing arc to the cell it points at, so the
 * list is literally the path the arcs make. Following the pointers lights the entries in
 * order; an entry no arc reaches any more turns red: it has been lost.
 */

const COLS = 8;
const DX = 1.05;
const DZ = 1.25;
export function cellPos(address: number): V3 {
  const k = address - MEM_BASE;
  return [(k % COLS - (COLS - 1) / 2) * DX, 0, (Math.floor(k / COLS) - 1.5) * DZ];
}
const HEAD: V3 = [-5.6, 0, 1.9];

const NIL: V3 = [-5.85, 0.35, -1.75];
const SOCKETS = [...NODE_ADDRESSES.map(address => {
  const [x, , z] = cellPos(address);
  return { point: [x, 0.35, z] as V3, address };
}), {point: NIL, address: null}];

export function MemoryScene({ state, dispatch, phase, autoPlaying }: LevelViewProps<ListState, ListAction>) {
  const { plug, wire } = usePatchCable<typeof SOCKETS[number]>(!autoPlaying && phase === 'play');
  const cable = (from: V3, address: number | null) => {
    const point: V3 = [from[0], 0.35, from[2]];
    const action = (value: number | null): ListAction => address === null ? { type: 'head', value } : { type: 'write', address, value };
    const selected = wire?.source[0] === point[0] && wire.source[2] === point[2];
    return {
      preview: selected && wire.target ? action(wire.target.address) : null,
      down: (e: import('@react-three/fiber').ThreeEvent<PointerEvent>) => plug(e, point, SOCKETS, 0.65, to => dispatch(action(to.address))),
    };
  };
  const head = cable(HEAD, null);
  const connectors = new Map(NODE_ADDRESSES.map(a => [a, cable(cellPos(a + 1), a + 1)]));
  const preview = head.preview ?? [...connectors.values()].find(conn => conn.preview)?.preview;
  const mem = preview ? reduceList(state, preview).mem : state.mem;
  const unlocked = traversalUnlocked(state);
  const events = listEvents(mem);
  const cursor = unlocked && !preview ? state.cursor : 0;
  const visited = new Set(events.slice(0, cursor).flatMap((e) => (e.kind === 'visit' ? [e.address] : [])));
  const current = cursor > 0 ? events[cursor - 1] : null;
  // Carol starts outside the list (she is waiting to be inserted), so she never counts as lost.
  const lost = new Set(unreachable(mem, NODE_ADDRESSES.filter((a) => a !== CAROL)));
  const cyclic = !traverseTrace(mem).result.ok;
  const nodeCells = new Set(NODE_ADDRESSES.flatMap((a) => [a, a + 1]));
  const empty = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let a = MEM_BASE; a < MEM_BASE + MEM_SIZE; a += 1) {
      if (nodeCells.has(a)) continue;
      const p = cellPos(a);
      out.push({ position: [p[0], 0.08, p[2]], scale: [0.86, 0.12, 0.86], color: COLORS.bit0 });
    }
    return out;
  }, []);
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <ChipBlock position={[0, 0.0, 0]} size={[COLS * DX + 0.4, 0.04, 4 * DZ + 0.4]} color={COLORS.oxide2} />
      <InstancedCells cells={empty} size={1} emissive={0.25} />
      {[0, 8, 16, 24].map((k) => (
        <Label key={k} position={[cellPos(MEM_BASE + k)[0] - 0.85, 0.1, cellPos(MEM_BASE + k)[2]]} size="sm" tone="dim">
          <span className="mono">{hex(MEM_BASE + k)}</span>
        </Label>
      ))}
      {NODE_ADDRESSES.map((a) => {
        const node = readNode(mem, a)!;
        const p = cellPos(a);
        const q = cellPos(a + 1);
        const isLost = lost.has(a);
        const seen = visited.has(a);
        const now = current?.kind === 'visit' && current.address === a;
        const color = wire?.target?.address === a ? COLORS.green : now ? COLORS.gold : seen ? COLORS.green : isLost ? COLORS.coral : COLORS.world.algo;
        const next = node.next as number | null;
        return (
          <group key={a}>
            <ChipBlock position={[p[0], 0.25, p[2]]} size={[0.9, 0.46, 0.9]} color={color} glow={now ? 1 : seen ? 0.6 : 0.3} />
            <group onPointerDown={connectors.get(a)!.down}>
              <ChipBlock position={[q[0], 0.18, q[2]]} size={[0.9, 0.3, 0.9]} color={COLORS.cyan} glow={0.32} />
              <mesh position={[q[0], 0.35, q[2]]}>
                <cylinderGeometry args={[0.22, 0.26, 0.10, 16]} />
                <meshStandardMaterial metalness={0.85} color={COLORS.ink} />
              </mesh>
            </group>
            <Label position={[p[0], 0.6, p[2]]} size="sm" tone={isLost ? 'coral' : now ? 'gold' : 'default'}>
              {node.name} <span className="mono faint">{hex(a)}</span>
            </Label>
            <Label position={[q[0], 0.45, q[2]]} size="sm" tone="cyan">
              <span className="mono">{hex(next)}</span>
            </Label>
            {next !== null ? (
              <GlowLine points={arcPoints([q[0], 0.36, q[2]], [cellPos(next)[0], 0.5, cellPos(next)[2]], 1.1)} color={seen ? COLORS.green : COLORS.cyan} width={2} intensity={seen ? 0.9 : 0.5} opacity={0.85} />
            ) : null}
          </group>
        );
      })}
      <group onPointerDown={head.down}>
        <ChipBlock position={[HEAD[0], 0.25, HEAD[2]]} size={[1.2, 0.46, 0.9]} color={COLORS.gold} glow={0.5} />
      </group>
      <ChipBlock position={NIL} size={[0.9, 0.45, 0.9]} color={wire?.target?.address === null ? COLORS.green : COLORS.ink3} glow={0.55} />
      <Label position={[NIL[0], 0.75, NIL[2]]}>NIL</Label>
      {wire && <>
        <GlowLine points={arcPoints(wire.source, wire.tip, 0.64)} color={wire.target ? COLORS.green : COLORS.gold} width={3} />
        <Label position={[wire.tip[0], 1.55, wire.tip[2]]} tone={cyclic ? 'coral' : 'green'}>
          {wire.target ? (cyclic ? '会形成环' : '松开写入 ' + hex(wire.target.address)) : '拖到名字或 NIL'}
        </Label>
      </>}
      <Label position={[HEAD[0], 0.62, HEAD[2]]} size="sm" tone="gold">
        头指针 <span className="mono">{hex(mem.head)}</span>
      </Label>
      {mem.head !== null ? <GlowLine points={arcPoints([HEAD[0], 0.4, HEAD[2]], [cellPos(mem.head)[0], 0.5, cellPos(mem.head)[2]], 1.6)} color={COLORS.gold} width={2} intensity={0.7} /> : null}
      {current?.kind === 'visit' ? <PulseRing position={[cellPos(current.address)[0], 0.05, cellPos(current.address)[2]]} color={COLORS.gold} radius={0.8} trigger={cursor} /> : null}
      {current?.kind === 'broken' && current.address !== null && current.address >= MEM_BASE ? <PulseRing position={[cellPos(current.address)[0], 0.05, cellPos(current.address)[2]]} color={COLORS.coral} radius={0.9} trigger={cursor} /> : null}
      {cyclic || lost.size > 0 ? (
        <Label position={[0, 1.8, -3.0]} size="md" tone="coral">
          {cyclic ? '指针绕成环了，无法走到 NIL' : '从头指针无法到达 ' + [...lost].map((a) => readNode(mem, a)!.name).join('、')}
        </Label>
      ) : null}
    </group>
  );
}
