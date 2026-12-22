import { useLayoutEffect, useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { Knob } from '../../../platform/three/kit/controls.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { needed } from '../engine/clip.ts';
import { SLACKS } from '../engine/codec.ts';
import { byteLimit, judge, MOST_OFF, MOST_WAIT } from '../engine/job.ts';
import { FRAMES } from '../engine/movie.ts';
import { jobOf, thousands, type Tool } from '../model.ts';
import { Can } from './Can.tsx';
import { Cinema } from './Cinema.tsx';
import { Desk, Key } from './desk.tsx';
import { fillDesk } from './desks.ts';
import { LONG } from './layout.ts';
import { Clips, Links, TAG, Tags, tagTop, Tapes, TONE, type TagText } from './Marks.tsx';
import type { StationProps } from './PlayStation.tsx';
import { Rack } from './Rack.tsx';
import { makeSheet } from './sheet.ts';
import { Slate, type SlateLine } from './Slate.tsx';
import { Band, Gate, Strip } from './Strip.tsx';
import { Aim, ToolBox, useCarry } from './Tools.tsx';
import { useRoll } from './useRoll.ts';

const PER = 0.255;
const TAPE_TOP = tagTop(LONG) - TAG - 0.02;
const TOOLS: readonly Tool[] = ['I', 'P', 'B', 'BBP'];
const CORAL = '#f08a74', GREEN = '#8fdc9b';
/** Where the stops of the knob stand, clockwise from the left. */
const SWEEP = [-Math.PI * 0.72, Math.PI * 0.72] as const, DIAL = 0.94;

/** The whole second on the table, three demands on the slate, a can that must hold it. */
export function BuildStation({ state: s, dispatch, live, active }: StationProps) {
  const { pictures, stored } = useParts(() => ({ pictures: makeSheet(), stored: makeSheet() }));
  const job = jobOf(s), { clip } = job, { plan, sizes } = clip;
  const shown = useMemo(() => clip.frames.map((f) => f.picture), [clip]);
  useLayoutEffect(() => fillDesk(pictures, stored, clip, shown), [pictures, stored, clip, shown]);
  const roll = useRoll(s, active), out = useRef(FRAMES), root = useRef<THREE.Group>(null);
  const { carry, down, hand } = useCarry({
    track: LONG,
    tools: TOOLS,
    live,
    root,
    onDrop: (tool, at) => tool !== 'cut' && dispatch({ type: 'clip', at, tool }),
    onTake: (tool) => dispatch({ type: 'tool', tool: s.tool === tool ? null : tool }),
  });
  const pick = (at: number) => (s.tool && s.tool !== 'cut' ? dispatch({ type: 'clip', at, tool: s.tool }) : dispatch({ type: 'look', at }));
  const bytes = useMemo(() => clip.frames.map((f) => f.bytes), [clip]);
  const chain = useMemo(() => new Set(needed(plan, s.at)), [plan, s.at]);
  const tags = plan.map((kind, i): TagText => ({ number: i + 1, kind, text: thousands(sizes[i]) }));
  const less = s.view === 'less' ? 1 : 0;
  return (
    <group ref={root}>
      <Cinema pictures={pictures} less={stored} mode={less} now={roll.now} running={s.run !== null} turns={roll.turns} />
      <Slate head="任务单" lines={sheet(job)} runs={active ? s.runs : 0} />
      <Rack track={LONG} />
      <Strip track={LONG} out={out} pictures={pictures} less={stored} mode={less} now={roll.now} />
      <Band track={LONG} live={live} cursor={s.tool ? 'copy' : 'pointer'} onPick={pick} />
      <Gate track={LONG} now={roll.now} />
      <Clips track={LONG} kinds={plan} />
      <Tags track={LONG} tags={tags} />
      <Tapes track={LONG} stream={bytes} sizes={sizes} kinds={plan} per={PER} y={TAPE_TOP} />
      <Links track={LONG} plan={plan} strong={(l) => chain.has(l.to) && chain.has(l.from)} />
      <Aim track={LONG} at={carry?.at ?? null} most={3} span={carry?.tool === 'BBP' ? 3 : 1} color={carry && carry.tool !== 'cut' && carry.tool !== 'BBP' ? TONE[carry.tool] : TONE.B} />
      <Desk width={16.4}>
        {(['I', 'P', 'B'] as const).map((k, i) => (
          <ToolBox key={k} position={[-7.2 + i * 1.32, 0, 0]} tool={k} taken={s.tool === k} away={carry?.tool === k} disabled={!live} onDown={down(k)} />
        ))}
        <ToolBox position={[-2.65, 0, 0]} width={1.95} tool="BBP" taken={s.tool === 'BBP'} away={carry?.tool === 'BBP'} disabled={!live} onDown={down('BBP')} />
        <Key position={[-0.55, 0, 0.1]} text={s.run === null ? '放映' : '停'} width={1.45} on={s.run !== null} disabled={!live} onPress={() => dispatch({ type: s.run === null ? 'run' : 'halt' })} />
        <Key position={[1.5, 0, 0.1]} text={less ? '看画面' : '看存下的'} width={2.0} on={less === 1} color="#57e3f0" disabled={!live} onPress={() => dispatch({ type: 'view', view: less ? 'picture' : 'less' })} />
        <Knob position={[4.05, 0, 0.16]} radius={0.44} reach={1.2} sweep={SWEEP} value={SLACKS.findIndex((v) => v === s.slack) / (SLACKS.length - 1)} steps={SLACKS.length} disabled={!live} onChange={(v) => dispatch({ type: 'slack', value: SLACKS[Math.round(v * (SLACKS.length - 1))] })}>
          {SLACKS.map((v, i) => {
            const a = SWEEP[0] + ((SWEEP[1] - SWEEP[0]) * i) / (SLACKS.length - 1);
            return <Engraving key={v} text={String(v)} mono height={0.34} weight={700} color={v === s.slack ? '#ffc466' : v > MOST_OFF ? '#a8776d' : '#c6d1d3'} position={[Math.sin(a) * DIAL, 0.03, -Math.cos(a) * DIAL]} rotation={[-Math.PI / 2, 0, 0]} />;
          })}
          <Engraving text="最多差几级" height={0.36} color="#c6d1d3" position={[0, 0.03, -1.24]} rotation={[-Math.PI / 2, 0, 0]} />
        </Knob>
        <Can position={[6.7, 0, -0.05]} bytes={job.bytes} limit={byteLimit()} />
      </Desk>
      {hand}
    </group>
  );
}

function sheet(job: ReturnType<typeof jobOf>): SlateLine[] {
  const ok = Object.fromEntries(judge(job).map((c) => [c.id, c.passed])), tone = (k: string) => (ok[k] ? GREEN : CORAL);
  return [
    { text: '字节', value: `${thousands(job.bytes)} / ${thousands(byteLimit())}`, tone: tone('size') },
    { text: '最多要解', value: `${job.wait} / ${MOST_WAIT} 张`, tone: tone('wait') },
    { text: '像素最多差', value: `${job.off} / ${MOST_OFF} 级`, tone: tone('off') },
  ];
}
