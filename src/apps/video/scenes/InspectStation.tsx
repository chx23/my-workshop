import { useLayoutEffect, useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { needed, packClip, planOf, travelOrder } from '../engine/clip.ts';
import { ASKED, askedSizes, deskOf, MOST_SPOILED, percent, PROBE_NAME, SHORT, spoiled, thousands, type Tool } from '../model.ts';
import { Cinema } from './Cinema.tsx';
import { Desk, Key } from './desk.tsx';
import { fillDesk } from './desks.ts';
import { WIDE } from './layout.ts';
import { Clips, Links, TAG, Tags, tagTop, Tapes, TONE, type TagText } from './Marks.tsx';
import type { StationProps } from './PlayStation.tsx';
import { Rack } from './Rack.tsx';
import { Ruler } from './Ruler.tsx';
import { makeSheet } from './sheet.ts';
import { Slate, type SlateLine } from './Slate.tsx';
import { Band, Gate, Strip } from './Strip.tsx';
import { Aim, Flag, ToolBox, useCarry } from './Tools.tsx';
import { useRoll, useShown } from './useRoll.ts';

/** Tape for a thousand bytes, in scene units. */
const PER = 0.255;
const TAPE_TOP = tagTop(WIDE) - TAG - 0.02;
const WHOLE = planOf('I'.repeat(SHORT));
const TOOLS: readonly Tool[] = ['I', 'P', 'B', 'cut'];
const CORAL = '#f08a74', GREEN = '#8fdc9b', AMBER = '#e8bf6e';

/** Thirteen pictures on the light table: what each is made of, what it needs, and what breaks with it. */
export function InspectStation({ state: s, dispatch, live, active }: StationProps) {
  const { pictures, stored } = useParts(() => ({ pictures: makeSheet(), stored: makeSheet() }));
  const { clip, showing } = deskOf(s), { plan, sizes } = clip, { probe } = s;
  useLayoutEffect(() => fillDesk(pictures, stored, clip, showing.pictures), [pictures, stored, clip, showing]);
  const order = useMemo(() => travelOrder(plan), [plan]);
  const told = s.told[probe], cutting = probe === 'cut', decoding = probe === 'order' && told;
  const roll = useRoll(s, active, decoding ? order : undefined);
  const shownAt = useShown(s, roll);
  const out = useRef(SHORT);
  const root = useRef<THREE.Group>(null);
  const bad = useMemo(() => new Set(cutting ? spoiled(s) : []), [cutting, showing, s.lost]);
  const apply = (tool: Tool, at: number) => dispatch(tool === 'cut' ? { type: 'snip', at } : { type: 'clip', at, tool });
  const { carry, down, hand } = useCarry({ track: WIDE, tools: TOOLS, live: live && told, root, onDrop: apply, onTake: (tool) => dispatch({ type: 'tool', tool: s.tool === tool ? null : tool }) });
  const pick = (i: number) => {
    if (!told && probe !== 'kinds') dispatch({ type: 'guess', value: i });
    else if (told && s.tool) apply(s.tool, i);
    else dispatch({ type: 'look', at: i });
  };
  const bytes = useMemo(() => packClip(plan, 0).frames.map((f) => f.bytes), [plan]);
  const whole = useMemo(() => packClip(WHOLE, 0).sizes, []);
  const chain = useMemo(() => new Set(needed(plan, s.at)), [plan, s.at]);
  const gone = (i: number) => cutting && s.lost.includes(i);
  const tags = plan.map((kind, i): TagText => ({
    number: i + 1,
    kind,
    ...(decoding ? { small: `第 ${order.indexOf(i) + 1} 个解` } : gone(i) ? { small: '剪掉了' } : { text: thousands(sizes[i]) }),
    ...(bad.has(i) ? { tone: CORAL } : {}),
  }));
  return (
    <group ref={root}>
      <Cinema pictures={pictures} less={stored} mode={s.view === 'less' ? 1 : 0} now={roll.now} running={s.run !== null} turns={roll.turns} />
      <Slate {...words(s, shownAt, order, whole, bad)} runs={active ? s.runs : 0} />
      <Rack track={WIDE} />
      <Strip track={WIDE} out={out} pictures={pictures} less={stored} mode={s.view === 'less' ? 1 : 0} now={roll.now} gone={gone} red={(i) => bad.has(i)} lit={decoding && s.run !== null ? (i) => (order.indexOf(i) <= roll.passed.current ? 1 : 0.12) : undefined} />
      <Band track={WIDE} live={live} cursor={told && s.tool ? 'copy' : 'pointer'} onPick={pick} />
      <Gate track={WIDE} now={roll.now} />
      <Clips track={WIDE} kinds={plan} hide={gone} />
      <Tags track={WIDE} tags={tags} />
      <Tapes track={WIDE} stream={bytes} sizes={sizes} kinds={plan} per={PER} y={TAPE_TOP} red={(i) => bad.has(i)} hide={gone} />
      <Links track={WIDE} plan={plan} strong={(l) => (bad.size ? bad.has(l.to) : l.to === s.at || (decoding && chain.has(l.to)))} red={(l) => bad.has(l.from) && bad.has(l.to)} />
      <Ruler visible={!told && probe === 'kinds'} track={WIDE} at={ASKED} top={TAPE_TOP} length={(askedSizes().whole / 1000) * PER} share={s.guess.kinds} live={live && !told && probe === 'kinds'} onChange={(value) => dispatch({ type: 'guess', value })} />
      <Flag track={WIDE} at={told || probe === 'kinds' ? null : s.guess[probe]} />
      <Aim track={WIDE} at={carry?.at ?? null} color={carry && carry.tool !== 'cut' && carry.tool !== 'BBP' ? TONE[carry.tool] : CORAL} />
      <Desk width={14.6}>
        {(['I', 'P', 'B'] as const).map((k, i) => (
          <ToolBox key={k} position={[-6.2 + i * 1.4, 0, 0]} tool={k} taken={s.tool === k} away={carry?.tool === k} disabled={!live || !told} onDown={down(k)} />
        ))}
        <ToolBox hidden={!cutting} position={[-1.85, 0, 0]} width={1.3} tool="cut" taken={s.tool === 'cut'} away={carry?.tool === 'cut'} disabled={!live || !told || !cutting} onDown={down('cut')} />
        {told ? (
          <Key position={[0.6, 0, 0.1]} text={s.run === null ? '放映' : '停'} width={1.6} on={s.run !== null} disabled={!live} onPress={() => dispatch({ type: s.run === null ? 'run' : 'halt' })} />
        ) : (
          <Key position={[0.6, 0, 0.1]} text="揭晓" width={1.6} call disabled={!live || s.guess[probe] === null} onPress={() => dispatch({ type: 'reveal' })} />
        )}
        <Key position={[3.2, 0, 0.1]} text="看画面" width={1.75} on={s.view === 'picture'} disabled={!live} onPress={() => dispatch({ type: 'view', view: 'picture' })} />
        <Key position={[5.45, 0, 0.1]} text="看存下的" width={2.1} on={s.view === 'less'} color="#57e3f0" disabled={!live} onPress={() => dispatch({ type: 'view', view: 'less' })} />
      </Desk>
      {hand}
    </group>
  );
}

/** What the slate says: first the question with the bet, then the facts of the picture in the gate. */
function words(s: StationProps['state'], at: number, order: readonly number[], whole: readonly number[], bad: ReadonlySet<number>): { head: string; lines: SlateLine[] } {
  const { probe } = s, { clip, showing } = deskOf(s), guess = s.guess[probe], bet = guess === null ? '？' : `第 ${guess + 1} 张`;
  if (!s.told[probe]) {
    if (probe === 'kinds')
      return { head: `第 ${ASKED + 1} 张`, lines: [{ text: '存整张', value: `${thousands(askedSizes().whole)} 字节` }, { text: '只存和前一张的差' }, { text: '你猜剩下', value: guess === null ? '？' : `${guess}%`, tone: AMBER, big: true }] };
    if (probe === 'order') return { head: PROBE_NAME.order, lines: [{ text: '已经解好', value: '第 1 张' }, { text: '接着要看', value: '第 2 张' }, { text: '先解', value: bet, tone: AMBER, big: true }] };
    return { head: `剪掉第 ${ASKED + 1} 张`, lines: [{ text: '再放一遍' }, { text: '最先花的' }, { text: '你猜是', value: bet, tone: AMBER, big: true }] };
  }
  const kind = clip.plan[at], head = `第 ${at + 1} 张，${kind} 帧`;
  if (probe === 'order') return { head, lines: [{ text: '解开的次序', value: `第 ${order.indexOf(at) + 1} 个` }, { text: '要看它，依次解' }, { text: needed(clip.plan, at).map((i) => i + 1).join(', '), tone: AMBER, big: true }] };
  if (probe === 'cut') {
    const wrong = showing.wrong[at];
    return {
      head,
      lines: [
        s.lost.includes(at) ? { text: '这一张', value: '剪掉了', tone: CORAL } : wrong ? { text: '错了', value: `${thousands(wrong)} 个像素`, tone: CORAL } : { text: '这一张', value: '没有错', tone: GREEN },
        { text: '一共花了', value: `${bad.size} 张`, tone: bad.size ? CORAL : GREEN, big: true },
        ...(s.shown.cut ? [] : [{ text: s.lost.includes(ASKED) ? `不接回去，减到 ${MOST_SPOILED} 张` : `先把第 ${ASKED + 1} 张再剪掉`, tone: AMBER }]),
      ],
    };
  }
  return { head, lines: [{ text: '存整张', value: `${thousands(whole[at])} 字节` }, { text: '现在', value: `${thousands(clip.sizes[at])} 字节`, tone: TONE[kind] }, { text: '剩下', value: percent(clip.sizes[at], whole[at]), tone: TONE[kind], big: true }, ...(s.view === 'less' ? [{ text: '银幕上，灰色是没有差别' }] : [])] };
}
