import { useEffect, useRef, useState } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { ThrowLever } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { FILE_A, FILE_B, MERGE_QUESTIONS, mergeDone, mergeOpen, mergeRun, pointers, type MergeAction, type MergeState } from '../../levels/mergeRuntime.ts';
import { AnswerDesk, type Tool } from '../archive/AnswerDesk.tsx';
import { Grab } from '../archive/Grab.tsx';
import { Counter, LeverPlate, Plate, Sheet, useChime } from '../archive/parts.tsx';
import { Belt } from './Belt.tsx';
import { DESK } from './layout.ts';
import { CLIMB, HEAD_X, INPUT, OUT_PITCH, OVERHEAD, PITCH, inputAt, misplaced, outputAt } from './sortingMath.ts';

const TOOLS: Readonly<Record<string, Tool>> = { comps: { kind: 'wheels', groups: [{ digits: 2, after: '次' }] }, worst: { kind: 'wheels', groups: [{ digits: 2, after: '次' }] } };
const TINT = ['#9fc3cf', '#e3a88a'] as const;
const ROLLERS: V3 = [4.2, 1.3, -0.2];

/** Where a record goes once it is let off its belt: over the rollers and up the slope first. */
function useClimb(out: boolean): number {
  const [leg, setLeg] = useState(out ? CLIMB.length : 0);
  const was = useRef(out);
  useEffect(() => {
    if (was.current === out) return;
    was.current = out;
    if (!out || stageBridge.motionReduced()) return setLeg(out ? CLIMB.length : 0);
    setLeg(0);
    const timers = CLIMB.map((_, i) => window.setTimeout(() => setLeg(i + 1), 210 * (i + 1)));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [out]);
  return leg;
}

/** One record: a card in a small beech box, with the colour of the file it came from. */
function Crate({ text, file, home, slot, bad, rolling, live, spots, onDrop, onTap }: { text: string; file: 0 | 1; home: V3; slot: V3 | null; bad: boolean; rolling: boolean; live: boolean; spots: boolean; onDrop: () => void; onTap: () => void }) {
  const leg = useClimb(slot !== null);
  const at = slot === null ? home : leg < CLIMB.length ? CLIMB[leg] : slot;
  return (
    <Grab at={at} rate={rolling ? 1.7 : slot === null ? 6 : 8} hop={slot === null ? 0.4 : 0} spots={spots ? [{ id: 'go', at: ROLLERS, reach: 120 }] : []} disabled={!live || slot !== null} onDrop={(s) => s && onDrop()} onTap={onTap}>
      {({ hot }) => (
        <group>
          <Block mat="beech" tint={hot ? '#ffdca2' : '#dcb27a'} size={[1.04, 0.34, 0.78]} position={[0, -0.22, 0]} bevel={0.05} />
          <Block mat="paper" tint={bad ? '#d9573f' : TINT[file]} size={[0.9, 0.86, 0.09]} position={[0, 0.2, 0.06]} rotation={[-0.16, 0, 0]} bevel={0.03} />
          <Engraving text={text} height={0.78} weight={700} color={bad ? '#fff2e6' : '#1c130a'} position={[0, 0.3, 0.1]} rotation={[-0.16, 0, 0]} />
          <Block mat="brass" size={[0.4, 0.09, 0.05]} position={[0, -0.22, 0.41]} bevel={0.02} cast={false} />
        </group>
      )}
    </Grab>
  );
}

/** The brass gate over the record that can be read. */
function Gate({ file, on }: { file: 0 | 1; on: boolean }) {
  const { y, z } = INPUT[file];
  return (
    <group position={[HEAD_X, y, z]}>
      {[-0.68, 0.68].map((x) => (
        <Block key={x} mat="brass" size={[0.09, 1.3, 0.12]} position={[x, 0.55, -0.5]} bevel={0.03} />
      ))}
      <Block mat="brass" size={[1.45, 0.12, 0.16]} position={[0, 1.22, -0.5]} bevel={0.04} />
      <mesh material={material('plastic', on ? '#ffdf86' : '#6b5a3c')} position={[0, 1.36, -0.5]}>
        <sphereGeometry args={[0.12, 24, 16]} />
      </mesh>
    </group>
  );
}

export function MergeAct({ state, dispatch, refuse, on, live, station, words, bad }: { state: MergeState; dispatch: (a: MergeAction) => void; refuse: (t: string) => void; on: boolean; live: boolean; /** Where the merged file has got to on the overhead belt. */ station: 0 | 1; words: string; bad: boolean }) {
  const { files, takes } = mergeRun(state);
  const taken = pointers(takes.map((t) => t.from));
  const wrongs = new Set(misplaced(takes.map((t) => t.key)));
  const open = mergeOpen(state);
  const done = mergeDone(state);
  const mixed = state.trial !== null;
  const rolling = useRolling(station);
  const total = FILE_A.length + FILE_B.length;
  useEffect(() => {
    if (state.trial === null || state.trial >= total || !live) return;
    const t = window.setTimeout(() => dispatch({ type: 'mixStep' }), state.trial ? 420 : 1100);
    return () => window.clearTimeout(t);
  }, [state.trial, live, dispatch, total]);
  useChime(takes.length, () => on && takes.length && sfx(takes.length === total && !mixed ? 'success' : 'relay', { pitch: 0.75 + takes.length * 0.03, gain: 0.7 }));
  const take = (f: 0 | 1, ahead: number) => {
    if (!open) return refuse('先猜要比几次，盖章，再放第一条过去。');
    if (ahead) return refuse('顺序文件只能从头读：先处理最前面那一条。');
    dispatch({ type: 'take', from: f });
  };
  const mix = (v: boolean) => (done ? dispatch({ type: 'mix', on: v }) : refuse('先把排好序的这两份合并完，再来试乱的。'));
  return (
    <group>
      {([0, 1] as const).map((f) => (
        <group key={f}>
          <Belt from={[-7.2, INPUT[f].y, INPUT[f].z]} to={[HEAD_X + 0.75, INPUT[f].y, INPUT[f].z]} run={taken[f] * PITCH} />
          <Gate file={f} on={taken[f] < files[f].length} />
          {/* the file cabinet it comes out of */}
          <Block mat="enamel" tint={f ? '#c98f72' : '#86aab6'} size={[1.7, INPUT[f].y + 1.35, 1.7]} position={[-7.9, (INPUT[f].y + 1.35) / 2, INPUT[f].z]} bevel={0.08} />
          <Block mat="rubber" size={[0.06, 0.94, 1.16]} position={[-7.03, INPUT[f].y + 0.5, INPUT[f].z]} bevel={0.02} cast={false} />
          <Sheet width={1.5} height={0.5} position={[-7.9, INPUT[f].y + 0.84, INPUT[f].z + 0.87]} text={`文件 ${f + 1}`} size={0.36} />
        </group>
      ))}
      {/* the junction: idle rollers between both heads and the slope */}
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} material={material('steel')} position={[4.15, 0.98 - Math.max(0, i - 2) * 0.05, -2.2 + i * 0.5]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.13, 0.13, 1.3, 20]} />
        </mesh>
      ))}
      {[3.44, 4.86].map((x) => (
        <Block key={x} mat="enamel" tint="#4f6d74" size={[0.1, 0.86, 4.7]} position={[x, 0.5, -0.2]} bevel={0.03} />
      ))}
      <Belt from={[5.55, 0.95, 1.9]} to={[5.55, OVERHEAD.y, OVERHEAD.z + 0.7]} width={1.3} run={takes.length * PITCH} legs={3} />
      <Belt from={[6.3, OVERHEAD.y, OVERHEAD.z]} to={[-43, OVERHEAD.y, OVERHEAD.z]} width={1.2} run={takes.length * OUT_PITCH + station * 27} legs={14} />
      {files.flatMap((keys, f) =>
        (f ? FILE_B : FILE_A).map((key) => {
          const i = keys.indexOf(key);
          const o = takes.findIndex((t) => t.from === f && t.key === key);
          const ahead = i - taken[f];
          return (
            <Crate
              key={`${f}-${key}`}
              text={String(key)}
              file={f as 0 | 1}
              home={inputAt(f as 0 | 1, ahead)}
              slot={o < 0 ? null : outputAt(o, station)}
              bad={o >= 0 && wrongs.has(o)}
              rolling={rolling}
              live={live && !done}
              spots={open && ahead === 0}
              onDrop={() => take(f as 0 | 1, ahead)}
              onTap={() => take(f as 0 | 1, ahead)}
            />
          );
        })
      )}
      <group position={[7.5, 0, 1.2]} rotation={[0, -0.14, 0]}>
        <Block mat="enamel" tint="#4f6d74" size={[1.7, 1.0, 1.0]} position={[0, 0.5, -0.3]} bevel={0.07} />
        <Counter value={takes[takes.length - 1]?.comparisons ?? 0} digits={2} label="比较了" position={[0, 1.42, 0.1]} rotation={[-0.25, 0, 0]} scale={1.15} />
      </group>
      <ThrowLever position={[-6.0, 0, 2.9]} length={0.8} on={mixed} disabled={!live} onThrow={mix}>
        <LeverPlate text={mixed ? '收拾好' : '打乱文件 1'} height={0.38} position={[0.1, 0.05, 0.72]} rotation={[-0.9, 0, 0]} live={live} onPress={() => mix(!mixed)} />
      </ThrowLever>
      <Plate text={words} height={0.42} width={9.0} position={[0.9, 0.16, 3.6]} rotation={[-0.85, 0, 0]} tint={bad ? '#e8a08a' : done && !mixed ? '#b9d08a' : '#dcbd80'} />
      {on ? <AnswerDesk questions={MERGE_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={DESK} /> : null}
    </group>
  );
}

/** True while the merged file is on its way from one station to the next. */
function useRolling(station: number): boolean {
  const [at, setAt] = useState(station);
  useEffect(() => {
    const t = window.setTimeout(() => setAt(station), 3200);
    return () => window.clearTimeout(t);
  }, [station]);
  return at !== station;
}

export function mergeWords(s: MergeState): { readonly text: string; readonly bad: boolean } {
  if (!mergeOpen(s)) return { text: '两份文件各自排好了序。并成一份，一共要比几次？', bad: false };
  const { files, takes } = mergeRun(s);
  if (s.trial !== null) {
    const out = misplaced(takes.map((t) => t.key));
    if (s.trial < files[0].length + files[1].length) return { text: '文件 1 掉在地上捡乱了。还是每次放小的过去，看看出来什么。', bad: false };
    return { text: `出来的也是乱的：${out.length} 条红的比前面的还小。只有排好序的文件才能这样合并。`, bad: true };
  }
  if (s.wrong !== null) {
    const gone = pointers(s.takes)[s.wrong] >= files[s.wrong].length;
    return { text: gone ? `文件 ${s.wrong + 1} 已经读完了。` : `文件 ${s.wrong + 1} 最前面那条比较大，先放过去就乱了。放另一条。`, bad: true };
  }
  const last = takes[takes.length - 1];
  if (mergeDone(s)) return { text: `并好了：每条只读一遍，比了 ${last.comparisons} 次。左边的杆可以把文件 1 打乱。`, bad: false };
  if (last && pointers(s.takes).some((p, f) => p >= files[f].length)) return { text: '一份读完了，另一份剩下的不用再比，直接放过去。', bad: false };
  return { text: '比一比最前面的两条，把小的拖到滚轮上，或者点它。', bad: false };
}
