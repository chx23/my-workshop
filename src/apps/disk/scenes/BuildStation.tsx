import { useMemo, useState } from 'react';
import { Knob } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Carry, type Dock } from '../../../platform/three/kit/handling.tsx';
import { SECTORS, TRACKS, trackOf } from '../engine/drive.ts';
import { INDEX_NAME, INDEXES, ORG_NAME, ORGS, type Plan } from '../engine/files.ts';
import { ASKED, BUCKETS, LOG_TRACK, RANGES, WINDOWS, work, type Report, type Task } from '../engine/job.ts';
import { between } from '../engine/people.ts';
import { cellsOf, clashes, LIMIT, ms, tracksOf, why, type DiskAction, type DiskState } from '../model.ts';
import { Console, HUES, Key, LiveBar, Monitor, Plate, TINT, title, usePart, type Pen } from './bench.tsx';
import { DriveUnit } from './DriveUnit.tsx';
import { DESK, FRONT, SCREEN } from './layout.ts';
import type { StationProps } from './PlayStation.tsx';
import { INK } from './Surface.tsx';

const TASKS: readonly { readonly id: Task; readonly name: string; readonly note: string }[] = [
  { id: 'single', name: `单查 ${ASKED.length} 人`, note: `分 ${WINDOWS} 次开文件，每次查 ${ASKED.length / WINDOWS} 人` },
  { id: 'range', name: `查一段 ${RANGES.length} 次`, note: `每次查一段学号，约 ${Math.round(RANGES.reduce((t, [lo, hi]) => t + between(lo, hi).length, 0) / RANGES.length)} 人` },
  { id: 'batch', name: '全体改一遍', note: '每个人加 2 学分，写回盘上' },
];

/** Breaks a sentence at the edge of the screen. */
function wrapped(pen: Pen, x: number, y: number, text: string, size: number, color: string, wide: number, lead: number) {
  const fit = Math.floor(wide / size);
  let line = '', used = 0;
  for (const ch of text) {
    const cost = ch.charCodeAt(0) < 256 ? 0.56 : 1;
    if (used + cost > fit && !'，。：'.includes(ch)) {
      pen.text(x, y, line, size, color);
      [line, used, y] = ['', 0, y + lead];
    }
    line += ch;
    used += cost;
  }
  pen.text(x, y, line, size, color);
}

function order(pen: Pen, w: number, r: Report | null, hit: readonly number[], running: boolean) {
  title(pen, '任务单', `限 ${ms(LIMIT, 0)} 毫秒`);
  TASKS.forEach((t, i) => {
    const y = 1.0 + i * 0.62;
    pen.text(0.22, y, t.name, 0.27, TINT.title, 'left', 700);
    pen.text(0.22, y + 0.29, t.note, 0.21, TINT.faint);
    if (!r) return;
    pen.text(w - 0.22, y, `${ms(r.spent[t.id], 0)}`, 0.29, TINT.title, 'right');
    pen.text(w - 1.2, y, r.wrong[t.id] ? `错 ${r.wrong[t.id]} 次` : '全对', 0.24, r.wrong[t.id] ? TINT.bad : TINT.good, 'right');
  });
  const y = 2.98, wide = w - 0.44, per = wide / (LIMIT * 1.6);
  pen.box(0.22, y - 0.12, wide, 0.24, '#14222b');
  pen.box(0.22 + LIMIT * per - 0.02, y - 0.2, 0.04, 0.4, TINT.gold, 0);
  if (r) {
    let x = 0.22;
    for (const k of ['seek', 'wait', 'transfer'] as const) {
      const d = Math.min(r.bill[k] * per, 0.22 + wide - x);
      pen.box(x, y - 0.12, d - 0.012, 0.24, HUES[k], 0.02);
      x += d;
    }
  }
  if (hit.length) wrapped(pen, 0.22, 3.42, `第 ${[...new Set(hit.map(trackOf))].join('、')} 道上放了两样东西，会互相盖掉`, 0.24, TINT.bad, wide, 0.33);
  else if (r) {
    const good = r.bill.total <= LIMIT;
    wrapped(pen, 0.22, 3.42, good ? `用了 ${ms(r.bill.total)} 毫秒，可以提交了` : `用了 ${ms(r.bill.total)} 毫秒。${why(r)}`, 0.24, good ? TINT.good : TINT.bad, wide, 0.33);
  } else if (!running) wrapped(pen, 0.22, 3.42, `每做完一件事，都要回第 ${LOG_TRACK} 道记一行日志`, 0.24, TINT.text, wide, 0.33);
}

const PITCH_X = 0.57, LANE = { back: -0.42, front: 0.34 } as const;
const slotX = (t: number) => (t - (TRACKS - 1) / 2) * PITCH_X;
/** Sixteen tracks laid out flat: files are put down on them like boxes on a shelf. */
function Rack({ plan, live, hit, dispatch }: { plan: Plan; live: boolean; hit: readonly number[]; dispatch: (a: DiskAction) => void }) {
  const long = tracksOf(plan), [over, setOver] = useState<string | null>(null);
  const [main, index] = useMemo((): [Dock[], Dock[]] => {
    const dock = (n: number, z: number) => Array.from({ length: TRACKS - n + 1 }, (_, t) => ({ id: String(t), at: [slotX(t + (n - 1) / 2), 0.26, z] as const, radius: 0.8 }));
    return [dock(long, LANE.back), dock(1, LANE.front)];
  }, [long]);
  const bad = new Set(hit.map(trackOf));
  const width = TRACKS * PITCH_X;
  const spot = over === null ? null : (([kind, t]) => ({ kind, t: Number(t) }))(over.split('/'));
  return (
    <group position={[FRONT[0] - 0.02, FRONT[1] + 0.1, FRONT[2] - 0.15]} rotation={[0.3, 0, 0]}>
      <Block mat="aluminium" tint="#6d7780" size={[width + 0.4, 0.2, 2.2]} position={[0, -0.1, 0.14]} bevel={0.05} />
      {Array.from({ length: TRACKS }, (_, t) => (
        <group key={t} position={[slotX(t), 0.02, 0]}>
          <Block mat="plastic" tint={t === LOG_TRACK ? '#26313a' : '#10181e'} size={[PITCH_X - 0.05, 0.03, 1.56]} bevel={0.01} cast={false} />
          <mesh position={[0, 0.022, 0.8]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[PITCH_X - 0.1, 0.07]} />
            <meshBasicMaterial color={bad.has(t) ? '#ff5a4a' : spot && t >= spot.t && t < spot.t + (spot.kind === 'main' ? long : 1) ? '#ffc65a' : '#2b3942'} toneMapped={false} />
          </mesh>
          <Engraving glow text={String(t)} height={0.32} weight={700} color={bad.has(t) ? '#ff9a8c' : '#e8f1f6'} position={[0, 0.0, 1.02]} rotation={[-Math.PI / 2, 0, 0]} />
        </group>
      ))}
      <Carry at={main[Math.min(plan.main, main.length - 1)].at} docks={main} disabled={!live} onOver={(d) => setOver(d && `main/${d}`)} onDrop={(d) => d && dispatch({ type: 'choose', patch: { main: Number(d) } })} onTap={() => dispatch({ type: 'choose', patch: { main: (plan.main + 1) % main.length } })}>
        {({ hot, held }) => <Box long={long} depth={0.68} tint={plan.org === 'hash' ? INK.bucket : INK.data} text={plan.org === 'hash' ? `${plan.buckets} 个桶` : '学生记录'} lit={hot || held} spare={plan.org === 'hash' ? long - Math.ceil(plan.buckets / SECTORS) : 0} />}
      </Carry>
      {plan.org === 'index' ? (
        <Carry at={[index[plan.indexTrack].at[0], plan.indexTrack === LOG_TRACK ? 0.58 : 0.26, LANE.front]} docks={index} disabled={!live} onOver={(d) => setOver(d && `index/${d}`)} onDrop={(d) => d && dispatch({ type: 'choose', patch: { indexTrack: Number(d) } })} onTap={() => dispatch({ type: 'choose', patch: { indexTrack: (plan.indexTrack + 1) % TRACKS } })}>
          {({ hot, held }) => <Box long={1} depth={0.68} tint={INK.index} text="索引" lit={hot || held} />}
        </Carry>
      ) : null}
      <group position={[slotX(LOG_TRACK), 0.2, LANE.front]}>
        <Box long={1} depth={0.68} tint="#8e9aa4" text="日志" lit={false} fixed />
      </group>
    </group>
  );
}
function Box({ long, depth, tint, text, lit, spare = 0, fixed = false }: { long: number; depth: number; tint: string; text: string; lit: boolean; /** Tracks at the end that only hold overflow blocks. */ spare?: number; fixed?: boolean }) {
  const w = long * PITCH_X - 0.05, own = (long - spare) * PITCH_X - 0.05, left = (own - w) / 2;
  return (
    <group>
      <Block mat={fixed ? 'aluminium' : 'ceramic'} tint={tint} size={[own, 0.3, depth]} position={[left, 0, 0]} bevel={0.05} />
      {spare ? (
        <>
          <Block mat="ceramic" tint={INK.overflow} size={[w - own, 0.3, depth]} position={[own / 2, 0, 0]} bevel={0.05} />
          <Engraving glow text="溢出块" height={0.33} weight={700} color="#05090c" position={[own / 2, 0.154, 0.1]} rotation={[-Math.PI / 2, 0, 0]} />
        </>
      ) : null}
      {fixed ? null : <Block mat="blackSteel" size={[Math.min(0.5, w * 0.6), 0.1, 0.14]} position={[0, 0.19, -depth / 2 + 0.13]} bevel={0.03} />}
      <Engraving glow text={text} height={0.33} weight={700} color="#05090c" position={[left, 0.154, 0.1]} rotation={[-Math.PI / 2, 0, 0]} />
      {lit ? (
        <mesh position={[0, 0.02, depth / 2 + 0.01]}>
          <planeGeometry args={[w * 0.92, 0.1]} />
          <meshBasicMaterial color="#fff3cf" toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

export function BuildStation({ state, dispatch, parts, live, active }: StationProps) {
  const s: DiskState = { ...state, act: 'build' }, { plan } = s;
  const run = active ? s.run : null, part = usePart(run);
  // the log has its track from the start, also before the first line is written
  const file = cellsOf(s), cells = useMemo(() => file.map((c, b) => c ?? (trackOf(b) === LOG_TRACK ? ({ kind: 'log' } as const) : null)), [file]);
  const hit = useMemo(() => clashes(plan), [plan]);
  const choose = (patch: Partial<Plan>) => () => dispatch({ type: 'choose', patch });
  const { width, height } = SCREEN;
  const running = run !== null && part < run.parts.length;
  // with a verdict on the page the end of a trial waits, but its account is complete
  const report = useMemo(() => state.report ?? (run && !running ? work(plan) : null), [state.report, run, running, plan]);
  return (
    <group>
      <DriveUnit parts={parts} cells={cells} rest={0} active={active} run={run} seen={NONE} wanted={run ? NONE : hit} />
      <Monitor position={SCREEN.at} rotation={SCREEN.turn} width={width} height={height} text="任务单" deps={[report, hit, running]} paint={(pen, w) => order(pen, w, report, hit, running)}>
        <LiveBar run={running ? run : null} part={0} x={-width / 2 + 0.22} y={height / 2 - 2.98} height={0.24} perUnit={(width - 0.44) / (LIMIT * 1.6)} digits={[width / 2 - 0.2, height / 2 - 3.5, 0.013]} size={0.4} />
      </Monitor>
      <Rack plan={plan} live={live} hit={hit} dispatch={dispatch} />
      <Console position={DESK.at} width={DESK.width} depth={DESK.depth}>
        {ORGS.map((o, i) => (
          <Key key={o} position={[-1.86 + i * 1.86, 0, -0.98]} width={1.7} depth={0.6} text={ORG_NAME[o]} on={plan.org === o} color={o === 'sequence' ? INK.data : o === 'index' ? INK.index : INK.bucket} disabled={!live} onPress={choose({ org: o })} />
        ))}
        {plan.org === 'hash' ? (
          <>
            <Knob position={[-1.75, 0.02, 0.42]} radius={0.48} steps={BUCKETS.length} value={(BUCKETS as readonly number[]).indexOf(plan.buckets) / (BUCKETS.length - 1)} disabled={!live} onChange={(v) => dispatch({ type: 'choose', patch: { buckets: BUCKETS[Math.round(v * (BUCKETS.length - 1))] } })} />
            <Plate position={[1.0, 0.06, -0.06]} width={3.0} height={0.4} color={INK.bucket} text={`分成 ${plan.buckets} 个桶`} />
          </>
        ) : plan.org === 'index' ? (
          INDEXES.map((k, i) => <Key key={k} position={[-1.39 + i * 2.78, 0, -0.1]} width={2.62} depth={0.6} text={`索引${INDEX_NAME[k]}`} on={plan.index === k} color={INK.index} disabled={!live} onPress={choose({ index: k })} />)
        ) : (
          <Plate position={[0, 0.06, -0.1]} width={5.3} height={0.36} text="按学号排好，从头读起" />
        )}
        <Key position={[plan.org === 'hash' ? 1.0 : 0, 0, 0.86]} width={plan.org === 'hash' ? 3.1 : 5.42} depth={0.66} text="试跑一遍" on={running} color="#ffc65a" disabled={!live} onPress={() => dispatch({ type: 'trial' })} />
      </Console>
    </group>
  );
}
const NONE: readonly number[] = [];
