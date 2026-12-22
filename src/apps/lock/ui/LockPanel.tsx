import { useEffect, useState } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { faultOf, publicOf, show, sum, weigh } from '../engine/knapsack.ts';
import { MAX_BITS, textOfBits } from '../engine/message.ts';
import { MARK_NAME, perSecond, sayGuess, SLOWED, timeSearch, waysOf } from '../engine/search.ts';
import { HEAVIEST, sayFault, WHEEL } from '../engine/shop.ts';
import { ASKED, atDial, atRule, atScales, BACK, benchKey, canReveal, FACTOR_MODULUS, INSIDE, OUTSIDE, OVERHEARD, panLoad, PROBE_NAME, PROBES, queue, rackWeights, ROUND, spans, unguessed, type LockAction, type LockState } from '../model.ts';
import { SECONDS } from '../scenes/layout.ts';
import './lock.css';

type Props = AppViewProps<LockState, LockAction>;
type Strip = { readonly s: LockState; readonly go: Props['dispatch']; readonly off: boolean };

/** What runs by itself ends here; a demonstration sends the same ticks from its own script. */
function useTicks({ state, dispatch, autoPlaying, act }: Props) {
  const solved = act === 'play' && Boolean(atDial(state)?.done);
  const wait = state.spinning ? SECONDS.spin[state.spinning] : solved ? SECONDS.solved : 0;
  const step = `${state.spinning}${state.opened.length}${solved}`;
  useEffect(() => {
    if (!wait || autoPlaying) return;
    const id = window.setTimeout(() => dispatch({ type: 'tick' }), wait * 1000);
    return () => window.clearTimeout(id);
    // `dispatch` changes with every render of the page; the step is what restarts the timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, wait, autoPlaying]);
  // a million tries take a few hundredths of a second: let the page show that it began, then do them
  useEffect(() => {
    if (!state.timing || autoPlaying) return;
    const id = window.setTimeout(() => dispatch({ type: 'timed', pace: timeSearch(ASKED[0], () => performance.now()) }), 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.timing, autoPlaying]);
}

export function LockPanel(props: Props) {
  useTicks(props);
  const { act, state: s, dispatch, autoPlaying, phase, grade } = props;
  const strip = { s, go: dispatch, off: autoPlaying || phase === 'grading' || (act === 'build' && Boolean(grade?.passed) && !s.closing) };
  return (
    <div className="lock-strip chip chip--strong" data-testid="lock-panel" data-side={s.side} data-sent={s.sent.join(' ')} data-opened={s.opened.length} data-spinning={s.spinning ?? 'no'} data-closing={s.closing}>
      <div className="chip__body">{act === 'play' ? s.side === 'out' ? <OutStrip {...strip} /> : <InStrip {...strip} /> : act === 'inspect' ? <InspectStrip {...strip} /> : s.closing ? <ClosingStrip {...strip} /> : <BuildStrip {...strip} />}</div>
    </div>
  );
}

function Write({ s, go, off }: Strip) {
  const written = s.text ?? show(s.bits);
  const [draft, setDraft] = useState(written);
  useEffect(() => setDraft(written), [written]);
  return (
    <label className="lock-write">
      消息
      <input value={draft} maxLength={MAX_BITS} disabled={off} spellCheck={false} autoComplete="off" data-testid="lock-message" title="最多三个字母，或者一串 0 和 1" onChange={(e) => (setDraft(e.target.value), go({ type: 'write', text: e.target.value }))} onBlur={() => setDraft(written)} />
    </label>
  );
}

function OutStrip({ s, go, off }: Strip) {
  const group = atScales(s), n = queue(s).length;
  return (
    <>
      <Write s={s} go={go} off={off} />
      <Button size="sm" disabled={off} onClick={() => go({ type: 'keepsake' })} data-testid="lock-keepsake">
        {s.byte.own ? '用第一关的字节' : '用示例字节'}
      </Button>
      {group ? (
        <>
          <div className="lock-bits" role="group" aria-label="公开砝码，按下就放上天平">
            {OUTSIDE.map((w, i) => (
              <button key={i} type="button" aria-pressed={s.pan[i]} disabled={off} data-testid={`lock-weight-${i}`} aria-label={`砝码 ${w}，这一位是 ${group[i]}`} onClick={() => go({ type: 'load', index: i })}>
                {w}
              </button>
            ))}
          </div>
          <p className="lock-note" role="status" data-testid="lock-pan">
            {s.refused === null ? (
              <span>
                第 {s.sent.length + 1} 组 {show(group)}，天平上 <b>{panLoad(s)}</b>
              </span>
            ) : (
              <span>
                第 {s.refused + 1} 位是 {group[s.refused]}，{OUTSIDE[s.refused]} {group[s.refused] ? '还没放上去' : '不该在天平上'}
              </span>
            )}
          </p>
          <Button size="sm" variant="primary" disabled={off} onClick={() => go({ type: 'post' })} data-testid="lock-post">
            投进门
          </Button>
          {s.sent.length >= 2 ? (
            <Button size="sm" disabled={off} onClick={() => go({ type: 'rest' })} data-testid="lock-rest">
              剩下的照样投完
            </Button>
          ) : null}
        </>
      ) : (
        <>
          <p className="lock-note" role="status">
            <span>
              全部投完：<b>{s.sent.join('、')}</b>。门开了。
            </span>
          </p>
          <Button size="sm" variant="primary" disabled={off} onClick={() => go({ type: 'go', side: 'in' })} data-testid="lock-enter">
            走进门里
          </Button>
        </>
      )}
      <span className="sr-only">一共 {n} 组</span>
    </>
  );
}

function InStrip({ s, go, off }: Strip) {
  const at = atDial(s);
  if (!at)
    return (
      <>
        <p className="lock-note" role="status" data-testid="lock-result">
          <span>
            打开了：<b>{s.opened.map(show).join(' ')}</b>
            {s.text ? `，读作 ${textOfBits(s.opened.flat())}` : ''}，和门外写的一样。
          </span>
        </p>
        <Button size="sm" disabled={off} onClick={() => go({ type: 'write', text: s.text ?? show(s.bits) })} data-testid="lock-again">
          再锁一条
        </Button>
      </>
    );
  return (
    <>
      <Slider label={`私钥盘，投进来的是 ${at.total}`} value={s.turned} min={0} max={at.total} onChange={(v) => go({ type: 'turn', by: v - s.turned })} format={(v) => `${v} × ${BACK} 停在 ${(v * BACK) % ROUND}`} disabled={off || at.landed} testId="lock-turn" />
      {at.landed ? (
        <>
          <div className="lock-bits" role="group" aria-label="私有砝码，从最重的开始试">
            {INSIDE.map((w, i) => (
              <button key={i} type="button" aria-pressed={s.tried[i] === 1} data-tried={s.tried[i] ?? ''} data-next={at.next === i} disabled={off || at.next !== i} data-testid={`lock-try-${i}`} aria-label={`试砝码 ${w}`} onClick={() => go({ type: 'try', index: i })}>
                {w}
              </button>
            ))}
          </div>
          <p className="lock-note" role="status" data-testid="lock-left">
            <span>{at.done ? `配平了：${show(s.tried as number[])}` : at.left === at.load ? `要称出 ${at.load}，先试最重的 ${INSIDE[at.next!]}` : `还差 ${at.left}，再试 ${INSIDE[at.next!]}`}</span>
          </p>
        </>
      ) : null}
      {s.opened.length >= 2 ? (
        <Button size="sm" disabled={off} onClick={() => go({ type: 'rest' })} data-testid="lock-rest">
          剩下的照样打开
        </Button>
      ) : null}
      <Button size="sm" disabled={off} onClick={() => go({ type: 'go', side: 'out' })} data-testid="lock-leave">
        回到门外
      </Button>
    </>
  );
}

function InspectStrip(strip: Strip) {
  const { s, go, off } = strip;
  return (
    <>
      <Segmented aria-label="拆开看哪一处" value={s.probe} onChange={(probe) => !off && go({ type: 'probe', probe })} options={PROBES.map((p) => ({ value: p, label: s.shown[p] ? `✓ ${PROBE_NAME[p]}` : PROBE_NAME[p], testId: `lock-probe-${p}` }))} />
      {s.probe === 'guess' ? <GuessStrip {...strip} /> : s.probe === 'rule' ? <RuleStrip {...strip} /> : <FactorStrip {...strip} />}
    </>
  );
}

function GuessStrip({ s, go, off }: Strip) {
  const busy = off || s.spinning !== null || s.timing, left = unguessed(s);
  if (s.pace)
    return (
      <p className="lock-note" data-testid="lock-spans">
        {spans(s.pace).map((x) => (
          <span key={x.n}>
            {x.n} 个：{s.guess[x.n] === null ? '' : `你${sayGuess(s.guess[x.n]!)}，其实 `}
            <b>{x.text}</b>（{x.measured ? '实测' : '外推'}）
          </span>
        ))}
        <span>
          实测每秒试 {Math.round(perSecond(s.pace) / 1e4).toLocaleString('en-US')} 万种，一共试了 {waysOf(s.pace.n).toLocaleString('en-US')} 种
        </span>
      </p>
    );
  return (
    <>
      {([4, 10] as const).map((n) => (
        <Button key={n} size="sm" disabled={busy} onClick={() => go({ type: 'spin', bag: n })} data-testid={`lock-spin-${n}`}>
          {s.ran[n] ? '✓ ' : ''}试 {n} 个，听到 {OVERHEARD[n].goal}
        </Button>
      ))}
      {ASKED.map((n) => (
        <Slider key={n} label={`${n} 个要多久`} value={s.guess[n] ?? -1} min={-1} max={MARK_NAME.length - 1} onChange={(mark) => go({ type: 'guess', n, mark })} format={(v) => MARK_NAME[v] ?? '猜一猜'} disabled={busy} testId={`lock-guess-${n}`} />
      ))}
      <Button size="sm" variant="primary" disabled={off || !canReveal(s)} onClick={() => go({ type: 'reveal' })} data-testid="lock-reveal">
        {s.timing ? '正在试' : '揭晓'}
      </Button>
      <p className="lock-note lock-note--row" role="status" data-testid="lock-guess-note">
        {s.ran[4] || s.ran[10] ? <span>{SLOWED}，甚至更多。</span> : <span>先让机器试一遍 4 个砝码。</span>}
        {s.ran[10] ? <span>课件这十个数有两种放法一样重。用私有砝码配出来的公开砝码，不会这样撞。</span> : null}
        {left.length ? <span>{left.join('、')} 个还没猜，{left.length > 1 ? '都' : ''}猜了才能揭晓。</span> : null}
      </p>
    </>
  );
}

function RuleStrip({ s, go, off }: Strip) {
  const at = atRule(s), weights = rackWeights(s.rack);
  return (
    <>
      <div className="lock-bits" role="group" aria-label={s.rack === 'private' ? '私有砝码，从最重的开始试' : '公开砝码，从最重的开始试'}>
        {weights.map((w, i) => (
          <button key={i} type="button" aria-pressed={s.ruleTried[i] === 1} data-tried={s.ruleTried[i] ?? ''} data-next={at.next === i} disabled={off || at.next !== i} data-testid={`lock-rule-${i}`} aria-label={`试砝码 ${w}`} onClick={() => go({ type: 'rule', index: i })}>
            {w}
          </button>
        ))}
      </div>
      <p className="lock-note" role="status" data-testid="lock-rule-left" data-left={at.done ? at.left : ''}>
        <span>
          {!at.done
            ? at.left === at.load ? `要称出 ${at.load}，从最重的 ${weights[at.next!]} 开始` : `还差 ${at.left}，再试 ${weights[at.next!]}`
            : at.left
              ? `卡住了，还差 ${at.left} 填不上。可是 ${OUTSIDE[0]} + ${OUTSIDE[1]} 正好是 ${at.load}`
              : `一共看了 ${weights.length} 眼就配平了：${show(s.ruleTried as number[])}`}
        </span>
        {s.shown.rule ? <span>你猜的是{s.bet === 'yes' ? '还行' : '不行'}，{s.bet === 'yes' ? '没猜对' : '猜对了'}。</span> : null}
      </p>
      {s.rack === 'private' && at.done && !s.shown.rule ? (
        <Segmented aria-label="换成公开的砝码，同样的办法还行吗" value={s.bet ?? ''} onChange={(answer) => !off && answer && go({ type: 'bet', answer: answer as 'yes' | 'no' })} options={[{ value: 'yes', label: '换成公开砝码也行', testId: 'lock-bet-yes' }, { value: 'no', label: '换了就不行', testId: 'lock-bet-no' }]} />
      ) : null}
      {at.done && (s.shown.rule || s.rack === 'public') ? (
        <Button size="sm" disabled={off} onClick={() => go({ type: 'rack', rack: s.rack === 'private' ? 'public' : 'private' })} data-testid="lock-rack">
          {s.rack === 'private' ? '换成公开砝码' : '换回私有砝码'}
        </Button>
      ) : null}
    </>
  );
}

function FactorStrip({ s, go, off }: Strip) {
  const { multiplier, modulus } = s.bench, key = benchKey(s), fault = faultOf(key);
  return (
    <>
      <Slider label="乘数" value={multiplier} min={WHEEL.min} max={FACTOR_MODULUS.min - 1} onChange={(value) => go({ type: 'bench', which: 'multiplier', value })} disabled={off} testId="lock-bench-multiplier" />
      <Slider label="模数" value={modulus} min={FACTOR_MODULUS.min} max={FACTOR_MODULUS.max} onChange={(value) => go({ type: 'bench', which: 'modulus', value })} disabled={off} testId="lock-bench-modulus" />
      <p className="lock-note lock-note--flow" role="status" data-testid="lock-fault" data-kind={fault?.kind ?? 'none'}>
        <span>
          挂出去 <b>{publicOf(key).join('、')}</b>
        </span>
        <span>{fault ? `${multiplier} 和 ${modulus} 都能被 ${fault.factor} 整除。${sayFault(key)}。${s.shown.factor ? '' : '再拨到没有公因数的数，看它好了没有。'}` : s.broke ? `没有公因数，${waysOf(INSIDE.length)} 条消息的总重各不相同。` : '现在是好的。拨一拨模数，看哪些数会让两条消息一样重。'}</span>
      </p>
    </>
  );
}

function BuildStrip({ s, go, off }: Strip) {
  const { weights, modulus, multiplier } = s.choice;
  return (
    <>
      {weights.map((w, i) => (
        <Slider key={i} label={`第 ${i + 1} 个`} value={w} min={1} max={HEAVIEST} onChange={(value) => go({ type: 'weight', index: i, value })} disabled={off} testId={`lock-choose-${i}`} />
      ))}
      <Slider label={`模数，总和 ${sum(weights)}`} value={modulus} min={WHEEL.min} max={WHEEL.max} onChange={(value) => go({ type: 'wheel', which: 'modulus', value })} disabled={off} testId="lock-choose-modulus" />
      <Slider label="乘数" value={multiplier} min={WHEEL.min} max={WHEEL.max} onChange={(value) => go({ type: 'wheel', which: 'multiplier', value })} disabled={off} testId="lock-choose-multiplier" />
      <Button size="sm" disabled={off} onClick={() => go({ type: 'trial' })} data-testid="lock-trial">
        试锁一遍
      </Button>
      <p className="sr-only" role="status" data-testid="lock-report">
        挂出去的公开砝码是 {publicOf(s.choice).join('、')}。{s.trial?.map((c) => `${c.label}：${c.detail}`).join('；')}
      </p>
    </>
  );
}

/** The last words of the journey. */
function ClosingStrip({ s, go, off }: Strip) {
  const totals = queue({ ...s, bits: Array.from({ length: 8 }, (_, i) => (s.byte.pattern >> (7 - i)) & 1) }).map((g) => weigh(publicOf(s.choice), g));
  return (
    <>
      <p className="lock-note" data-testid="lock-closing">
        <span>
          {s.byte.own ? '第一关的字节' : '示例字节'}用你的砝码锁成了 <b>{totals.join('、')}</b>，打开还是原来那八位。
        </span>
        <span>
          拓展：这类砝码锁在 1982 年被 Shamir 攻破，没有私钥也能打开。今天网上常用的是 RSA 等别的方案，“RSA 公钥加密”那一关讲的就是它。公开的东西人人能用，只有掌握秘密的人能倒着走回来，这个想法一直在用。
        </span>
      </p>
      <Button size="sm" disabled={off} onClick={() => go({ type: 'close' })} data-testid="lock-close-again">
        再看一遍
      </Button>
    </>
  );
}
