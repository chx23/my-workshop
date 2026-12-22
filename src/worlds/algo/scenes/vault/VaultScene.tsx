import { useEffect, useMemo, useState } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { addressOf } from '../../engine/arrays.ts';
import { hex } from '../../engine/linkedList.ts';
import { BASE, COLS, ROWS, createArrayState, specOf, unfoldUnlocked, type ArrayAction, type ArrayState } from '../../levels/arrayRuntime.ts';
import { MEM_BASE, createListState, listEvents, traversalUnlocked, type ListAction, type ListState } from '../../levels/listRuntime.ts';
import { SLOT_COUNT, createTreeState, slotsCorrect, traversalOpen, treeEvents, type TreeAction, type TreeState } from '../../levels/treeRuntime.ts';
import { ListAct, listFaces, listWords, previewOf, useWire } from './ListAct.tsx';
import { TableAct, tableFaces, tableWords } from './TableAct.tsx';
import { Finger, Tiles, Tray } from './Tray.tsx';
import { TreeAct, treeFaces, treeWords } from './TreeAct.tsx';
import { Vault } from './Vault.tsx';
import { CELLS } from './bedMath.ts';

const IDLE = () => undefined;
const NONE: ReadonlyMap<number, string> = new Map();
const ADDRESSES: readonly (readonly string[])[] = [
  Array.from({ length: CELLS }, (_, k) => (k < ROWS * COLS ? String(BASE + k) : '')),
  Array.from({ length: CELLS }, (_, k) => hex(MEM_BASE + k)),
  Array.from({ length: CELLS }, (_, k) => (k < SLOT_COUNT ? String(k + 1) : '')),
];

/** The finished tree is walked once by itself when the chapter ends. */
function useVictoryWalk(length: number, closing: boolean): number | null {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    if (!closing || stageBridge.motionReduced()) return setAt(null);
    let k = 0;
    setAt(0);
    const t = window.setInterval(() => {
      k += 1;
      setAt(k > length + 2 ? null : Math.min(length, k));
      if (k > length + 2) window.clearInterval(t);
    }, 420);
    return () => window.clearInterval(t);
  }, [closing, length]);
  return at;
}

/** The closed stacks: one tray of cells, and the same tiles laid out three ways. */
export function VaultScene({ dispatch, phase, autoPlaying, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const table = useMemo(() => (acts[0]?.state as ArrayState | undefined) ?? createArrayState(), [acts]);
  const list = useMemo(() => (acts[1]?.state as ListState | undefined) ?? createListState(), [acts]);
  const tree = useMemo(() => (acts[2]?.state as TreeState | undefined) ?? createTreeState(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const [nope, setNope] = useState<string | null>(null);
  // picking a tile up may itself be refused, so looking at one does not clear the words
  useEffect(() => setNope(null), [index, table.cursor, table.order, table.quiz, list, tree]);
  const refuse = (text: string) => {
    sfx('error', { gain: 0.5 });
    setNope(text);
  };
  const tableHands = { state: table, dispatch: (index === 0 ? dispatch : IDLE) as (a: ArrayAction) => void, refuse };
  const listSend = (index === 1 ? dispatch : IDLE) as (a: ListAction) => void;
  const treeHands = { state: tree, dispatch: (index === 2 ? dispatch : IDLE) as (a: TreeAction) => void };
  const wiring = useWire(live && index === 1, (from, to) => listSend(from === null ? { type: 'head', value: to } : { type: 'write', address: from, value: to }));
  const mem = previewOf(list, wiring.wire);

  const events = treeEvents(tree.order);
  const walk = useVictoryWalk(events.length, closing && index === 2);
  const steps = walk ?? (traversalOpen(tree) ? tree.cursor : 0);
  const visited = useMemo(() => new Set(slotsCorrect(tree.slots) ? events.slice(0, steps).flatMap((e) => (e.kind === 'tvisit' ? [e.label] : [])) : []), [events, steps, tree.slots]);
  const current = steps && slotsCorrect(tree.slots) ? events[steps - 1] : null;

  const faces = index === 0 ? tableFaces(tableHands) : index === 1 ? listFaces(list, mem, wiring) : treeFaces(treeHands, visited, current?.kind === 'tvisit' ? current.label : null);
  const seen = traversalUnlocked(list) && list.cursor ? listEvents(list.mem)[list.cursor - 1] : null;
  const pointed =
    index === 0
      ? table.picked && unfoldUnlocked(table) && addressOf(specOf(table.order), table.picked.i, table.picked.j) - BASE < table.cursor
        ? addressOf(specOf(table.order), table.picked.i, table.picked.j) - BASE
        : null
      : index === 1
        ? seen && 'address' in seen && seen.address !== null
          ? (seen.address as number) - MEM_BASE
          : null
        : current?.kind === 'tvisit'
          ? current.index - 1
          : null;
  const lit = useMemo(() => (pointed === null ? NONE : new Map([[pointed, '#e8a93c']])), [pointed]);
  return (
    <group>
      <Vault />
      <Tray addresses={ADDRESSES[index] ?? ADDRESSES[0]} lit={lit} />
      <Tiles faces={faces} live={live} act={index} />
      <Finger cell={pointed} />
      <TableAct hands={tableHands} on={index === 0} live={live && index === 0} words={nope ?? tableWords(table)} bad={nope !== null} />
      <ListAct state={list} mem={mem} wiring={wiring} dispatch={listSend} refuse={refuse} on={index === 1} live={live && index === 1} words={nope ?? listWords(list, mem, wiring.wire)} bad={nope !== null} />
      <TreeAct hands={treeHands} cursor={slotsCorrect(tree.slots) ? steps : 0} on={index === 2} live={live && index === 2} closing={closing} words={treeWords(tree)} bad={false} />
    </group>
  );
}
