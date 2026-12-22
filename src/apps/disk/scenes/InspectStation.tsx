import { useMemo } from 'react';
import { Knob } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Painting } from '../../../platform/three/kit/Painting.tsx';
import { bucketOf } from '../../../worlds/algo/engine/hashing.ts';
import { INDEX_NAME, INDEXES, mount, open, ORG_NAME, ORGS, type Org } from '../engine/files.ts';
import { BUCKETS } from '../engine/job.ts';
import { between, PER_BLOCK, personOf } from '../engine/people.ts';
import { survey } from '../engine/survey.ts';
import { blocksWith, cellsOf, fileOf, loads, ms, planOf, PROBE_NAME, PROBES, soughtOf, SPAN, SOUGHT, type DiskAction, type DiskState } from '../model.ts';
import { bar, Console, HUES, Key, legend, Monitor, penOn, Plate, TINT, title, usePart, type Pen } from './bench.tsx';
import { DriveUnit } from './DriveUnit.tsx';
import { DESK, FRONT, SCREEN } from './layout.ts';
import type { StationProps } from './PlayStation.tsx';
import { INK } from './Surface.tsx';

const ORG_INK: Readonly<Record<Org, string>> = { sequence: INK.data, index: INK.index, hash: INK.bucket };
/** How each kind goes about it. */
const HOW: Readonly<Record<'find' | 'range', Readonly<Record<Org, string>>>> = {
  find: { sequence: '从第一块开始，一块一块往后读', index: '先读索引，再去那一段里找', hash: '算出桶号，直接去那个桶' },
  range: { sequence: '从头读，读过 1595 才停', index: '从 1400 那一段读起，连着读', hash: '相邻学号不在一起，每个桶都要看' },
};

/** The person asked about, wherever this arrangement put them. */
export const askedOf = (s: DiskState): number => (s.probe === 'buckets' ? survey(planOf(s)).worst : s.last && s.probe === 'find' ? s.last.id : soughtOf(s).id);

function compare(pen: Pen, w: number, s: DiskState, part: number, org: Org) {
  const probe = s.probe as 'find' | 'range', open_ = s.shown[probe], bills = s.bills[probe], guess = s.guess[probe];
  const id = open_ ? SOUGHT[0] : soughtOf(s).id;
  const n = between(...SPAN).length;
  const running = s.run?.what === 'reveal';
  if (probe === 'find') {
    title(pen, `找 ${personOf(id)!.name}`, `学号 ${id}`);
  } else {
    title(pen, `找 ${SPAN[0]} 到 ${SPAN[1]}`, `${n} 人`);
  }
  const least = open_ ? ORGS.reduce((a, b) => (bills[b]!.reads < bills[a]!.reads ? b : a)) : null;
  pen.text(0.22, 0.94, open_ ? (guess === least ? `猜对了，${ORG_NAME[least!]}读得最少` : `读得最少的是${ORG_NAME[least!]}`) : running ? '同一张盘，三种放法各查一次' : guess ? `你猜${ORG_NAME[guess]}读得最少` : '哪种放法读的块最少？先选一种', 0.28, open_ && guess === least ? TINT.good : TINT.title);
  legend(pen, 0.22, 1.34);
  pen.text(w - 0.22, 1.34, '毫秒', 0.21, TINT.faint, 'right');
  const most = open_ ? Math.max(...ORGS.map((o) => bills[o]!.total)) : 1;
  ORGS.forEach((o, i) => {
    const y = 1.82 + i * 0.68, mine = o === (open_ || running ? org : guess);
    if (mine) pen.box(0.06, y - 0.24, 0.07, 0.62, ORG_INK[o], 0.02);
    pen.text(0.22, y, ORG_NAME[o], 0.27, mine ? TINT.title : TINT.text, 'left', 700);
    pen.text(0.22, y + 0.3, HOW[probe][o], 0.21, TINT.faint);
    if (guess === o) pen.text(w - 0.22, y + 0.3, '你猜的', 0.21, TINT.gold, 'right');
    const b = bills[o];
    if (open_ && b) {
      pen.text(2.25, y, `${b.reads} 块`, 0.3, o === least ? TINT.good : TINT.title, 'right', 700);
      bar(pen, 2.42, y - 0.12, 0.24, 2.5 / most, b);
      pen.text(w - 0.22, y, ms(b.total), 0.26, TINT.title, 'right');
    } else pen.text(2.25, y, running && part > i ? '查过了' : running && part === i ? '正在读' : '几块？', 0.27, running && part === i ? TINT.gold : TINT.faint, 'right');
  });
  const { last } = s;
  if (last && probe === 'find') {
    pen.box(0.12, 3.68, w - 0.24, 0.34, '#13222c');
    pen.text(0.22, 3.86, `${personOf(last.id)!.name}，${ORG_NAME[last.org]}：读 ${last.bill.reads} 块，${ms(last.bill.total)} 毫秒${last.org === 'index' ? (last.fromDisk ? '，连索引' : '，索引已在内存') : ''}`, 0.22, TINT.gold);
  } else if (open_ && probe === 'find') pen.text(0.22, 3.86, `全班平均：${ORGS.map((o) => survey(planOf(s, o)).reads.toFixed(1)).join('、')} 块（索引已在内存）`, 0.21, TINT.text);
  else if (open_) pen.text(0.22, 3.86, '哈希查一个最快，查一段反而最慢', 0.24, TINT.title);
}

function histogram(pen: Pen, w: number, s: DiskState) {
  const plan = planOf(s), n = loads(fileOf(plan)), look = survey(plan), { last } = s;
  pen.text(0.22, 0.42, `学号 ÷ ${s.buckets}，余数是桶号`, 0.4, TINT.gold, 'left', 700);
  pen.text(0.22, 0.94, look.used < s.buckets / 2 ? `${between(1000, 1999).length} 个人只落进 ${look.used} 个桶，别的桶空着` : `${between(1000, 1999).length} 个人分在 ${look.used} 个桶里`, 0.28, look.overflow ? TINT.bad : TINT.title);
  const top = Math.max(...n, 6), left = 0.62, wide = w - left - 0.24, base = 2.98, high = 1.6, each = wide / n.length;
  const y = (v: number) => base - (v / top) * high;
  for (let i = 0; i < n.length; i += 1) {
    const fits = Math.min(n[i], PER_BLOCK);
    pen.box(left + i * each, base + 0.02, each - 0.02, 0.03, '#2a3b46', 0);
    pen.box(left + i * each, y(fits), each - 0.02, base - y(fits), INK.bucket, 0.01);
    if (n[i] > PER_BLOCK) pen.box(left + i * each, y(n[i]), each - 0.02, y(PER_BLOCK) - y(n[i]) - 0.015, INK.overflow, 0.01);
  }
  pen.box(left - 0.06, y(PER_BLOCK) - 0.008, wide + 0.1, 0.016, '#e9f3f8', 0);
  pen.text(left - 0.1, y(PER_BLOCK), `${PER_BLOCK} 人`, 0.21, TINT.text, 'right');
  if (top > 8) pen.text(left - 0.1, y(top), String(top), 0.21, INK.overflow, 'right');
  pen.text(left, base + 0.2, '0', 0.21, TINT.faint);
  pen.text(w - 0.24, base + 0.2, `桶号 ${n.length - 1}`, 0.21, TINT.faint, 'right');
  pen.text(left + wide / 2, base + 0.2, `一个桶占 1 块，装 ${PER_BLOCK} 人`, 0.21, TINT.faint, 'center');
  pen.text(0.22, 3.52, `平均读 ${look.reads.toFixed(1)} 块找到人，溢出 ${look.overflow} 块`, 0.25, look.overflow > 8 ? TINT.bad : TINT.good);
  if (last) pen.text(0.22, 3.86, `找${personOf(last.id)!.name}：读了 ${last.bill.reads} 块，${ms(last.bill.total)} 毫秒`, 0.25, TINT.gold);
  else pen.text(0.22, 3.86, look.most > 1 ? '按「找最慢的人」，看磁头顺着链跑' : '按「找最慢的人」，看看还慢不慢', 0.22, TINT.faint);
}

const STICK = { w: 9.0, h: 1.4 } as const;
/** What main memory holds: the index of an open file, or the one division a hashed file needs. */
function Memory({ s, org, blank }: { s: DiskState; org: Org; blank: boolean }) {
  const id = askedOf(s), name = personOf(id)!.name;
  const file = fileOf(planOf(s, 'index')), entries = useMemo(() => open(mount(file), file)!, [file]);
  const kept = s.loaded && s.probe !== 'buckets', plan = planOf(s);
  const hit = entries.findIndex((e) => e.last >= id);
  return (
    <group position={[...FRONT]} rotation={[0.3, 0, 0]}>
      <Block mat="plastic" tint="#12321f" size={[STICK.w + 0.24, 0.12, STICK.h + 0.24]} position={[0, -0.02, 0]} bevel={0.03} />
      <group position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <Painting lit width={STICK.w} height={STICK.h} px={150} text={`内存${name}`} deps={[org, blank, kept, entries, id, s.probe, s.buckets, s.shown.find]} draw={(c, w, h) => {
          c.fillStyle = '#071810';
          c.fillRect(0, 0, w, h);
          const pen = penOn(c, w / STICK.w);
          pen.text(0.18, 0.3, '内存', 0.3, '#cfe9d8', 'left', 700);
          if (blank) {
            pen.text(0.18, 0.92, '先选一种放法，再看它要在内存里记什么', 0.36, TINT.text, 'left', 700);
          } else if (org === 'hash') {
            pen.text(1.1, 0.3, '不用查表，算一次除法', 0.27, TINT.text);
            const no = bucketOf(id, plan.buckets);
            pen.text(0.18, 0.92, s.probe === 'range' ? `每个学号都要除一次：余数从 0 到 ${plan.buckets - 1} 全都有` : `${id} ÷ ${plan.buckets} = ${Math.floor(id / plan.buckets)} 余 ${no}，去第 ${no} 号桶找${name}`, 0.36, INK.bucket, 'left', 700);
          } else if (org === 'sequence') {
            pen.text(1.1, 0.3, '什么也不记', 0.27, TINT.text);
            pen.text(0.18, 0.92, '不知道人在哪一块，只能从第一块读起', 0.36, INK.data, 'left', 700);
          } else if (!kept) {
            pen.text(1.1, 0.3, '还没有索引', 0.27, TINT.text);
            pen.text(0.18, 0.92, `要先从第 2 道把索引读进来，一共 ${file.index.count} 块`, 0.36, INK.index, 'left', 700);
          } else {
            pen.text(1.1, 0.3, plan.index === 'dense' ? `索引在内存里：${entries.length} 人，每人一项` : `索引在内存里：${entries.length} 段，每段记最后一个学号`, 0.27, TINT.text);
            if (plan.index === 'dense') {
              const each = (STICK.w - 0.36) / 68;
              entries.forEach((_, i) => pen.box(0.18 + (i % 68) * each, 0.58 + Math.floor(i / 68) * 0.3, each - 0.03, 0.25, i === hit && s.probe === 'find' ? TINT.gold : '#6a57a6', 0.02));
              pen.text(STICK.w - 0.18, 1.32, `${id} 在第 ${entries[hit].block} 块`, 0.24, TINT.gold, 'right');
            } else {
              const each = (STICK.w - 0.36) / entries.length;
              entries.forEach((e, i) => {
                const on = i === hit && s.probe === 'find';
                pen.box(0.18 + i * each, 0.56, each - 0.08, 0.82, on ? TINT.gold : '#2c2450', 0.06);
                pen.text(0.18 + i * each + (each - 0.08) / 2, 0.79, `到 ${e.last}`, 0.3, on ? '#1c1405' : '#d9ccff', 'center', 700);
                pen.text(0.18 + i * each + (each - 0.08) / 2, 1.15, `第 ${e.block} 块起`, 0.22, on ? '#1c1405' : '#b9a9ec', 'center');
              });
            }
          }
        }} />
      </group>
      <Block mat="brass" size={[STICK.w - 0.4, 0.05, 0.16]} position={[0, 0.0, STICK.h / 2 + 0.2]} bevel={0.02} />
    </group>
  );
}

export function InspectStation({ state, dispatch, parts, live, active }: StationProps) {
  const s: DiskState = { ...state, act: 'inspect' };
  const run = active ? s.run : null, part = usePart(run);
  const org = run?.parts[part]?.org ?? s.org;
  const cells = cellsOf(s, org), id = askedOf(s), { probe } = s;
  // before the answer a key is only down once the player has picked it
  const guess = probe === 'buckets' ? null : s.guess[probe], picked = run || probe === 'buckets' || s.shown[probe] ? org : guess;
  const wanted = useMemo(() => (probe === 'range' ? blocksWith(cells, SPAN[0], SPAN[1]) : blocksWith(cells, id)), [cells, probe, id]);
  const go = (a: DiskAction) => () => dispatch(a);
  return (
    <group>
      <DriveUnit parts={parts} cells={cells} rest={0} active={active} run={run} seen={NONE} wanted={run ? NONE : wanted} />
      <Monitor
        position={SCREEN.at}
        rotation={SCREEN.turn}
        width={SCREEN.width}
        height={SCREEN.height}
        text={SOUGHT.map((x) => personOf(x)!.name).join('') + personOf(id)!.name}
        deps={[probe, s.org, org, s.shown, s.guess, s.last, s.buckets, s.run?.n, part, s.sought, s.index]}
        paint={(pen, w) => (probe === 'buckets' ? histogram(pen, w, s) : compare(pen, w, s, part, org))}
      />
      <Memory s={s} org={org} blank={picked === null} />
      <Console position={DESK.at} width={DESK.width} depth={DESK.depth}>
        {PROBES.map((p, i) => (
          <Key key={p} position={[-1.86 + i * 1.86, 0, -0.98]} width={1.7} depth={0.6} text={PROBE_NAME[p]} on={probe === p} color={s.shown[p] ? '#7cf0b0' : '#ffc65a'} disabled={!live} onPress={go({ type: 'probe', probe: p })} />
        ))}
        {probe === 'buckets' ? (
          <>
            <Knob position={[-1.75, 0.02, 0.42]} radius={0.48} steps={BUCKETS.length} value={(BUCKETS as readonly number[]).indexOf(s.buckets) / (BUCKETS.length - 1)} disabled={!live} onChange={(v) => dispatch({ type: 'buckets', value: BUCKETS[Math.round(v * (BUCKETS.length - 1))] })} />
            <Plate position={[1.0, 0.06, -0.06]} width={3.0} height={0.4} color={INK.bucket} text={`分成 ${s.buckets} 个桶`} />
            <Key position={[1.0, 0, 0.86]} width={3.1} depth={0.66} text="找最慢的人" on={run !== null} color="#ffc65a" disabled={!live} onPress={go({ type: 'again' })} />
          </>
        ) : (
          <>
            {ORGS.map((o, i) => (
              <Key key={o} position={[-1.86 + i * 1.86, 0, -0.1]} width={1.7} depth={0.6} text={ORG_NAME[o]} on={picked === o} color={ORG_INK[o]} disabled={!live} onPress={go({ type: 'org', org: o })} />
            ))}
            {!s.shown[probe] ? (
              <Key position={[0, 0, 0.84]} width={5.42} depth={0.66} text={run ? '正在查' : guess ? `我猜${ORG_NAME[guess]}最少，揭晓` : '先选一种，再揭晓'} on={run !== null} color="#ffc65a" disabled={!live || !guess} onPress={go({ type: 'reveal' })} />
            ) : probe === 'find' ? (
              <>
                <Key position={[s.org === 'index' ? -1.71 : 0, 0, 0.84]} width={s.org === 'index' ? 2.0 : 5.42} depth={0.66} text="再找一个人" on={run !== null} color="#ffc65a" disabled={!live} onPress={go({ type: 'again' })} />
                {s.org === 'index' ? (
                  <>
                    <Key position={[0.3, 0, 0.84]} width={1.72} depth={0.66} text={INDEX_NAME[s.index]} color={INK.index} on disabled={!live} onPress={go({ type: 'index', kind: INDEXES[1 - INDEXES.indexOf(s.index)] })} />
                    <Key position={[2.02, 0, 0.84]} width={1.38} depth={0.66} text="断电" disabled={!live || !s.loaded} color={HUES.seek} onPress={go({ type: 'power' })} />
                  </>
                ) : null}
              </>
            ) : (
              <Plate position={[0, 0.06, 0.84]} width={5.3} height={0.36} text="白色的块里有这段人，换种放法看看" />
            )}
          </>
        )}
      </Console>
    </group>
  );
}
const NONE: readonly number[] = [];
