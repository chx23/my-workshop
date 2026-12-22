import type { AppViewProps } from '../../../platform/apps.ts';
import { usePrefs } from '../../../platform/audio/prefs.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { BITS, RATES } from '../engine/master.ts';
import { LEVELS, mix, MODE_NAME, MODES } from '../engine/mix.ts';
import { ALIAS_RATES, BAR_HZ, foldedHz, FORK_HZ } from '../engine/tone.ts';
import { TONE_IDS, TONE_NAME, type ToneId } from '../engine/wave.ts';
import { ASKED_BITS, findings, LEFT_CHOICES, leftAfter, NOISE_BITS, PLAY_BITS, PLAY_RATES, PROBE_NAME, PROBES, slideNote, take, thousands, type SoundAction, type SoundState } from '../model.ts';
import { formulaDb, noiseAt } from '../engine/pcm.ts';
import { useStudio } from './useStudio.ts';
import './sound.css';

type Props = AppViewProps<SoundState, SoundAction>;
type Strip = { readonly s: SoundState; readonly go: Props['dispatch']; readonly off: boolean };

export function SoundPanel(props: Props) {
  useStudio(props);
  const { act, state, dispatch, autoPlaying } = props;
  const mute = usePrefs((p) => !p.sound || !p.effects);
  const strip = { s: state, go: dispatch, off: autoPlaying || state.sweeping !== null || state.mic === 'on' };
  return (
    <div className="sound-strip chip chip--strong" data-testid="sound-panel" data-sweeping={state.sweeping ?? 'no'} data-listen={state.listen?.what ?? 'no'} data-taped={state.taped} data-source={state.source}>
      <div className="chip__body">
        {act === 'play' ? <PlayStrip {...strip} /> : act === 'inspect' ? <InspectStrip {...strip} /> : <BuildStrip {...strip} />}
        {mute ? <p className="sound-note" data-testid="sound-muted">声音关着。点右上角的喇叭，或到设置里调高音效。</p> : null}
      </div>
    </div>
  );
}

const at = (list: readonly number[], v: number) => list.indexOf(v);

function PlayStrip({ s, go, off }: Strip) {
  if (s.mic !== 'off') return <MicStrip s={s} go={go} />;
  return (
    <>
      <Segmented aria-label="声音从哪里来" value={(s.source === 'own' || s.source === 'mic' ? '' : s.source) as ToneId} onChange={(id) => !off && go({ type: 'tone', id })} options={TONE_IDS.map((id) => ({ value: id, label: TONE_NAME[id], testId: `sound-tone-${id}` }))} />
      <Button size="sm" disabled={off} onClick={() => go({ type: 'pinch' })} data-testid="sound-pinch">
        捏一下弦
      </Button>
      <Button size="sm" disabled={off} onClick={() => go({ type: 'mic', to: 'ask' })} data-testid="sound-mic">
        用我的声音
      </Button>
      <Slider label="每秒量" value={at(PLAY_RATES, s.rate)} min={0} max={PLAY_RATES.length - 1} onChange={(i) => go({ type: 'rate', value: PLAY_RATES[i] })} format={() => `${thousands(s.rate)} 次`} disabled={off} testId="sound-rate" />
      <Slider label={`每次 ${s.bits} 位`} value={at(PLAY_BITS, s.bits)} min={0} max={PLAY_BITS.length - 1} onChange={(i) => go({ type: 'bits', value: PLAY_BITS[i] })} format={() => `${2 ** s.bits} 级`} disabled={off} testId="sound-bits" />
      <Button size="sm" variant={s.taped ? 'default' : 'primary'} disabled={off} onClick={() => go({ type: 'record' })} data-testid="sound-record">
        {s.sweeping ? '正在录音' : '录音'}
      </Button>
      <Button size="sm" disabled={off} aria-pressed={s.listen?.what === 'original'} onClick={() => go({ type: 'listen', what: 'original' })} data-testid="sound-original">
        放原声
      </Button>
      <Button size="sm" variant={s.taped ? 'primary' : 'default'} disabled={off || !s.taped} aria-pressed={s.listen?.what === 'digital'} onClick={() => go({ type: 'listen', what: 'digital' })} data-testid="sound-digital">
        放数字声
      </Button>
      {slideNote(s) ? (
        <p className="sr-only" data-testid="sound-slide">
          {slideNote(s)!.join('。')}
        </p>
      ) : null}
      {s.taped ? (
        <p className="sr-only" data-testid="sound-codes">
          一个来回量了 {take(s).codes.length} 次：{Array.from(take(s).codes).join('，')}
        </p>
      ) : null}
    </>
  );
}

/** Says what will happen before the browser is asked for anything. */
function MicStrip({ s, go }: Omit<Strip, 'off'>) {
  if (typeof s.mic === 'object') {
    return (
      <>
        <p className="sound-note" role="alert" data-testid="sound-mic-failed">
          {s.mic.failed}
        </p>
        <Button size="sm" onClick={() => go({ type: 'mic', to: 'off' })} data-testid="sound-mic-close">
          知道了
        </Button>
      </>
    );
  }
  return (
    <>
      <p className="sound-note" data-testid="sound-mic-note">
        {s.mic === 'on' ? '正在听，两秒就好。' : '录 2 秒你的声音，浏览器会先请你允许。声音只在这个页面的内存里处理，不保存，也不上传。'}
      </p>
      <Button size="sm" variant="primary" disabled={s.mic === 'on'} onClick={() => go({ type: 'mic', to: 'on' })} data-testid="sound-mic-go">
        开始
      </Button>
      <Button size="sm" onClick={() => go({ type: 'mic', to: 'off' })} data-testid="sound-mic-close">
        算了
      </Button>
    </>
  );
}

function InspectStrip({ s, go, off }: Strip) {
  return (
    <>
      <Segmented aria-label="拆开听哪一处" value={s.probe} onChange={(probe) => !off && go({ type: 'probe', probe })} options={PROBES.map((p) => ({ value: p, label: s.shown[p] ? `✓ ${PROBE_NAME[p]}` : PROBE_NAME[p], testId: `sound-probe-${p}` }))} />
      {s.probe === 'alias' ? <AliasStrip s={s} go={go} off={off} /> : s.probe === 'noise' ? <NoiseStrip s={s} go={go} off={off} /> : <MixStrip s={s} go={go} off={off} />}
    </>
  );
}

function AliasStrip({ s, go, off }: Strip) {
  const open = s.shown.alias;
  return (
    <>
      <Button size="sm" disabled={off} onClick={() => go({ type: 'listen', what: 'fork' })} data-testid="sound-fork">
        敲音叉
      </Button>
      <Segmented aria-label={open ? '敲琴条' : '你猜会听到多高的音'} value={open ? foldedHz(FORK_HZ, s.aliasRate) : s.guess.hz} onChange={(hz) => !off && go({ type: 'bar', hz })} options={BAR_HZ.map((hz) => ({ value: hz, label: String(hz), testId: `sound-bar-${hz}` }))} />
      {open ? (
        <>
          <Slider label="每秒量" value={at(ALIAS_RATES, s.aliasRate)} min={0} max={ALIAS_RATES.length - 1} onChange={(i) => go({ type: 'aliasRate', value: ALIAS_RATES[i] })} format={() => `${thousands(s.aliasRate)} 次`} disabled={off} testId="sound-alias-rate" />
          <p className="sound-note" data-testid="sound-folded">
            <span>
              音叉是 {thousands(FORK_HZ)} 赫兹，量出来是 <b>{thousands(foldedHz(FORK_HZ, s.aliasRate))}</b> 赫兹。
            </span>
          </p>
        </>
      ) : (
        <Button size="sm" variant="primary" disabled={off || !s.guess.hz} onClick={() => go({ type: 'reveal' })} data-testid="sound-reveal">
          揭晓
        </Button>
      )}
    </>
  );
}

function NoiseStrip({ s, go, off }: Strip) {
  const open = s.shown.noise, r = noiseAt(s.noiseBits);
  return (
    <>
      <Button size="sm" disabled={off} onClick={() => go({ type: 'listen', what: 'noise' })} data-testid="sound-noise">
        先放声音，再放误差
      </Button>
      {open ? (
        <>
          <Slider label="每次" value={at(NOISE_BITS, s.noiseBits)} min={0} max={NOISE_BITS.length - 1} onChange={(i) => go({ type: 'noiseBits', value: NOISE_BITS[i] })} format={() => `${s.noiseBits} 位`} disabled={off} testId="sound-noise-bits" />
          <p className="sound-note" data-testid="sound-db">
            <span>
              实测信噪比 <b>{r.db.toFixed(1)}</b> 分贝
            </span>
            <span>
              公式估算 6.02 × {s.noiseBits} + 1.76 = <b>{formulaDb(s.noiseBits).toFixed(1)}</b> 分贝
            </span>
            <span>
              再多 1 位，误差剩 <b>{Math.round(leftAfter(s.noiseBits) * 100)}%</b>
            </span>
            <span>信噪比说的是声音比误差强多少，越大越干净。</span>
          </p>
        </>
      ) : (
        <>
          <Slider label={`从 ${ASKED_BITS} 位加到 ${ASKED_BITS + 1} 位，误差还剩`} value={at(LEFT_CHOICES, s.guess.left)} min={0} max={LEFT_CHOICES.length - 1} onChange={(i) => go({ type: 'guessLeft', value: LEFT_CHOICES[i] })} format={() => `${s.guess.left}%`} disabled={off} testId="sound-guess-left" />
          <Button size="sm" variant="primary" disabled={off} onClick={() => go({ type: 'reveal' })} data-testid="sound-reveal">
            揭晓
          </Button>
        </>
      )}
    </>
  );
}

function MixStrip({ s, go, off }: Strip) {
  const over = mix(s.levels.a, s.levels.b, s.mode).over;
  return (
    <>
      {(['a', 'b'] as const).map((k) => (
        <Slider key={k} label={k === 'a' ? '低音推子' : '高音推子'} value={s.levels[k]} min={0} max={LEVELS.length - 1} onChange={(value) => go({ type: 'level', track: k, value })} format={(v) => `×${v}`} disabled={off} testId={`sound-level-${k}`} />
      ))}
      <Segmented aria-label="怎样相加" value={s.mode} onChange={(mode) => !off && go({ type: 'mode', mode })} options={MODES.map((m) => ({ value: m, label: MODE_NAME[m], testId: `sound-mode-${m}` }))} />
      <Button size="sm" variant="primary" disabled={off} onClick={() => go({ type: 'listen', what: 'mix' })} data-testid="sound-mix">
        放混音
      </Button>
      <p className="sound-note" data-testid="sound-over" data-over={over}>
        {!over
          ? s.broke
            ? '每个和都放得下。把推子推回刚才爆音的地方，再换一种加法。'
            : '每个和都放得下。把两个推子往上推，直到听见爆音。'
          : s.mode === 'wrap'
            ? `${thousands(over)} 个和超出了 8 位，翻到了另一头。${s.broke ? '换一种加法听听。' : ''}`
            : s.mode === 'clip'
              ? `${thousands(over)} 个和被顶在边上，不翻了，但波形被削平。`
              : '先减半，和就一定放得下，代价是少用一位。'}
      </p>
    </>
  );
}

function BuildStrip({ s, go, off }: Strip) {
  const { choice: c, trial } = s;
  const choose = (patch: Partial<typeof c>) => !off && go({ type: 'choose', patch });
  return (
    <>
      <Slider label="每秒量" value={at(RATES, c.rate)} min={0} max={RATES.length - 1} onChange={(i) => choose({ rate: RATES[i] })} format={() => `${thousands(c.rate)} 次`} disabled={off} testId="sound-choose-rate" />
      <Slider label="每次" value={at(BITS, c.bits)} min={0} max={BITS.length - 1} onChange={(i) => choose({ bits: BITS[i] })} format={() => `${c.bits} 位`} disabled={off} testId="sound-choose-bits" />
      <Segmented aria-label="几轨" value={c.channels} onChange={(channels) => choose({ channels })} options={[{ value: 2, label: '分两轨存', testId: 'sound-channels-2' }, { value: 1, label: '混成一轨', testId: 'sound-channels-1' }]} />
      {c.channels === 1 ? <Segmented aria-label="怎样相加" value={c.mode} onChange={(mode) => choose({ mode })} options={MODES.map((m) => ({ value: m, label: MODE_NAME[m], testId: `sound-choose-${m}` }))} /> : null}
      <Button size="sm" disabled={off} onClick={() => go({ type: 'listen', what: 'source' })} data-testid="sound-source">
        听素材
      </Button>
      <Button size="sm" disabled={off} onClick={() => go({ type: 'trial' })} data-testid="sound-trial">
        试录一遍
      </Button>
      {trial ? (
        <p className="sr-only" data-testid="sound-report">
          {findings(trial).map((f) => `${f.label}：${f.detail}`).join('；')}
        </p>
      ) : null}
    </>
  );
}
