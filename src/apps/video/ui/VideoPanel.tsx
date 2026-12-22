import type { AppViewProps } from '../../../platform/apps.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { needed, travelOrder } from '../engine/clip.ts';
import { KINDS, SLACKS, type Kind } from '../engine/codec.ts';
import { changed, FRAMES, PIXELS, rawBytes } from '../engine/movie.ts';
import { ASKED, claimNote, deskOf, findings, jobOf, lengthOf, MOST_SPOILED, percent, planNow, PROBE_NAME, PROBES, SHARES, SHORT, spoiled, thousands, type VideoAction, type VideoState } from '../model.ts';
import { useFilm } from './useFilm.ts';
import './video.css';

type Props = AppViewProps<VideoState, VideoAction>;
type Strip = { readonly s: VideoState; readonly go: Props['dispatch']; readonly off: boolean };

export function VideoPanel(props: Props) {
  useFilm(props);
  const { state: s, dispatch, autoPlaying } = props;
  const strip = { s, go: dispatch, off: autoPlaying };
  return (
    <div className="video-strip chip chip--strong" data-testid="video-panel" data-at={s.at + 1} data-running={s.run !== null} data-view={s.view} data-out={s.out} data-plan={s.act === 'play' ? undefined : planNow(s).join('')} data-lost={s.lost.map((i) => i + 1).join()} data-wrong={s.act === 'inspect' ? spoiled(s).map((i) => i + 1).join() : undefined}>
      <div className="chip__body">{s.act === 'play' ? <PlayStrip {...strip} /> : s.act === 'inspect' ? <InspectStrip {...strip} /> : <BuildStrip {...strip} />}</div>
    </div>
  );
}

const Look = ({ s, go, off }: Strip) => (
  <Slider label="看第几张" value={s.at + 1} min={s.act === 'play' && s.view === 'less' ? 2 : 1} max={Math.max(2, lengthOf(s))} onChange={(v) => go({ type: 'look', at: v - 1 })} format={(v) => (s.run === null ? `第 ${v} 张` : '放映中')} disabled={off || lengthOf(s) < 2} testId="video-at" />
);
const Run = ({ s, go, off, call = false }: Strip & { call?: boolean }) => (
  <Button size="sm" variant={call ? 'primary' : 'default'} disabled={off || lengthOf(s) < 2} onClick={() => go({ type: s.run === null ? 'run' : 'halt' })} data-testid="video-run">
    {s.run === null ? '放映' : '停'}
  </Button>
);
const Views = ({ s, go, off, less }: Strip & { less: string }) => (
  <Segmented aria-label="银幕上放什么" value={s.view} onChange={(view) => !off && go({ type: 'view', view })} options={[{ value: 'picture', label: '看画面', testId: 'video-view-picture' }, { value: 'less', label: less, testId: 'video-view-less' }]} />
);

function PlayStrip({ s, go, off }: Strip) {
  const n = changed(s.at), note = claimNote(s);
  return (
    <>
      <Slider label="拉出来" value={s.out} min={1} max={FRAMES} onChange={(to) => go({ type: 'pull', to })} format={(v) => `${v} 张`} disabled={off} testId="video-pull" />
      <Run s={s} go={go} off={off} call={s.out === FRAMES && !s.watched} />
      <Views s={s} go={go} off={off || s.out < 2} less="看变化" />
      <Look s={s} go={go} off={off} />
      {s.view === 'less' ? (
        <Button size="sm" disabled={off || s.at < 1 || s.run !== null} onClick={() => go({ type: 'claim' })} data-testid="video-claim">
          就是这一张
        </Button>
      ) : null}
      {note ? (
        <p className="video-note" aria-live="polite" data-testid="video-claim-note" data-right={note.right}>
          {note.text}。
        </p>
      ) : null}
      <p className="sr-only" data-testid="video-size">
        {s.out} 张，一共 {thousands(rawBytes(s.out))} 字节
      </p>
      {s.view === 'less' && s.at > 0 ? (
        <p className="sr-only" aria-live="polite" data-testid="video-changed">
          第 {s.at + 1} 张和第 {s.at} 张比，变了 {thousands(n)} 个像素，占 {percent(n, PIXELS)}
        </p>
      ) : null}
    </>
  );
}

/** Clips the picture in the gate; the same as putting a clip on it by hand. */
const Kinds = ({ s, go, off, three = false }: Strip & { three?: boolean }) => (
  <>
    <Segmented aria-label={`第 ${s.at + 1} 张存成`} value={planNow(s)[s.at]} onChange={(tool) => !off && go({ type: 'clip', at: s.at, tool })} options={KINDS.map((k: Kind) => ({ value: k, label: `${k} 帧`, testId: `video-kind-${k}` }))} />
    {three ? (
      <Button size="sm" disabled={off} onClick={() => go({ type: 'clip', at: s.at, tool: 'BBP' })} data-testid="video-kind-BBP">
        从这张起一次夹三张
      </Button>
    ) : null}
  </>
);

function InspectStrip({ s, go, off }: Strip) {
  const { probe } = s;
  return (
    <>
      <Segmented aria-label="试哪一件" value={probe} onChange={(p) => !off && go({ type: 'probe', probe: p })} options={PROBES.map((p) => ({ value: p, label: s.shown[p] ? `✓ ${PROBE_NAME[p]}` : PROBE_NAME[p], testId: `video-probe-${p}` }))} />
      {s.told[probe] ? <Told s={s} go={go} off={off} /> : <Bet s={s} go={go} off={off} />}
    </>
  );
}

function Bet({ s, go, off }: Strip) {
  const { probe } = s, guess = s.guess[probe];
  return (
    <>
      {probe === 'kinds' ? (
        <Slider label={`第 ${ASKED + 1} 张只存差别，还剩`} value={guess === null ? 0 : SHARES.length - SHARES.findIndex((v) => v === guess)} min={0} max={SHARES.length} onChange={(i) => i && go({ type: 'guess', value: SHARES[SHARES.length - i] })} format={() => (guess === null ? '猜一猜' : `${guess}%`)} disabled={off} testId="video-guess" />
      ) : (
        <Slider label={probe === 'order' ? '第 1 张之后，先解' : `剪掉第 ${ASKED + 1} 张，最先花的是`} value={guess === null ? 0 : guess + 1} min={0} max={SHORT} onChange={(v) => v && go({ type: 'guess', value: v - 1 })} format={() => (guess === null ? '猜一猜' : `第 ${guess + 1} 张`)} disabled={off} testId="video-guess" />
      )}
      <Button size="sm" variant="primary" disabled={off || guess === null} onClick={() => go({ type: 'reveal' })} data-testid="video-reveal">
        揭晓
      </Button>
      {probe === 'cut' ? null : <Views s={s} go={go} off={off} less="看存下的" />}
    </>
  );
}

function Told({ s, go, off }: Strip) {
  const { probe, at } = s, { clip } = deskOf(s), bad = spoiled(s);
  return (
    <>
      <Look s={s} go={go} off={off} />
      <Kinds s={s} go={go} off={off} />
      {probe === 'cut' ? (
        <Button size="sm" disabled={off} aria-pressed={s.lost.includes(at)} onClick={() => go({ type: 'snip', at })} data-testid="video-snip">
          {s.lost.includes(at) ? '接回这一张' : '剪掉这一张'}
        </Button>
      ) : null}
      <Run s={s} go={go} off={off} />
      <Views s={s} go={go} off={off} less="看存下的" />
      <p className="video-note" aria-live="polite" data-testid="video-note">
        {probe === 'kinds'
          ? s.shown.kinds
            ? '每张都可以换来换去。看看哪一张最省，哪一张省不了。'
            : `揭晓：第 ${ASKED + 1} 张只剩 ${thousands(clip.sizes[ASKED])} 字节。再给别的画面夹一个 B 试试。`
          : probe === 'order'
            ? `解开的次序是 ${travelOrder(clip.plan).map((i) => i + 1).join(', ')}。看第 ${at + 1} 张，一共要解 ${needed(clip.plan, at).length} 张。`
            : !s.shown.cut && !s.lost.includes(ASKED)
              ? `先把第 ${ASKED + 1} 张再剪掉。要在缺了它的时候，让花屏停下来。`
              : !bad.length
              ? '现在一张都没坏。剪哪一张，会坏得最多？'
              : s.shown.cut
                ? `花了 ${bad.length} 张。剪别的，或接回去，看花屏传多远。`
                : `第 ${bad[0] + 1} 张到第 ${bad[bad.length - 1] + 1} 张花了。不接回去，改一张成 I，减到 ${MOST_SPOILED} 张以内。`}
      </p>
    </>
  );
}

function BuildStrip({ s, go, off }: Strip) {
  const d = jobOf(s);
  return (
    <>
      <Look s={s} go={go} off={off} />
      <Kinds s={s} go={go} off={off} three />
      <Slider label="每个像素最多差" value={SLACKS.findIndex((v) => v === s.slack)} min={0} max={SLACKS.length - 1} onChange={(i) => go({ type: 'slack', value: SLACKS[i] })} format={() => (s.slack ? `${s.slack} 级` : '一级不差')} disabled={off} testId="video-slack" />
      <Run s={s} go={go} off={off} />
      <Views s={s} go={go} off={off} less="看存下的" />
      <p className="sr-only" aria-live="polite" data-testid="video-report" data-bytes={d.bytes} data-wait={d.wait} data-off={d.off}>
        {findings(d).map((f) => `${f.label}：${f.detail}`).join('；')}
      </p>
    </>
  );
}
