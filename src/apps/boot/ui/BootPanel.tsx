import type { AppViewProps } from '../../../platform/apps.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { hex, isRom, mostFrom, PLACES_TO_PUT, SECTORS } from '../engine/load.ts';
import { SLICES, WAY_NAME, WAYS } from '../engine/plan.ts';
import { BEATS_EACH, BLOCK_WORDS, laneOf } from '../engine/race.ts';
import { JOBS, SWAP_REGS } from '../engine/swap.ts';
import { EVERY_REGISTER } from '../engine/system.ts';
import { BEAT_CHOICES, HARM_NAME, HARMS, outcome, PROBE_NAME, PROBES, RACE_BEATS, regName, thousands, whatWentWrong, haulOf, type BootAction, type BootState, type Harm } from '../model.ts';
import { useClock } from './useClock.ts';
import './boot.css';

type Props = AppViewProps<BootState, BootAction>;
type Strip = { readonly s: BootState; readonly go: Props['dispatch']; readonly off: boolean };

export function BootPanel(props: Props) {
  useClock(props);
  const { act, state, dispatch, autoPlaying } = props;
  const strip = { s: state, go: dispatch, off: autoPlaying || state.busy !== null };
  return (
    <div className="boot-strip chip chip--strong" data-testid="boot-panel" data-busy={state.busy ?? 'no'} data-on={state.on} data-moved={state.moved} data-ended={state.boot ? (state.boot.ok ? 'ok' : state.boot.stage) : 'no'} data-ran={state.ran ?? 'no'}>
      <div className="chip__body">{act === 'play' ? <PlayStrip {...strip} /> : act === 'inspect' ? <InspectStrip {...strip} /> : <BuildStrip {...strip} />}</div>
    </div>
  );
}

function PlayStrip({ s, go, off }: Strip) {
  const h = haulOf(s), fixed = off || s.moved > 0 || s.boot !== null;
  const wrong = s.boot && h ? whatWentWrong(h, s.boot) : null;
  return (
    <>
      <Button size="sm" variant={!s.on || wrong ? 'primary' : 'default'} disabled={off} onClick={() => go({ type: 'power' })} data-testid="boot-power">
        {s.on || s.busy === 'waking' ? '重新开机' : '按下电源'}
      </Button>
      <Slider label="盘片转到" value={s.sector} min={0} max={SECTORS.length - 1} onChange={(sector) => go({ type: 'spin', sector })} format={(v) => SECTORS[v].label} disabled={fixed} testId="boot-sector" />
      <Segmented aria-label="搬到哪里" value={s.to ?? -1} onChange={(to) => !fixed && go({ type: 'aim', to })} options={PLACES_TO_PUT.map((a) => ({ value: a, label: isRom(a) ? '只读存储器' : hex(a), testId: `boot-to-${a.toString(16)}` }))} />
      <Button size="sm" variant={s.on && s.to !== null && !s.boot && !s.moved ? 'primary' : 'default'} disabled={off || !s.on || s.to === null || s.boot !== null || (s.moved > 0 && s.moved >= mostFrom(s.first))} onClick={() => go({ type: 'pull' })} data-testid="boot-pull">
        搬一块
      </Button>
      <Button size="sm" variant={s.moved && !s.boot ? 'primary' : 'default'} disabled={off || !s.moved || s.boot !== null} onClick={() => go({ type: 'jump' })} data-testid="boot-jump">
        跳过去运行
      </Button>
      <p className="boot-note" data-testid="boot-note" aria-live="polite">
        {s.busy === 'waking' ? '内存刚通电，每一格都是空的。' : wrong ? <><b>{wrong}</b>按「重新开机」，内存会再次清空。</> : s.boot ? <>屏幕上出现了 <b>{s.boot.output}</b>，内核接管了机器。</> : !s.on ? '机器还没有通电。' : s.moved ? `搬了 ${s.moved} 块，从 ${SECTORS[s.first].label} 开始，放在 ${hex(s.to!)}。` : '内存空着。先找到操作系统的内核，再选好放它的地方。'}
      </p>
    </>
  );
}

function InspectStrip({ s, go, off }: Strip) {
  return (
    <>
      <Segmented aria-label="拆开看哪一处" value={s.probe} onChange={(probe) => !off && go({ type: 'probe', probe })} options={PROBES.map((p) => ({ value: p, label: s.shown[p] ? `✓ ${PROBE_NAME[p]}` : PROBE_NAME[p], testId: `boot-probe-${p}` }))} />
      {s.probe === 'mover' ? <MoverStrip s={s} go={go} off={off} /> : <SwapStrip s={s} go={go} off={off} />}
    </>
  );
}

const beats = (v: number) => (v < 0 ? '还没猜' : `${BEAT_CHOICES[v]} 拍`);
function MoverStrip({ s, go, off }: Strip) {
  const { hand, dma } = s.guess;
  if (!s.shown.mover) {
    const at = (v: number | null) => BEAT_CHOICES.findIndex((b) => b === v);
    return (
      <>
        <p className="boot-note" data-testid="boot-ask">
          搬 {BLOCK_WORDS} 个字，CPU 要花几拍？一条指令 {BEATS_EACH} 拍。
        </p>
        <Slider label="猜：CPU 自己搬，花它" value={at(hand)} min={-1} max={BEAT_CHOICES.length - 1} onChange={(i) => i >= 0 && go({ type: 'guess', patch: { hand: BEAT_CHOICES[i] } })} format={beats} disabled={off} testId="boot-guess-hand" />
        <Slider label="猜：交给 DMA，花它" value={at(dma)} min={-1} max={BEAT_CHOICES.length - 1} onChange={(i) => i >= 0 && go({ type: 'guess', patch: { dma: BEAT_CHOICES[i] } })} format={beats} disabled={off} testId="boot-guess-dma" />
        <Button size="sm" variant="primary" disabled={off || hand === null || dma === null} onClick={() => go({ type: 'reveal' })} data-testid="boot-reveal">
          {s.busy === 'racing' ? '两边正在跑' : '两边一起跑'}
        </Button>
      </>
    );
  }
  const a = laneOf('poll'), b = laneOf('dma');
  return (
    <>
      <Slider label="停在第" value={s.beat} min={1} max={RACE_BEATS} onChange={(beat) => go({ type: 'beat', beat })} format={(v) => `${v} 拍`} disabled={off} testId="boot-beat" />
      <Button size="sm" disabled={off} onClick={() => go({ type: 'clash' })} data-testid="boot-clash">
        看抢总线的那一拍
      </Button>
      <Button size="sm" disabled={off} onClick={() => go({ type: 'reveal' })} data-testid="boot-reveal">
        再跑一遍
      </Button>
      <p className="boot-note" data-testid="boot-race">
        自己搬花了 CPU <b>{a.spent}</b> 拍，交给 DMA 只花 <b>{b.spent}</b> 拍，其中 {b.waited} 拍在等总线。你猜的是 {s.guess.hand} 和 {s.guess.dma}。
      </p>
    </>
  );
}

function SwapStrip({ s, go, off }: Strip) {
  const o = s.busy ? null : outcome(s);
  if (!s.whole) {
    const left = SWAP_REGS.length - s.loaded.length;
    return (
      <>
        <div className="boot-regs" role="group" aria-label={`从${JOBS[0].name}换到${JOBS[1].name}`}>
          {SWAP_REGS.map((r) => {
            const out = s.saved.includes(r), back = s.loaded.includes(r);
            return (
              <Button key={r} size="sm" disabled={off || back} onClick={() => go({ type: out ? 'load' : 'save', reg: r })} data-testid={`boot-reg-${regName(r)}`}>
                {back ? `✓ ${regName(r)}` : out ? `取 ${regName(r)}` : `存 ${regName(r)}`}
              </Button>
            );
          })}
        </div>
        <Button size="sm" disabled={off || !s.loaded.length || !left} onClick={() => go({ type: 'rest' })} data-testid="boot-rest">
          剩下的照做
        </Button>
        <Button size="sm" variant="primary" disabled={off || left > 0} onClick={() => go({ type: 'run' })} data-testid="boot-run">
          继续运行
        </Button>
        <p className="boot-note">先把甲的值存进甲的格子，再把乙的值取回来。</p>
      </>
    );
  }
  const guessed = s.guess.harm !== null;
  return (
    <>
      {s.tried.length ? null : <Segmented aria-label="猜：漏存一个会怎样" value={s.guess.harm ?? ('' as Harm)} onChange={(harm) => !off && go({ type: 'guess', patch: { harm } })} options={HARMS.map((h) => ({ value: h, label: HARM_NAME[h], testId: `boot-harm-${h}` }))} />}
      {guessed ? (
        <>
          <Segmented aria-label="漏存哪一个" value={s.leave === null ? '' : String(s.leave)} onChange={(r) => !off && go({ type: 'leave', reg: SWAP_REGS.find((x) => String(x) === r)! })} options={SWAP_REGS.map((r) => ({ value: String(r), label: regName(r), testId: `boot-leave-${regName(r)}` }))} />
          <Button size="sm" variant="primary" disabled={off || s.leave === null} onClick={() => go({ type: 'run' })} data-testid="boot-run">
            {s.leave === null ? '漏存哪一个' : `漏存 ${regName(s.leave)}，再跑`}
          </Button>
        </>
      ) : null}
      <p className="boot-note" data-testid="boot-outcome" aria-live="polite">
        {s.busy === 'turning' ? '两个程序轮流在跑。' : `${o?.text ?? ''}${guessed ? '' : '猜一猜，漏存一个会怎样？'}`}
      </p>
    </>
  );
}

function BuildStrip({ s, go, off }: Strip) {
  const p = s.plan;
  return (
    <>
      {(['disk', 'keys'] as const).map((d) => (
        <span key={d} className="boot-regs">
          <span className="boot-note">{d === 'disk' ? '硬盘' : '键盘'}</span>
          <Segmented aria-label={d === 'disk' ? '硬盘的字由谁搬' : '键盘的字由谁搬'} value={p[d]} onChange={(w) => !off && go({ type: 'plan', patch: { [d]: w } })} options={WAYS.map((w) => ({ value: w, label: WAY_NAME[w], testId: `boot-${d}-${w}` }))} />
        </span>
      ))}
      <Slider label="时间片" value={SLICES.findIndex((x) => x === p.slice)} min={0} max={SLICES.length - 1} onChange={(i) => go({ type: 'plan', patch: { slice: SLICES[i] } })} format={(i) => `${thousands(SLICES[i])} 拍`} disabled={off} testId="boot-slice" />
      <div className="boot-regs" role="group" aria-label="切换时存哪些寄存器">
        <span className="boot-note">存</span>
        {EVERY_REGISTER.map((r) => (
          <Button key={r} size="sm" disabled={off} aria-pressed={p.saves.includes(r)} onClick={() => go({ type: 'keep', reg: r })} data-testid={`boot-keep-${regName(r)}`}>
            {regName(r)}
          </Button>
        ))}
      </div>
      <Button size="sm" disabled={off} onClick={() => go({ type: 'trial' })} data-testid="boot-trial">
        {s.busy === 'trying' ? '正在试跑' : '试跑一遍'}
      </Button>
    </>
  );
}
