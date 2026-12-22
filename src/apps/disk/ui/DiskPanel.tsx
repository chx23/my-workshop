import type { AppViewProps } from '../../../platform/apps.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { seekTime, TRACKS } from '../engine/drive.ts';
import { INDEX_NAME, INDEXES, ORG_NAME, ORGS, type Org } from '../engine/files.ts';
import { BUCKETS } from '../engine/job.ts';
import { personOf } from '../engine/people.ts';
import { survey } from '../engine/survey.ts';
import { clashes, findings, ms, planOf, PROBE_NAME, PROBES, tracksOf, wantedOf, WANTED, type DiskAction, type DiskState } from '../model.ts';
import { clock } from '../scenes/clock.ts';
import { useDisk } from './useDisk.ts';
import './disk.css';

type Props = AppViewProps<DiskState, DiskAction>;
type Strip = { readonly s: DiskState; readonly go: Props['dispatch']; readonly off: boolean };

export function DiskPanel(props: Props) {
  useDisk(props);
  const { act, state, dispatch, autoPlaying } = props;
  const strip = { s: state, go: dispatch, off: autoPlaying || (state.run !== null && state.run.what !== 'trial') };
  return (
    <div className="disk-strip chip chip--strong" data-testid="disk-panel" data-run={state.run?.what ?? 'no'} data-found={state.found} data-shown={PROBES.filter((p) => state.shown[p]).join()}>
      <div className="chip__body">{act === 'play' ? <PlayStrip {...strip} /> : act === 'inspect' ? <InspectStrip {...strip} /> : <BuildStrip {...strip} />}</div>
    </div>
  );
}

const now = () => Math.round(clock.shown);
const at = (list: readonly number[], v: number) => list.indexOf(v);

function PlayStrip({ s, go, off }: Strip) {
  const to = s.aim ?? s.track, last = s.lines[s.lines.length - 1];
  return (
    <>
      <Slider label="磁头去第几道" value={to} min={0} max={TRACKS - 1} onChange={(track) => go({ type: 'aim', track })} format={(v) => `${v}，寻道 ${ms(seekTime(v - s.track))} 毫秒`} disabled={off} testId="disk-track" />
      <Button size="sm" variant={s.found < WANTED.length ? 'primary' : 'default'} disabled={off} onClick={() => go({ type: 'seek', track: to, now: now() })} data-testid="disk-go">
        去读这一道
      </Button>
      <Button size="sm" variant={s.found < WANTED.length ? 'default' : 'primary'} disabled={off || !s.found} onClick={() => go({ type: 'hundred', now: now() })} data-testid="disk-hundred">
        连读 100 块
      </Button>
      <p className="sr-only" role="status" data-testid="disk-account">
        {last ? `${last.right ? `找到${personOf(last.id)!.name}` : '这一块没有要找的人'}：寻道 ${ms(last.op.seek)}，等盘片转 ${ms(last.op.wait)}，读 ${ms(last.op.transfer)} 毫秒。` : ''}
        {s.found < WANTED.length ? `要找${wantedOf(s).name}，学号 ${wantedOf(s).id}。` : '三个人都找到了。'}
      </p>
    </>
  );
}

function InspectStrip({ s, go, off }: Strip) {
  const { probe } = s;
  return (
    <>
      <Segmented aria-label="看哪一处" value={probe} onChange={(p) => !off && go({ type: 'probe', probe: p })} options={PROBES.map((p) => ({ value: p, label: s.shown[p] ? `✓ ${PROBE_NAME[p]}` : PROBE_NAME[p], testId: `disk-probe-${p}` }))} />
      {probe === 'buckets' ? (
        <BucketStrip s={s} go={go} off={off} />
      ) : (
        <>
          <Segmented aria-label={s.shown[probe] ? '盘上怎样放' : '你猜哪种读得最少'} value={s.shown[probe] ? s.org : (s.guess[probe] ?? '')} onChange={(org) => !off && org && go({ type: 'org', org })} options={ORGS.map((o) => ({ value: o as Org | '', label: ORG_NAME[o], testId: `disk-org-${o}` }))} />
          {!s.shown[probe] ? (
            <>
              <Button size="sm" variant="primary" disabled={off || !s.guess[probe]} onClick={() => go({ type: 'reveal' })} data-testid="disk-reveal">
                揭晓
              </Button>
              {s.guess[probe] ? null : (
                <p className="disk-note" data-testid="disk-ask">
                  先猜哪种读的块最少，再揭晓。
                </p>
              )}
            </>
          ) : probe === 'find' ? (
            <>
              {s.org === 'index' ? (
                <>
                  <Segmented aria-label="索引记多细" value={s.index} onChange={(kind) => !off && go({ type: 'index', kind })} options={INDEXES.map((k) => ({ value: k, label: INDEX_NAME[k], testId: `disk-index-${k}` }))} />
                  <Button size="sm" disabled={off || !s.loaded} onClick={() => go({ type: 'power' })} data-testid="disk-power">
                    断电
                  </Button>
                </>
              ) : null}
              <Button size="sm" disabled={off} onClick={() => go({ type: 'again' })} data-testid="disk-again">
                再找一个人
              </Button>
            </>
          ) : null}
          {s.shown[probe] ? (
            <p className="sr-only" role="status" data-testid="disk-bills">
              {ORGS.map((o) => `${ORG_NAME[o]}读 ${s.bills[probe][o]!.reads} 块，${ms(s.bills[probe][o]!.total)} 毫秒`).join('；')}
              {s.last ? `。${personOf(s.last.id)!.name}读了 ${s.last.bill.reads} 块` : ''}
            </p>
          ) : null}
        </>
      )}
    </>
  );
}

function BucketStrip({ s, go, off }: Strip) {
  const look = survey(planOf(s));
  return (
    <>
      <Slider label="分成几个桶" value={at(BUCKETS, s.buckets)} min={0} max={BUCKETS.length - 1} onChange={(i) => go({ type: 'buckets', value: BUCKETS[i] })} format={() => `${s.buckets}`} disabled={off} testId="disk-buckets" />
      <Button size="sm" variant="primary" disabled={off} onClick={() => go({ type: 'again' })} data-testid="disk-again">
        找最慢的人
      </Button>
      <p className="disk-note" data-testid="disk-chain" data-used={look.used} data-most={look.most}>
        {!s.broke ? '先把哈希弄坏：找一个桶数，让人都挤进少数几个桶。' : s.shown.buckets ? '修好了：每个人只读一块。' : '再换一个桶数，把它修好，让最慢的人也只读一块。'}
      </p>
    </>
  );
}

function BuildStrip({ s, go, off }: Strip) {
  const { plan, report } = s;
  const choose = (patch: Partial<typeof plan>) => !off && go({ type: 'choose', patch });
  const hit = clashes(plan).length > 0;
  return (
    <>
      <Segmented aria-label="怎样放" value={plan.org} onChange={(org) => choose({ org })} options={ORGS.map((o) => ({ value: o, label: ORG_NAME[o], testId: `disk-choose-${o}` }))} />
      <Slider label="从第几道放起" value={plan.main} min={0} max={TRACKS - tracksOf(plan)} onChange={(main) => choose({ main })} format={(v) => String(v)} disabled={off} testId="disk-main" />
      {plan.org === 'index' ? (
        <>
          <Segmented aria-label="索引记多细" value={plan.index} onChange={(index) => choose({ index })} options={INDEXES.map((k) => ({ value: k, label: INDEX_NAME[k], testId: `disk-choose-${k}` }))} />
          <Slider label="索引在第几道" value={plan.indexTrack} min={0} max={TRACKS - 1} onChange={(indexTrack) => choose({ indexTrack })} format={(v) => String(v)} disabled={off} testId="disk-index-track" />
        </>
      ) : null}
      {plan.org === 'hash' ? <Slider label="分成几个桶" value={at(BUCKETS, plan.buckets)} min={0} max={BUCKETS.length - 1} onChange={(i) => choose({ buckets: BUCKETS[i] })} format={() => `${plan.buckets}`} disabled={off} testId="disk-choose-buckets" /> : null}
      <Button size="sm" disabled={off} onClick={() => go({ type: 'trial' })} data-testid="disk-trial">
        试跑一遍
      </Button>
      <p className="sr-only" role="status" data-testid="disk-report">
        {hit ? '有两样东西放在同一处，会互相盖掉。' : ''}
        {report ? findings(report).map((f) => `${f.label}：${f.detail}`).join('；') : ''}
      </p>
    </>
  );
}
