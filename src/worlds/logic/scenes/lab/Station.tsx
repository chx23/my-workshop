import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { createId } from '../../engine/id.ts';
import { visibleChips } from '../../levels/chips.ts';
import { createCircuit } from '../../engine/model.ts';
import { getLogicLevel } from '../../levels/catalog.ts';
import { feedingCone, focusSnapshot, fullLibrary, isClocked, liveSnapshot, type CircuitAction, type CircuitState, type LogicFocus } from '../../levels/circuitRuntime.ts';
import { trayParts, type TrayPart } from '../../levels/kit.ts';
import { editorSpot, freeSpot } from '../../levels/placing.ts';
import { Board } from './Board.tsx';
import { planBoard } from './boardPlan.ts';
import type { Casing } from './Chip.tsx';
import { ClockDeck } from './ClockDeck.tsx';
import { Desk } from './Desk.tsx';
import { PartsTray } from './PartsTray.tsx';
import { Readout } from './Readout.tsx';
import { SealPress } from './SealPress.tsx';
import { MAIN_BOARD, SocketPrints } from './sockets.tsx';
import { SwitchPanel } from './Switches.tsx';
import { MAT, SMALL, TRAY_X, backOf, behindKeepsake, deskAt, frontOf, legible, type BoardSize } from './layout.ts';
import { Scope, type Channel } from './Scope.tsx';
import { circuitCard } from './words.ts';
import { useWave } from './useWave.ts';

const EMPTY = new Set<string>();

export interface StationProps {
  readonly state: CircuitState;
  readonly dispatch: (a: CircuitAction) => void;
  /** The player's hands may touch this station. */
  readonly live: boolean;
  /** This station is the one on stage. */
  readonly current: boolean;
  readonly near: boolean;
  readonly grade: GradeResult | null;
  readonly size: BoardSize;
  /** The main board: copper tracks, and a printed place for every big part. */
  readonly main?: boolean;
  /** Seconds a change may take to cross the whole board. */
  readonly budget?: number;
  /** The board has passed the judge and its show is on. */
  readonly passed?: boolean;
  /** The chapter is over; the bench is cleared for its keepsake. */
  readonly closing?: boolean;
  /** Input and output shown on the scope; none, no scope. */
  readonly scope?: readonly string[];
  /** Keeps the lamp panel to the left, with room for something else on the right. */
  readonly aside?: boolean;
  readonly children?: ReactNode;
}

/** Names a chip sealed on this board, and its legs after what they are wired to. */
function sealing(state: CircuitState, ids: readonly string[]) {
  const { circuit, custom, levelId } = state;
  const mine = Object.keys(custom).length;
  const base = levelId === 'L01' ? '我的非门' : levelId === 'L04' ? '全加器' : '我的芯片';
  const taken = new Set(Object.values(custom).map((d) => d.name));
  const name = taken.has(base) || base === '我的芯片' ? `${base} ${mine + 1}` : base;
  const chosen = new Set(ids);
  const at = new Map(circuit.nodes.map((n) => [n.id, n]));
  const root = (id: string): string => {
    const n = at.get(id);
    if (n?.type === 'INPUT') return id;
    const w = n?.type === 'SPLIT' ? circuit.wires.find((x) => x.target === id) : undefined;
    return w ? root(w.source) : 'in';
  };
  const sources: string[] = [];
  for (const w of circuit.wires) if (chosen.has(w.target) && !chosen.has(w.source) && !sources.includes(`${w.source}:${w.sourceHandle}`)) sources.push(`${w.source}:${w.sourceHandle}`);
  const inputNames = sources.map((s) => root(s.slice(0, s.lastIndexOf(':'))));
  const outputNames = circuit.nodes
    .filter((n) => chosen.has(n.id))
    .filter((n) => circuit.wires.some((w) => w.source === n.id && !chosen.has(w.target)) || !circuit.wires.some((w) => w.source === n.id))
    .map((n) => (n.type === 'XOR' ? 'Sum' : n.type === 'OR' ? 'Carry' : 'Y'));
  return { name, inputNames, outputNames };
}

/** One place at the bench: switches in front, the wired board, lamps behind, parts at hand. */
export function Station({ state, dispatch, live, current, near, grade, size, main = false, budget, passed = false, closing = false, scope, aside = false, children }: StationProps) {
  const library = fullLibrary(state);
  const plan = useMemo(() => planBoard(state.circuit, library, { width: size.width, depth: size.depth, ...(main ? MAIN_BOARD : {}) }), [state.circuit, library, size, main]);
  const focus = current && grade && !grade.passed ? ((grade.focus as LogicFocus | undefined) ?? null) : null;
  const row = focus?.kind === 'row' ? focus : null;
  const snapshot = useMemo(() => (row ? focusSnapshot(state, row) : null) ?? liveSnapshot(state), [state, row]);
  const cone = useMemo(() => (row ? feedingCone(state.circuit, row.mismatches) : EMPTY), [state.circuit, row]);
  const ports = snapshot?.ports ?? null;
  const clocked = isClocked(state.levelId);
  const { travel, wave, anew } = useWave(plan, state.circuit, library, ports, budget ?? (clocked ? 0.55 : 1.5), passed ? 1 : 0);
  const own = useMemo(() => new Map(visibleChips(state.levelId).map((c) => [c.key, !c.given])), [state.levelId]);
  const casingOf = (key: string | undefined): Casing => (key && (state.custom[key] || own.get(key)) ? 'own' : 'given');
  const memory = snapshot?.state.memories ? (Object.values(snapshot.state.memories)[0] ?? null) : null;
  const parts = useMemo(() => trayParts(state.levelId, state.custom), [state.levelId, state.custom]);
  const [ghost, setGhost] = useState<{ x: number; z: number } | null>(null);
  const [front, back] = [frontOf(size), backOf(size)];
  const ink = useCallback((z: number) => legible(size, size.z + z), [size]);
  const tags = plan.outputs.length <= 5 && plan.inputs.length <= 5;

  const question = useMemo(() => circuitCard(state), [state]);

  const fixed = useMemo(() => new Set(createCircuit(state.levelId).nodes.map((n) => n.id)), [state.levelId]);
  const picked = state.selection.filter((id) => !fixed.has(id));
  const loose = picked.length ? picked : plan.parts.filter((p) => !fixed.has(p.node.id)).map((p) => p.node.id);
  // a lone chip of the player's own has nothing left to close
  const sealed = loose.length === 1 && Boolean(state.custom[state.circuit.nodes.find((n) => n.id === loose[0])?.componentKey ?? '']);
  const seal = () => dispatch({ type: 'package', nodeIds: loose, key: `${createId('mine')}@1`, instanceId: createId('chip'), ...sealing(state, loose) });

  const channels = useMemo<Channel[]>(() => {
    if (!scope) return [];
    const spec = getLogicLevel(state.levelId);
    return scope.map((id) => {
      const out = spec.outputPorts.find((p) => p.id === id);
      const l = out ? plan.leads.find((x) => x.target === id) : undefined;
      return {
        name: id,
        bits: (out ?? spec.inputPorts.find((p) => p.id === id))?.bits ?? 1,
        value: out ? (l ? ports?.[l.net] : undefined) : ports?.[`${id}:out`],
        delay: travel.node.get(id) ?? 0,
      };
    });
  }, [scope, state.levelId, plan, ports, travel]);
  const small = size === SMALL;

  const root = useRef<THREE.Group>(null);
  /** The spot on this board under a hand in the room. */
  const over = (p: THREE.Vector3 | null) => {
    if (!p) return null;
    const [x, z] = [p.x - root.current!.getWorldPosition(new THREE.Vector3()).x, p.z - size.z];
    return Math.abs(x) < size.width / 2 + 0.4 && Math.abs(z) < size.depth / 2 + 0.4 ? { x, z } : null;
  };
  const place = (part: TrayPart, spot: { x: number; z: number } | null) => {
    const rows = plan.rowZ.map((z, i) => {
      const xs = plan.parts.filter((p) => p.row === i).map((p) => p.node.position.x);
      return { z, x: xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length) };
    });
    const xs = state.circuit.nodes.map((n) => n.position.x);
    const position = spot ? editorSpot(state.circuit, rows, size, spot.x, spot.z) : freeSpot(state.circuit, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: 160 });
    dispatch({ type: 'addNode', id: createId(part.kind === 'COMPONENT' ? 'chip' : part.kind.toLowerCase()), kind: part.kind, bits: part.bits, value: part.value, componentKey: part.componentKey, position });
  };

  return (
    <group ref={root} position={[0, MAT, 0]}>
      <group position={[0, 0, size.z]}>
        <Board
          plan={plan}
          circuit={state.circuit}
          library={library}
          ports={ports}
          travel={travel}
          wave={wave}
          casingOf={casingOf}
          flat={main}
          ink={ink}
          cone={cone}
          wrong={row?.mismatches}
          selection={state.selection}
          fresh={state.fresh}
          memory={memory}
          edit={live ? dispatch : undefined}
          near={near}
          error={state.error}
          anew={anew}
        >
          {main ? <SocketPrints plan={plan} /> : null}
          {ghost ? (
            <mesh position={[ghost.x, 0.05, ghost.z]} rotation={[-Math.PI / 2, 0, 0]} material={ghostMaterial}>
              <ringGeometry args={[0.62, 0.7, 40]} />
            </mesh>
          ) : null}
        </Board>
      </group>
      <SwitchPanel plan={plan} z={front} values={row ? row.inputs : state.inputs} disabled={!live} tags={tags && current} untagged={closing ? behindKeepsake : undefined} onSet={(port, value) => dispatch({ type: 'setInput', port, value })} />
      <Readout plan={plan} ports={ports} travel={travel} z={back} wrong={row?.mismatches ?? []} expected={row?.expected} tags={tags && current} aside={aside} />
      {scope ? <Scope position={[small ? -3.2 : -4.75, 0, back - (small ? 0.4 : 0.55)]} rotation={[0, 0.24, 0]} scale={small ? 0.86 : 1.14} channels={channels} wave={wave} tick={state.tick} on={current} /> : null}
      {near ? (
        <group position={[0, 0, deskAt(size).z]} scale={deskAt(size).scale}>
          <Desk position={[TRAY_X, 0, 0]} away={closing} question={question} disabled={!live} onGuess={(choice) => dispatch({ type: 'guess', choice })} onReveal={() => dispatch({ type: 'reveal' })} onAgain={() => dispatch({ type: 'forgetGuess' })}>
            {(up) => <PartsTray parts={parts} library={library} disabled={!live || !up} onPlace={(part, at) => (at ? over(at) && place(part, over(at)) : place(part, null))} onCarry={(at) => setGhost(over(at))} />}
          </Desk>
          {clocked ? (
            <ClockDeck position={[4.05, 0, 0]} tick={state.tick} cycle={state.clock?.cycle ?? 0} disabled={!live} onClock={() => dispatch({ type: 'clock' })} onReset={() => dispatch({ type: 'resetClock' })} />
          ) : (
            <SealPress position={[3.95, 0, 0.1]} disabled={!live || sealed || !loose.length} line={picked.length ? `封装 ${picked.length} 件` : '封成芯片'} onPress={seal} />
          )}
        </group>
      ) : null}
      {children}
    </group>
  );
}
const ghostMaterial = new THREE.MeshBasicMaterial({ color: '#9dffb0', toneMapped: false });
