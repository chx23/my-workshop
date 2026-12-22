import { useMemo, useState } from 'react';
import { Knob } from '../../../platform/three/kit/controls.tsx';
import { SECTORS, sectorOf, TRACKS, trackOf } from '../engine/drive.ts';
import { homeOf } from '../engine/files.ts';
import { personOf } from '../engine/people.ts';
import { cellsOf, hundredBill, ms, peopleAt, percent, wantedOf, WANTED, type DiskAction, type DiskState } from '../model.ts';
import { bar, Console, Key, legend, LiveBar, MemoryTray, Monitor, Plate, TINT, title, usePart } from './bench.tsx';
import { clock } from './clock.ts';
import { DriveUnit } from './DriveUnit.tsx';
import type { DiskParts } from './forge.ts';
import { DESK, FRONT, SCREEN } from './layout.ts';

export interface StationProps {
  readonly state: DiskState;
  readonly dispatch: (a: DiskAction) => void;
  readonly parts: DiskParts;
  /** The player may touch things. */
  readonly live: boolean;
  /** This is the bench in front of the player. */
  readonly active: boolean;
}

/** Longest single access there is, so every line fits. */
const LONGEST = 30 * 3000;
const BAR = { x: 1.62, w: 3.1 } as const;
const HUNDRED = 100 * 15.4 * 3000;
const rowY = (i: number) => 2.12 + i * 0.36;

function Account({ state, active }: { state: DiskState; active: boolean }) {
  const { lines } = state, { width, height } = SCREEN;
  const run = active ? state.run : null;
  const part = usePart(run);
  const want = wantedOf(state), block = homeOf(want.id), sum = hundredBill(state);
  const many = run?.what === 'hundred', all = state.found >= WANTED.length;
  const rows = many ? [] : lines.slice(run ? -2 : -3);
  const per = BAR.w / LONGEST;
  return (
    <Monitor
      position={SCREEN.at}
      rotation={SCREEN.turn}
      width={width}
      height={height}
      text={`找学号目录第块${want.name}${lines.map((l) => personOf(l.id)!.name).join('')}`}
      deps={[state.found, lines, run?.n, many, sum?.total, part]}
      paint={(pen, w) => {
        if (many) {
          pen.text(0.22, 0.42, '连读 100 块', 0.42, TINT.gold, 'left', 700);
          pen.text(0.22, 0.92, '位置是随机的，分散在整张盘上', 0.26, TINT.title);
          legend(pen, 0.22, 1.42);
          pen.text(w - 0.22, 2.72, '毫秒', 0.21, TINT.faint, 'right');
          pen.text(0.22, 3.4, '亮起来的是刚读过的块', 0.24, TINT.faint);
          return;
        }
        if (all) {
          pen.text(0.22, 0.42, '三个人都找到了', 0.42, TINT.gold, 'left', 700);
          pen.text(0.22, 0.92, sum ? `等盘片转 ${percent(sum.wait, sum.total)}，寻道 ${percent(sum.seek, sum.total)}` : '再连读 100 块，看平均要多久', 0.26, TINT.title);
          pen.text(0.22, 1.28, sum ? `真正在读只占 ${percent(sum.transfer, sum.total)}` : '按右下方的「连读 100 块」', 0.26, TINT.title);
        } else {
          title(pen, `找 ${want.name}`, `学号 ${want.id}`);
          pen.text(0.22, 0.92, `目录里写着：在第 ${block} 块`, 0.26, TINT.title);
          pen.text(0.22, 1.28, `${block} ÷ ${SECTORS} = ${trackOf(block)} 余 ${sectorOf(block)}，第 ${trackOf(block)} 道，第 ${sectorOf(block)} 扇区`, 0.26, TINT.title);
        }
        legend(pen, 0.22, 1.7);
        pen.text(w - 0.22, 1.7, '毫秒', 0.21, TINT.faint, 'right');
        rows.forEach((l, i) => {
          pen.text(0.22, rowY(i), l.right ? personOf(l.id)!.name : '读错了块', 0.24, l.right ? TINT.title : TINT.bad);
          bar(pen, BAR.x, rowY(i) - 0.11, 0.22, per, l.op);
          pen.text(w - 0.22, rowY(i), ms(l.op.seek + l.op.wait + l.op.transfer), 0.26, TINT.title, 'right');
        });
        if (!rows.length && !run) pen.text(0.22, rowY(0) + 0.06, '拖动磁头臂，松手后它自己走过去', 0.24, TINT.faint);
        if (sum) {
          pen.text(0.22, rowY(3) + 0.04, '百块平均', 0.24, TINT.gold);
          bar(pen, BAR.x, rowY(3) - 0.07, 0.22, per, { seek: sum.seek / 100, wait: sum.wait / 100, transfer: sum.transfer / 100 });
          pen.text(w - 0.22, rowY(3) + 0.04, ms(sum.total / 100), 0.26, TINT.gold, 'right');
        }
        pen.text(0.22, 3.82, '平均寻道 9 毫秒，一圈 8.3 毫秒', 0.21, TINT.faint);
      }}
    >
      {many ? (
        <LiveBar run={run} part={0} x={-width / 2 + 0.22} y={height / 2 - 2.05} height={0.4} perUnit={(width - 0.44) / HUNDRED} digits={[width / 2 - 1.0, height / 2 - 2.7, 0.013]} size={0.44} />
      ) : (
        <LiveBar run={run} part={0} x={-width / 2 + BAR.x} y={height / 2 - rowY(rows.length)} height={0.22} perUnit={per} digits={[width / 2 - 0.18, height / 2 - rowY(rows.length), 0.013]} size={0.3} />
      )}
    </Monitor>
  );
}

export function PlayStation({ state, dispatch, parts, live, active }: StationProps) {
  const { lines, aim } = state;
  const run = active ? state.run : null;
  const seen = useMemo(() => lines.map((l) => l.op.block), [lines]);
  const cells = cellsOf({ ...state, act: 'play' });
  const [held, setHeld] = useState<number | null>(null);
  const home = homeOf(wantedOf(state).id), done = state.found >= WANTED.length;
  const wanted = useMemo(() => (done ? [] : [home]), [home, done]);
  const last = lines[lines.length - 1];
  const tiles = useMemo(() => {
    if (!last || run) return [];
    return (peopleAt(cells, last.op.block) ?? []).map((p) => ({ key: `${state.runs}/${p.id}`, top: String(p.id), text: p.name, strong: p.id === last.id }));
  }, [cells, last, run, state.runs]);
  const at = held ?? aim ?? state.track, far = Math.abs(at - state.track);
  const go = (track: number, sector?: number, now = Math.round(clock.shown)) => dispatch({ type: 'seek', track, sector, now });
  return (
    <group>
      <DriveUnit
        parts={parts}
        cells={cells}
        rest={state.track}
        active={active}
        run={run}
        seen={seen}
        wanted={wanted}
        aim={aim}
        onAim={setHeld}
        onMove={live ? (track, now) => go(track, undefined, now) : undefined}
        onSector={live ? (block, now) => go(trackOf(block), sectorOf(block), now) : undefined}
      />
      <Account state={state} active={active} />
      <MemoryTray position={FRONT} slots={4} title="内存" tiles={tiles} />
      <Console position={DESK.at} width={DESK.width} depth={DESK.depth}>
        <Plate position={[0, 0.06, -1.02]} width={5.4} height={0.36} color={far ? TINT.gold : TINT.text} text={far ? `去第 ${at} 道，要跨 ${far} 道` : `磁头在第 ${state.track} 道`} />
        <Knob position={[-1.9, 0.02, 0.36]} radius={0.5} steps={TRACKS} value={at / (TRACKS - 1)} disabled={!live} onChange={(v) => dispatch({ type: 'aim', track: Math.round(v * (TRACKS - 1)) })} />
        <Key position={[0.95, 0, -0.14]} width={3.2} depth={0.66} text="去读这一道" on={run?.what === 'seek'} color="#ffc65a" disabled={!live} onPress={() => go(at)} />
        <Key position={[0.95, 0, 0.8]} width={3.2} depth={0.66} text="连读 100 块" on={run?.what === 'hundred'} disabled={!live || !state.found} onPress={() => dispatch({ type: 'hundred', now: Math.round(clock.shown) })} />
      </Console>
    </group>
  );
}
