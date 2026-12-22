import { describe, expect, it } from 'vitest';
import disk from '../../src/apps/disk/index.tsx';
import { access, billOf, BLOCKS, blockAt, Drive, endOf, FORMULA, hundred, PASS, phaseAt, SECTORS, sectorOf, seekTime, toMs, TRACKS, trackOf, TURN, waitFor } from '../../src/apps/disk/engine/drive.ts';
import { build, find, findRange, homeOf, INDEXES, mount, open, ORGS, pieceAt, scattered, SEGMENT, updateAll, type Plan } from '../../src/apps/disk/engine/files.ts';
import { ASKED, BUCKETS, LOG_TRACK, plans, RANGES, work } from '../../src/apps/disk/engine/job.ts';
import { between, PEOPLE, PER_BLOCK } from '../../src/apps/disk/engine/people.ts';
import { survey } from '../../src/apps/disk/engine/survey.ts';
import { blocksWith, cellsOf, clashes, enter, fileOf, findings, hundredBill, LIMIT, loads, planOf, reduce, restore, serialize, SOUGHT, SPAN, tracksOf, verdict, WANTED, wantedOf, type DiskAction, type DiskState } from '../../src/apps/disk/model.ts';
import { film, momentAt, secondsOf, slowOf, stageAt, trackAt } from '../../src/apps/disk/scenes/clock.ts';
import { ARM, armAngle, blockUnder, headAt, middleOf, PIVOT, trackUnder, turnOf } from '../../src/apps/disk/scenes/layout.ts';
import { trace } from '../../src/apps/disk/trace.ts';
import { bucketOf } from '../../src/worlds/algo/engine/hashing.ts';
import { loadAdder } from '../../src/worlds/registry.ts';

const run = (s: DiskState, ...actions: DiskAction[]) => actions.reduce(reduce, s);
/** Every action, and the end of whatever it started. */
const play = (s: DiskState, ...actions: DiskAction[]) => actions.reduce((t, a) => reduce(reduce(t, a), { type: 'tick' }), s);
const PLAN: Plan = { org: 'index', main: 6, index: 'partial', indexTrack: 4, buckets: 41 };
const EVERY: readonly Plan[] = ORGS.flatMap((org) => INDEXES.flatMap((index) => BUCKETS.map((buckets) => ({ ...PLAN, org, index, buckets, main: 0, indexTrack: 15 }))));

describe('the drive', () => {
  it('has the times of a 7200 drive with an average seek of 9 ms', () => {
    expect(toMs(TURN)).toBeCloseTo(60_000 / 7200, 9);
    expect(toMs(FORMULA.seek)).toBeCloseTo(9, 9);
    expect(toMs(FORMULA.wait)).toBeCloseTo(4.1667, 3);
    for (const v of [TURN, PASS, seekTime(1), seekTime(15)]) expect(Number.isInteger(v)).toBe(true);
  });
  it('agrees with theory when every pair of tracks and every moment of a turn is tried', () => {
    let far = 0, seek = 0;
    for (let a = 0; a < TRACKS; a += 1) for (let b = 0; b < TRACKS; b += 1) {
      far += Math.abs(a - b);
      seek += access(a, 0, blockAt(b, 0), 'other').seek;
    }
    expect(far / TRACKS ** 2).toBeCloseTo(FORMULA.tracks, 9);
    expect(Math.abs(FORMULA.tracks - TRACKS / 3)).toBeLessThan(0.03);
    expect(seek / TRACKS ** 2).toBeCloseTo(FORMULA.seek, 6);
    let wait = 0;
    for (let t = 0; t < TURN; t += 1) wait += waitFor(t % SECTORS, t);
    // half a turn; half a step less because the clock counts whole steps
    expect(Math.abs(wait / TURN - FORMULA.wait)).toBeLessThan(1);
  });
  it('comes close to theory in the hundred requests the player watches', () => {
    for (const [from, start] of [[0, 0], [7, 12_345], [13, 99_991]]) {
      const b = billOf(hundred(from, start));
      expect(b.reads).toBe(100);
      expect(Math.abs(b.seek / 100 / FORMULA.seek - 1)).toBeLessThan(0.12);
      expect(Math.abs(b.wait / 100 / FORMULA.wait - 1)).toBeLessThan(0.12);
      expect(b.transfer / 100).toBe(FORMULA.transfer);
    }
  });
  it('always starts to read when the start of the sector is under the head', () => {
    const d = new Drive<string>(Array.from({ length: BLOCKS }, (_, i) => String(i)));
    for (let i = 0; i < 400; i += 1) {
      const block = (i * 61 + 7) % BLOCKS;
      expect(d.read(block, 'other')).toBe(String(block));
      const o = d.ops[i];
      expect(phaseAt(o.start + o.seek + o.wait)).toBe(sectorOf(block) * PASS);
      expect(o.wait).toBeLessThan(TURN);
      if (i) expect(o.start).toBe(endOf(d.ops[i - 1]));
      expect(o.from).toBe(i ? trackOf(d.ops[i - 1].block) : 0);
    }
    expect(d.clock).toBe(billOf(d.ops).total);
  });
  it('reads a whole track in one turn', () => {
    const d = new Drive<null>(Array.from({ length: BLOCKS }, () => null));
    for (let s = 0; s < SECTORS; s += 1) d.read(blockAt(0, s), 'other');
    expect(billOf(d.ops)).toMatchObject({ seek: 0, wait: 0, transfer: TURN });
    expect(() => d.read(BLOCKS, 'other')).toThrow();
  });
});

describe('buckets of the lecture', () => {
  it('puts the employee of page 43 where the slide puts it', () => {
    let key = 0;
    for (const c of '25X3Z') key = key * 256 + c.charCodeAt(0);
    expect(key).toBe(215_643_337_562);
    expect(bucketOf(key, 40)).toBe(2);
  });
  it('lets 14, 54 and 94 meet in 40 buckets and part in 41 (pages 44 and 47)', () => {
    expect([14, 54, 94].map((k) => bucketOf(k, 40))).toEqual([14, 14, 14]);
    expect([54, 94, 14].map((k) => bucketOf(k, 41))).toEqual([13, 12, 14]);
  });
  it('bunches multiples of five in 40 buckets (page 45), and this class is all multiples of five', () => {
    expect(PEOPLE.every((p) => p.id % 5 === 0)).toBe(true);
    expect([...new Set(PEOPLE.map((p) => bucketOf(p.id, 40)))].sort((a, b) => a - b)).toEqual([0, 5, 10, 15, 20, 25, 30, 35]);
    for (const b of BUCKETS) expect(survey({ ...PLAN, org: 'hash', buckets: b }).used).toBe(b % 5 ? b : b / 5);
  });
});

describe('three ways to keep a file', () => {
  it('finds everybody by reading blocks, and nobody who is not there', () => {
    for (const plan of EVERY) {
      const file = build(plan);
      expect(file.spill + file.clash.length).toBe(0);
      const memory = open(mount(file), file);
      for (const p of PEOPLE) {
        const d = mount(file), got = find(d, file, p.id, memory);
        expect(got).toEqual(p);
        // the last block read is where the record lies
        expect(blocksWith(file.cells, p.id)).toEqual([d.ops[d.ops.length - 1].block]);
      }
      for (const id of [999, 1003, 1800]) expect(find(mount(file), file, id, memory)).toBeNull();
    }
  });
  it('knows only what it has read: a blank disk gives nothing', () => {
    for (const org of ORGS) {
      const file = build({ ...PLAN, org });
      const blank = new Drive<never>(Array.from({ length: BLOCKS }, () => null));
      expect(find(blank, file, PEOPLE[3].id, null)).toBeNull();
      expect(findRange(blank, file, 1100, 1200, null)).toEqual([]);
    }
  });
  it('answers a range in full, whatever the organisation', () => {
    for (const plan of EVERY) for (const [lo, hi] of [SPAN, ...RANGES, [1000, 1999], [1201, 1203]] as const) {
      const file = build(plan), d = mount(file);
      expect(findRange(d, file, lo, hi, open(d, file))).toEqual(between(lo, hi));
    }
  });
  it('is quickest for one person when hashed and slowest for a range', () => {
    const reads = (org: Plan['org']) => {
      const file = build(planOf(restore(), org)), d = mount(file);
      findRange(d, file, ...SPAN, open(d, file));
      return billOf(d.ops);
    };
    const [seq, idx, hash] = ORGS.map(reads);
    expect(hash.reads).toBe(41);
    expect(hash.reads).toBeGreaterThan(seq.reads);
    expect(seq.reads).toBeGreaterThan(idx.reads);
    expect(hash.total).toBeGreaterThan(seq.total);
    expect(seq.total).toBeGreaterThan(idx.total);
    const one = ORGS.map((org) => survey(planOf(restore(), org)));
    expect(one[2].reads).toBe(1);
    expect(one[1].reads).toBeGreaterThan(1);
    expect(one[0].reads).toBeGreaterThan(5 * one[1].reads);
  });
  it('keeps the last number of each segment in a partial index, as page 34 does', () => {
    const file = build(PLAN), memory = open(mount(file), file)!;
    expect(memory).toHaveLength(Math.ceil(Math.ceil(PEOPLE.length / PER_BLOCK) / SEGMENT));
    memory.forEach((e, i) => expect(e.last).toBe(PEOPLE[Math.min(PEOPLE.length, (i + 1) * SEGMENT * PER_BLOCK) - 1].id));
    const dense = build({ ...PLAN, index: 'dense' });
    expect(open(mount(dense), dense)).toHaveLength(PEOPLE.length);
    expect(survey({ ...PLAN, index: 'dense' }).reads).toBe(1);
  });
  it('chains overflow blocks behind a full bucket (page 50)', () => {
    const file = build({ ...PLAN, org: 'hash', buckets: 40, main: 0 });
    const n = loads(file);
    expect(n.reduce((a, b) => a + b, 0)).toBe(PEOPLE.length);
    expect(file.overflow.count).toBe(n.reduce((s, x) => s + Math.max(0, Math.ceil(x / PER_BLOCK) - 1), 0));
    expect(survey({ ...PLAN, org: 'hash', buckets: 40 }).most).toBe(Math.ceil(Math.max(...n) / PER_BLOCK));
  });
  it('changes every record in place, one turn to read a track and one to write it', () => {
    for (const org of ORGS) {
      const file = build({ ...PLAN, org }), d = mount(file);
      updateAll(d, file, (p) => ({ ...p, credits: 0 }));
      const b = billOf(d.ops);
      expect(b.writes).toBe(b.reads);
      expect(d.surface.flatMap((c) => (c && 'people' in c ? c.people : [])).every((p) => p.credits === 0)).toBe(true);
      // the original is untouched
      expect(file.cells.flatMap((c) => (c && 'people' in c ? c.people : [])).some((p) => p.credits > 0)).toBe(true);
    }
  });
});

describe('the commission', () => {
  const all = [...plans()].map((plan) => ({ plan, r: work(plan) }));
  const passes = (r: (typeof all)[number]['r']) => findings(r).every((f) => f.passed);
  it('can be done in two ways, and not in the third', () => {
    const good = all.filter(({ r }) => passes(r));
    const by = (org: Plan['org']) => good.filter((g) => g.plan.org === org).length;
    expect(by('index')).toBeGreaterThan(3);
    expect(by('hash')).toBeGreaterThan(3);
    expect(by('sequence')).toBe(0);
    expect(good.length).toBeLessThan(all.length * 0.05);
  });
  it('leaves room above the best plan of each kind', () => {
    const best = (org: Plan['org']) => Math.min(...all.filter(({ plan, r }) => plan.org === org && findings(r)[0].passed).map(({ r }) => r.bill.total));
    expect(LIMIT / best('index')).toBeGreaterThan(1.1);
    expect(LIMIT / best('hash')).toBeGreaterThan(1.05);
    expect(best('sequence') / LIMIT).toBeGreaterThan(1.2);
  });
  it('sends back wrong answers when two things lie on the same track', () => {
    for (const plan of [{ ...PLAN, main: LOG_TRACK - 1, indexTrack: 0 }, { ...PLAN, indexTrack: 7 }, { ...PLAN, org: 'hash' as const, main: LOG_TRACK }]) {
      expect(clashes(plan).length).toBeGreaterThan(0);
      const r = work(plan);
      expect(r.wrong.single + r.wrong.range + r.wrong.batch).toBeGreaterThan(0);
      expect(findings(r)[0].passed).toBe(false);
    }
    // and only then
    for (const { plan, r } of all) if (r.wrong.single + r.wrong.range + r.wrong.batch) expect(clashes(plan).length + r.file.spill).toBeGreaterThan(0);
  });
  it('accounts for every operation once', () => {
    for (const { r } of all.slice(0, 60)) {
      expect(r.spent.single + r.spent.range + r.spent.batch).toBe(r.bill.total);
      expect(r.marks).toHaveLength(ASKED.length + RANGES.length + 1);
      expect(r.marks[r.marks.length - 1].until).toBe(r.ops.length);
    }
  });
  it('says why a plan fails, and lets both kinds of good plan pass', async () => {
    const grade = (patch: Partial<Plan>) => verdict({ ...restore(), plan: { ...restore().plan, ...patch } }, 'build') as Promise<{ passed: boolean; summary: string }>;
    expect(await grade({})).toMatchObject({ passed: false, summary: expect.stringContaining('从文件开头读起') });
    expect(await grade({ org: 'hash', buckets: 40, main: 6 })).toMatchObject({ passed: false, summary: expect.stringContaining('8 个桶') });
    expect(await grade({ org: 'index', main: 4, indexTrack: 0 })).toMatchObject({ passed: false, summary: expect.stringContaining('日志') });
    expect(await grade({ org: 'index', main: 6, indexTrack: 6 })).toMatchObject({ passed: false, summary: expect.stringContaining('第 6 道') });
    expect(await grade({ org: 'index', index: 'partial', main: 12, indexTrack: 0 })).toMatchObject({ passed: false, summary: expect.stringContaining('寻道') });
    expect((await grade({ org: 'index', index: 'partial', main: 6, indexTrack: 4 })).passed).toBe(true);
    expect((await grade({ org: 'hash', buckets: 43, main: 6 })).passed).toBe(true);
  });
});

describe('the player’s round', () => {
  it('scatters the pieces of the first file over the disk, each in a place of its own', () => {
    expect(new Set(Array.from({ length: BLOCKS }, (_, i) => pieceAt(i))).size).toBe(BLOCKS);
    const cells = scattered();
    for (const p of PEOPLE) expect(blocksWith(cells, p.id)).toEqual([homeOf(p.id)]);
  });
  it('first act: finds three people, tells a wrong block from the right one, then asks for the hundred', () => {
    let s = enter(restore(), 'play');
    s = play(s, { type: 'seek', track: 0 });
    expect(s.found).toBe(0);
    expect(s.lines[0].right).toBe(false);
    for (let i = 0; i < WANTED.length; i += 1) {
      expect(verdict(s, 'play')).toBeNull();
      s = play(s, { type: 'seek', track: trackOf(homeOf(wantedOf(s).id)) });
      expect(s.lines[s.lines.length - 1].right).toBe(true);
    }
    expect(verdict(s, 'play')).toBeNull();
    s = play(s, { type: 'hundred' });
    expect(verdict(s, 'play')).toMatchObject({ passed: true });
    const b = hundredBill(s)!;
    expect(b.transfer / b.total).toBeLessThan(0.1);
  });
  it('waits for the platter the player really saw', () => {
    const at = (now: number) => run(enter(restore(), 'play'), { type: 'seek', track: 7, now }).run!.parts[0].ops[0];
    expect(at(1000).start).toBe(1000);
    expect(at(1000).wait).not.toBe(at(9000).wait);
    expect(at(1000 + TURN).wait).toBe(at(1000).wait);
  });
  it('does one thing at a time', () => {
    const s = run(enter(restore(), 'play'), { type: 'seek', track: 3 });
    expect(reduce(s, { type: 'seek', track: 9 })).toBe(s);
    expect(reduce(s, { type: 'aim', track: 9 })).toBe(s);
    expect(enter(s, 'inspect').run).toBeNull();
    // only a trial can be given up, by changing the plan
    const trial = run(enter(restore(), 'build'), { type: 'trial' });
    expect(run(trial, { type: 'choose', patch: { main: 2 } })).toMatchObject({ run: null, report: null, plan: { main: 2 } });
    expect(run(trial, { type: 'trial' }).run!.n).toBe(trial.run!.n + 1);
  });
  it('second act: guess, answer, break, mend', () => {
    let s = enter(restore(), 'inspect');
    s = play(s, { type: 'org', org: 'index' }, { type: 'reveal' });
    expect(s.guess.find).toBe('index');
    expect(s.bills.find.hash!.reads).toBe(1);
    expect(s.bills.find.index!.reads).toBeGreaterThan(1);
    // the index stays in memory until the power goes
    const cold = (t: DiskState) => play(t, { type: 'again' }).last!.fromDisk;
    expect(cold(s)).toBe(false);
    expect(cold(run(s, { type: 'power' }))).toBe(true);
    expect(cold(run(s, { type: 'index', kind: 'dense' }))).toBe(true);
    s = play(run(s, { type: 'probe', probe: 'range' }, { type: 'org', org: 'hash' }), { type: 'reveal' });
    expect(s.bills.range.hash!.reads).toBeGreaterThan(s.bills.range.index!.reads);
    // whatever index was tried before, the comparison is the same, also after a reload
    const fine = play(run(s, { type: 'probe', probe: 'find' }, { type: 'index', kind: 'dense' }, { type: 'probe', probe: 'range' }, { type: 'org', org: 'index' }));
    expect(fine.loaded).toBe(false);
    const again = play(run({ ...fine, shown: { ...fine.shown, range: false } }), { type: 'reveal' });
    expect(again.bills.range).toEqual(s.bills.range);
    expect(restore(serialize(again)).bills).toEqual(again.bills);
    s = run(s, { type: 'probe', probe: 'buckets' });
    s = play(s, { type: 'again' });
    // a disk that was never broken cannot be mended
    expect(s.shown.buckets).toBe(false);
    s = play(run(s, { type: 'buckets', value: 40 }), { type: 'again' });
    expect(s.last!.bill.reads).toBe(5);
    expect([s.broke, s.shown.buckets]).toEqual([true, false]);
    expect(verdict(s, 'inspect')).toBeNull();
    s = play(run(s, { type: 'buckets', value: 43 }), { type: 'again' });
    expect(s.last!.bill.reads).toBe(1);
    expect(verdict(s, 'inspect')).toMatchObject({ passed: true });
  });
  it('gives no answer before the player has picked one of the three', () => {
    let s = enter(restore(), 'inspect');
    expect(s.guess).toEqual({ find: null, range: null });
    expect(reduce(s, { type: 'reveal' })).toBe(s);
    // the arrangement that already lies on the disk has to be picked like the others
    expect(s.org).toBe('sequence');
    const same = run(s, { type: 'org', org: 'sequence' });
    expect(same.guess.find).toBe('sequence');
    expect(run(same, { type: 'reveal' }).run?.what).toBe('reveal');
    // the last pick counts, and what lies there from the first search is no pick for the second
    s = play(run(s, { type: 'org', org: 'hash' }, { type: 'org', org: 'index' }), { type: 'reveal' });
    expect([s.guess.find, s.shown.find]).toEqual(['index', true]);
    s = run(s, { type: 'org', org: 'hash' }, { type: 'probe', probe: 'range' });
    expect([s.guess.find, s.guess.range]).toEqual(['index', null]);
    expect(reduce(s, { type: 'reveal' })).toBe(s);
    expect(run(s, { type: 'org', org: 'hash' }, { type: 'reveal' }).run?.what).toBe('reveal');
    // a pick waits while the player looks elsewhere
    const back = run(s, { type: 'org', org: 'hash' }, { type: 'probe', probe: 'find' }, { type: 'org', org: 'sequence' }, { type: 'probe', probe: 'range' });
    expect([back.org, back.guess]).toEqual(['hash', { find: 'index', range: 'hash' }]);
  });
  it('reads drafts from before the guess had to be made', () => {
    // then the guess was only written down with the answer
    const old = { v: 1, probe: 'find', org: 'sequence', guess: { find: null, range: null }, shown: { find: false, range: false, buckets: false } };
    expect(run(enter(restore(old), 'inspect'), { type: 'reveal' }).run).toBeNull();
    const seen = enter(restore({ ...old, probe: 'range', org: 'hash', guess: { find: 'index', range: null }, shown: { find: true, range: false, buckets: false } }), 'inspect');
    expect([seen.shown.find, seen.bills.find.hash!.reads, seen.guess.range]).toEqual([true, 1, null]);
    const picked = run(seen, { type: 'org', org: 'index' });
    expect(restore(JSON.parse(JSON.stringify(serialize(picked)))).guess).toEqual({ find: 'index', range: 'index' });
  });
  it('keeps the same picture for the same plan', () => {
    const s = enter(restore(), 'build');
    expect(cellsOf(s)).toBe(cellsOf({ ...s, runs: 9 }));
    expect(fileOf({ ...s.plan })).toBe(fileOf(s.plan));
  });
  it('never lets a file hang over the edge of the disk', () => {
    for (const org of ORGS) for (const buckets of BUCKETS) {
      const s = run(restore(), { type: 'choose', patch: { org, buckets, main: 15 } });
      expect(s.plan.main + tracksOf(s.plan)).toBeLessThanOrEqual(TRACKS);
      expect(fileOf(s.plan).spill).toBe(0);
    }
  });
  it('saves and restores, and survives a draft that was tampered with', () => {
    let s = play(enter(restore(), 'play'), { type: 'seek', track: 7 }, { type: 'hundred' });
    s = play({ ...s, act: 'inspect' }, { type: 'org', org: 'hash' }, { type: 'reveal' });
    s = run(s, { type: 'choose', patch: { org: 'index', main: 6, indexTrack: 4, index: 'partial' } });
    const back = restore(JSON.parse(JSON.stringify(serialize(s))));
    expect(serialize(back)).toEqual(serialize(s));
    expect(back.bills.find).toEqual(s.bills.find);
    expect(hundredBill(back)).toEqual(hundredBill(s));
    for (const bad of [null, 3, [], {}, { v: 1, lines: [{ id: 1 }, null], track: 99, buckets: 12, plan: { main: -4, org: 'x' }, shown: 7 }]) {
      const t = restore(bad);
      expect(t.track).toBe(0);
      expect(t.lines).toEqual([]);
      expect(BUCKETS).toContain(t.buckets);
      expect(fileOf(t.plan).spill).toBe(0);
    }
  });
  it('demonstrates every act to its end', async () => {
    for (const { id, ends } of disk.acts) {
      let s = enter(restore(), id);
      for (const { action } of disk.autoSolve(s, id)) s = reduce(s, action as DiskAction);
      expect(s.run).toBeNull();
      expect(await verdict(s, id)).toMatchObject({ passed: true });
      if (ends === 'submit') expect(s.report).not.toBeNull();
    }
  });
});

describe('what is drawn', () => {
  it('puts the head on its track and every sector under it at its time', () => {
    for (let t = 0; t < TRACKS; t += 1) {
      const [x, y] = headAt(t);
      expect(Math.hypot(x - PIVOT[0], y - PIVOT[1])).toBeCloseTo(ARM, 9);
      expect(trackUnder(x, y)).toBe(t);
      expect(Math.cos(armAngle(t))).toBeCloseTo((x - PIVOT[0]) / ARM, 9);
      for (let s = 0; s < SECTORS; s += 1) for (const part of [0.05, 0.5, 0.95]) expect(blockUnder(x, y, turnOf((s + part) * PASS))).toBe(blockAt(t, s));
    }
  });
  it('finds a block again from the middle of its picture', () => {
    for (let b = 0; b < BLOCKS; b += 1) {
      const [x, y] = middleOf(b), turn = 1.234;
      const c = Math.cos(turn), k = Math.sin(turn);
      expect(blockUnder(x * c - y * k, x * k + y * c, turn)).toBe(b);
    }
  });
  it('plays a run in slow motion without making anything up', () => {
    const s = run(enter(restore(), 'inspect'), { type: 'org', org: 'sequence' }, { type: 'reveal' }), r = s.run!;
    const f = film(r, 777);
    expect([200, 100, 50, 20, 10, 5, 2]).toContain(f.slow);
    expect(f.seconds).toBeLessThanOrEqual(secondsOf(r));
    let part = 0, op = -1;
    for (let t = 0; t <= f.seconds; t += 1 / 240) {
      const m = momentAt(f, t);
      expect(m.part).toBeGreaterThanOrEqual(part);
      if (m.part > part) [part, op] = [m.part, -1];
      expect(m.op).toBeGreaterThanOrEqual(op);
      op = m.op;
      if (op < 0) continue;
      const o = r.parts[part].ops[op], at = trackAt(o, m.time);
      expect(m.time).toBeGreaterThanOrEqual(o.start);
      expect(at).toBeGreaterThanOrEqual(Math.min(o.from, trackOf(o.block)));
      expect(at).toBeLessThanOrEqual(Math.max(o.from, trackOf(o.block)));
      // while it reads, the sector is under the head
      if (stageAt(o, m.time) === 'transfer') expect(blockUnder(...headAt(at), turnOf(m.time))).toBe(o.block);
    }
    expect([part, op]).toEqual([2, r.parts[2].ops.length - 1]);
  });
  it('never makes anyone wait long, and slows short runs down most', () => {
    const one = run(enter(restore(), 'play'), { type: 'seek', track: 7 }).run!;
    expect(slowOf(one)).toBe(200);
    for (const { ops } of [{ ops: hundred(0, 0) }, work({ ...PLAN, org: 'sequence', main: 12 })]) expect((toMs(billOf(ops).total) * slowOf({ parts: [{ org: null, ops }] })) / 1000).toBeLessThanOrEqual(8);
  });
});

describe('down to the gates', () => {
  it('adds up to the block the head went to, and to the bucket the file used', async () => {
    const adder = await loadAdder();
    const signed = (v: number) => (v << 16) >> 16;
    expect(trace(enter(restore(), 'play'))).toBeNull();
    const first = play(enter(restore(), 'play'), { type: 'seek', track: 7 });
    const cases: [DiskState, number][] = [[first, first.lines[0].op.block]];
    const second = play(run(enter(restore(), 'inspect'), { type: 'org', org: 'hash' }), { type: 'reveal' });
    const third = play(second, { type: 'again' });
    cases.push([third, bucketOf(SOUGHT[1], 41)]);
    // straight after an answer: the one the machine has just looked for, not the next in line
    cases.push([second, bucketOf(SOUGHT[0], 41)]);
    const range = play(run(second, { type: 'probe', probe: 'range' }, { type: 'org', org: 'index' }), { type: 'reveal' });
    cases.push([range, bucketOf(SPAN[0], 41)]);
    for (const buckets of BUCKETS) cases.push([{ ...enter(second, 'build'), plan: { ...PLAN, org: 'hash', buckets } }, bucketOf(ASKED[0], buckets)]);
    const sorted = run(enter(second, 'inspect'), { type: 'org', org: 'index' });
    cases.push([play(sorted, { type: 'again' }), blocksWith(cellsOf(sorted), SOUGHT[1])[0]]);
    for (const main of [0, 6, 12]) cases.push([{ ...enter(second, 'build'), plan: { ...PLAN, main } }, blocksWith(build({ ...PLAN, main, indexTrack: 5 }).cells, ASKED[0])[0]]);
    for (const [s, want] of cases) {
      const t = trace(s)!, [x1, w1, x2, w2] = t.terms.map((v) => v.value);
      expect(t.terms).toHaveLength(4);
      expect(x1 * w1 + x2 * w2).toBe(want);
      expect(signed(t.add.sum)).toBe(want);
      expect(adder.probe(t.add.a, t.add.b).sum).toBe(t.add.sum);
      expect(t.steps.map((x) => x.text).join('\n')).toBe(t.program);
      expect(t.note.length).toBeGreaterThan(8);
    }
  });
});
