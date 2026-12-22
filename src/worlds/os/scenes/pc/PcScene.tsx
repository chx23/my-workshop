import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { carriedAs } from '../../../../platform/relics.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { CORRECT_BOOT, KERNEL_BANNER, KERNEL_LOAD, RAM_END, powerOn, runBoot, type BootRun } from '../../engine/boot.ts';
import { PSTATE_NAMES, describeEvent, replayDrill, runningPid } from '../../engine/process.ts';
import { focusRound } from '../../levels/common.ts';
import { O01_ROUNDS, createO01State, type O01Action, type O01State } from '../../levels/O01.runtime.ts';
import { O02_EVENTS, O02_NAMES, O02_PIDS, createO02State, type O02Action, type O02State } from '../../levels/O02.runtime.ts';
import { RoomPower } from '../parts.tsx';
import { Cpu, Fetch, Flight, Marks, PowerButton, Rom } from './Boot.tsx';
import { Case } from './Case.tsx';
import { Disk } from './Disk.tsx';
import { PC_SET } from './layout.ts';
import { Memory } from './Memory.tsx';
import { bootLength, bootMoment, born, lifeOf, memoryDots, type BootMoment } from './pcMath.ts';
import { Monitor, Room, type ScreenLine } from './Room.tsx';
import { Yard } from './Yard.tsx';

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(3, '0')}`;
const IDLE = () => undefined;

/** Plays a finished boot in time. The state only changes when something new has happened. */
function useBoot(run: BootRun | null, tick: number) {
  const t = useRef(run && tick === 0 ? 1e3 : 0);
  const seen = useRef(tick);
  const now = useRef<BootMoment | null>(run ? bootMoment(run, 1e3) : null);
  const [shown, setShown] = useState<BootMoment | null>(now.current);
  if (seen.current !== tick) {
    seen.current = tick;
    t.current = stageBridge.motionReduced() ? 1e3 : 0;
    now.current = run ? bootMoment(run, t.current) : null;
  }
  // back in the first act without a boot of one's own: the machine is off again
  if (!run) now.current = null;
  useEffect(() => setShown(now.current), [run, tick]);
  useFrame((_, dt) => {
    if (!run || t.current > bootLength(run) + 1) return;
    t.current += Math.min(dt, 0.05);
    const m = bootMoment(run, t.current);
    now.current = m;
    setShown((old) => {
      if (old && old.landed === m.landed && old.jumped === m.jumped && old.printed === m.printed && old.tested === m.tested && old.over === m.over && old.flying?.index === m.flying?.index) return old;
      if (old && m.landed > old.landed) sfx('relay', { gain: 0.5, pitch: 0.9 + m.landed * 0.06 });
      if (old && m.printed > old.printed) sfx('tick', { gain: 0.6, pitch: 1.3 });
      if (old && m.over && !old.over) sfx(run.ok ? 'arrive' : 'error', { gain: 0.7 });
      return m;
    });
  });
  return { shown: run ? shown : null, now };
}

function bootLines(s: O01State, run: BootRun | null, m: BootMoment | null): ScreenLine[] {
  if (s.round === 0) {
    if (s.pick === null) return [{ text: '电源刚按下，内存还是空的。', tone: 'dim' }, { text: '第一条指令从哪里取？' }, { text: '点一个部件，猜一猜。', tone: 'dim' }];
    const on = powerOn();
    const why = s.pick === 'ram' ? `内存刚通电，有内容的字是 ${on.ramWordsInUse} 个。` : s.pick === 'disk' ? '处理器不能直接执行磁盘上的内容。' : '断电也不丢，所以自检和引导程序住在这里。';
    return [{ text: `处理器复位，PC = ${hex(on.pc)}` , tone: 'gold' }, { text: `${hex(on.pc)} 落在 ROM。`, tone: s.pick === on.firstFetchFrom ? 'good' : 'plain' }, { text: why, tone: s.pick === on.firstFetchFrom ? 'plain' : 'bad' }];
  }
  if (!run || !m) return [{ text: '引导程序在等四个数：' }, { text: '读哪些，装到哪，跳到哪。', tone: 'dim' }, { text: `内核写明：装在 ${hex(KERNEL_LOAD)}，从 ${hex(KERNEL_LOAD)} 开始跑。`, tone: 'gold' }];
  const lines: ScreenLine[] = [{ text: m.tested ? `自检通过，内存 ${RAM_END + 1} 字全空。` : '正在自检……', tone: 'dim' }];
  if (run.copies.length === 0) return m.tested ? [...lines, { text: run.message, tone: 'bad' }] : lines;
  if (!m.tested) return lines;
  const c = run.copies[m.flying?.index ?? Math.max(0, m.landed - 1)];
  if (!m.jumped) return [...lines, { text: `${c.sector} 号扇区装到 ${hex(c.addr)}` }, { text: `已搬 ${m.landed} / ${run.copies.length} 个扇区`, tone: 'gold' }];
  const out: ScreenLine[] = [...lines, { text: `搬了 ${run.copies.length} 个扇区，跳到 ${hex(s.booted!.entry)}` }];
  if (m.printed) out.push({ text: run.output.slice(0, m.printed), tone: run.output === KERNEL_BANNER ? 'good' : 'plain', big: true });
  if (m.over && !run.ok) out.push({ text: run.message, tone: 'bad' });
  return out;
}

/**
 * One opened computer for both acts. First the player gets the system into its empty memory; then
 * the programs it starts live between memory, processor and disk of the very same machine.
 */
export function PcScene({ dispatch, phase, quality, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, closing, handingOver, carried } = chapter;
  const a = useMemo(() => (acts[0]?.state as O01State | undefined) ?? createO01State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as O02State | undefined) ?? createO02State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const boot = index === 0 ? (dispatch as (x: O01Action) => void) : IDLE;
  const move = index === 1 ? (dispatch as (x: O02Action) => void) : IDLE;
  const second = index === 1;

  const run = useMemo(() => {
    if (!second) return a.booted ? runBoot(a.booted) : null;
    // the second act needs a running system, also for a visitor who starts there
    const own = runBoot(a.booted ?? a.cfg);
    return own.ok ? own : runBoot(CORRECT_BOOT);
  }, [a.booted, a.cfg, second]);
  const { shown, now } = useBoot(run, second ? 0 : a.bootTick);
  const landed = second ? run!.copies.length : (shown?.landed ?? 0);
  const dots = useMemo(() => memoryDots(run?.copies ?? [], landed), [run, landed]);
  const busy = Boolean(run && shown && !shown.over && !second);
  const alive = second || Boolean(shown?.over && run?.ok);

  const level = second || alive ? 1 : shown ? (shown.over ? 0.62 : 0.8) : a.pick !== null || a.round > 0 ? 0.42 : 0;
  const power = useSpring(level, 9, 5.4);
  const light = useMemo(() => () => ({ sun: 0.24 + 0.76 * power.current, lamp: Math.max(0, power.current) ** 1.4, fill: 0.46 + 0.54 * power.current }), [power]);

  // the closing scene plays the player's own schedule over and over
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!closing || stageBridge.motionReduced()) return;
    setStep(0);
    const id = window.setInterval(() => setStep((k) => (k + 1) % (b.log.length + 4)), 1150);
    return () => window.clearInterval(id);
  }, [closing, b.log.length]);
  const log = useMemo(() => (closing && !stageBridge.motionReduced() ? b.log.slice(0, step) : b.log), [closing, b.log, step]);
  const drill = useMemo(() => replayDrill(O02_PIDS, O02_EVENTS, log).state, [log]);
  const people = second || handingOver;
  const runner = runningPid(drill);
  const hero = b.selected ?? O02_PIDS[0];

  const failed = grade && !grade.passed && !second ? focusRound(grade.focus) : null;
  const cards = O01_ROUNDS.map((r, i) => ({ label: r.label, state: failed === i ? ('fail' as const) : (i === 0 ? a.pick !== null : a.booted !== null && run?.ok) ? ('done' as const) : ('todo' as const) }));

  const picture = carriedAs(carried, 'picture');
  const event = O02_EVENTS[drill.next];
  const screen = useMemo<{ title: string; lines: ScreenLine[] }>(() => {
    if (!second) return { title: a.round === 0 ? '上电第一步' : '引导程序', lines: bootLines(a, run, shown) };
    if (closing) return { title: `重放你的调度：第 ${Math.min(log.length, b.log.length)} 步，共 ${b.log.length} 步`, lines: [{ text: `${hero}　${O02_NAMES[hero]}`, tone: 'gold' }, { text: lifeOf(b.log, hero).map((s) => PSTATE_NAMES[s]).join('，') }, { text: '点一个机器人，看它的一生。', tone: 'dim' }] };
    if (!event) return { title: '都退出了。点机器人，换一个带走', lines: [{ text: `你带走 ${hero}：${lifeOf(b.log, hero).map((s) => PSTATE_NAMES[s]).join('，')}`, tone: 'gold' }] };
    const title = `第 ${drill.next + 1} 件事，共 ${O02_EVENTS.length} 件`;
    return { title, lines: b.lastError ? [{ text: '这一步走不通。', tone: 'bad' }, { text: b.lastError, tone: 'plain' }] : [{ text: describeEvent(drill, event) }] };
  }, [second, a, run, shown, closing, log.length, b, hero, event, drill]);
  const drawing = second ? log.filter((m) => m.pid === 'P1' && m.to === 'running').length / 2 : 0;

  const cpuLines = useMemo(() => {
    if (second) return [{ text: runner ? `${runner} 在运行` : '空着', size: 0.42, color: runner ? '#ffc46a' : '#8a7a5c' }];
    const pc = shown?.jumped && a.booted ? a.booted.entry : powerOn().pc;
    return [{ text: a.round === 0 && a.pick === null ? 'PC = ?' : `PC = ${hex(pc)}`, size: 0.42, color: '#ffc46a' }];
  }, [second, runner, shown?.jumped, a]);

  return (
    <group>
      <RoomPower set={PC_SET} tier={quality} level={light} />
      <Room power={power} />
      <Case power={power} />
      <Monitor title={screen.title} lines={screen.lines} on={level > 0} picture={second ? picture : null} drawn={drawing} />
      {second ? null : <group position={[-7.0, 1.32, -6.5]} scale={1.24}><CardBoard position={[0, 0, 0]} rotation={[-0.42, 0.16, 0]} cards={cards} value={a.round} live={live && !second} onPick={(i) => boot({ type: 'selectRound', index: i })} /></group>}
      <Rom printed={!second} live={live && !second} ask={!second && a.round === 0} chosen={a.pick === 'rom'} lit={!second && (a.pick !== null || busy)} refuse={!second && run?.stage === 'copy' && Boolean(shown?.tested)} onPick={() => (sfx('press'), boot({ type: 'pick', region: 'rom' }))} />
      <Memory
        dots={dots}
        live={live && !second}
        ask={!second && a.round === 0}
        chosen={!second && a.round === 0 && a.pick === 'ram'}
        wrong={!second && a.round === 0 && a.pick === 'ram'}
        owners={people ? O02_PIDS.filter((p) => born(p, drill.next) && drill.states[p] !== 'terminated') : []}
        onPick={() => (sfx('press'), boot({ type: 'pick', region: 'ram' }))}
      />
      <Disk
        start={a.cfg.startSector}
        count={a.cfg.sectorCount}
        shown={!second && a.round === 1}
        named={!second}
        live={live && !second}
        ask={!second && a.round === 0}
        wrong={!second && a.round === 0 && a.pick === 'disk'}
        reading={busy && shown?.flying && run ? run.copies[shown.flying.index].sector : null}
        spin={people && drill.waitQueue.length > 0}
        onPick={() => (sfx('press'), boot({ type: 'pick', region: 'disk' }))}
        onRange={(r) => {
          boot({ type: 'set', field: 'startSector', value: r.startSector });
          boot({ type: 'set', field: 'sectorCount', value: r.sectorCount });
        }}
      />
      <Cpu lines={cpuLines} busy={busy || Boolean(second && runner)} plain={!runner || !second} />
      <Fetch on={!second && !shown?.jumped && (busy || a.pick !== null) && !alive} />
      {!second && !handingOver ? (
        <group>
          {a.round === 1 ? <Marks load={a.cfg.loadAddr} entry={a.cfg.entry} live={live} onLoad={(value) => boot({ type: 'set', field: 'loadAddr', value })} onEntry={(value) => boot({ type: 'set', field: 'entry', value })} /> : null}
          <PowerButton
            on={alive}
            disabled={!live || (a.round === 0 && a.pick === null)}
            text={a.round === 0 ? (a.pick === null ? '先猜一个' : '往下走') : a.booted ? '再开一次' : '开机'}
            onPress={() => boot(a.round === 0 ? { type: 'selectRound', index: 1 } : { type: 'boot' })}
          />
        </group>
      ) : null}
      <Flight run={!second ? run : null} at={() => now.current} />
      <Yard state={b} log={log} states={drill.states} next={drill.next} live={live && second} shown={people} named={people} closing={closing || !event} dispatch={move} />
    </group>
  );
}
