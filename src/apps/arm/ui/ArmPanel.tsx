import { useEffect } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { isFinished } from '../engine/controller.ts';
import { BUDGET, EXAM } from '../engine/exam.ts';
import { READER_IDS, READER_NAME } from '../engine/readers.ts';
import { BRAIN_IDS, BRAIN_NAME } from '../engine/solver.ts';
import { ANGLES, ENDING_TEXT, counted, isWritten, lensReadings, raceResult, smudged, STOPS, TILT_AT, totalOf, type ArmAction, type ArmState, type Probe } from '../model.ts';
import { EXAM_SECONDS, SECONDS } from '../scenes/layout.ts';
import './arm.css';

type Props = AppViewProps<ArmState, ArmAction>;

/** The round moves on by itself; a demonstration sends the same ticks from its own script. */
function useTicks({ state, dispatch, autoPlaying }: Props) {
  const { run, exam } = state;
  const wait = exam?.running ? EXAM_SECONDS : run && run.stage !== 'end' ? SECONDS[run.stage] : 0;
  const step = exam?.running ? exam.rounds.length : run ? `${run.stage}${run.moved}` : '';
  useEffect(() => {
    if (!wait || autoPlaying) return;
    const id = window.setTimeout(() => dispatch({ type: 'tick' }), wait * 1000);
    return () => window.clearTimeout(id);
    // `dispatch` changes with every render of the page; the step is what restarts the timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, wait, autoPlaying]);
}

export function ArmPanel(props: Props) {
  useTicks(props);
  const { act, state } = props;
  return (
    <div className="arm-strip chip chip--strong" data-testid="arm-panel" data-stage={state.run?.stage ?? 'idle'} data-ending={state.run?.stage === 'end' ? state.run.round.ending : undefined}>
      <div className="chip__body">{act === 'play' ? <PlayStrip {...props} /> : act === 'inspect' ? <InspectStrip {...props} /> : <BuildStrip {...props} />}</div>
    </div>
  );
}

/** No board of the eight-puzzle is further than this from finished. */
const LONGEST = 31;

function PlayStrip({ state, dispatch, autoPlaying }: Props) {
  const busy = state.run !== null && state.run.stage !== 'end';
  const off = autoPlaying || busy;
  const done = isWritten(state);
  const w = state.writing;
  return (
    <>
      <div className="arm-digits" role="group" aria-label="八块棋块">
        {state.ink.map((k, i) => (
          <button key={i} type="button" className="arm-digit" data-testid={`arm-tile-${i + 1}`} data-state={k.length ? (state.mine[i] ? 'mine' : 'sample') : 'blank'} aria-pressed={w === i + 1} disabled={off} onClick={() => dispatch({ type: 'write', digit: w === i + 1 ? null : i + 1 })}>
            {i + 1}
          </button>
        ))}
      </div>
      {w !== null ? (
        <>
          <Button size="sm" disabled={off || !state.ink[w - 1].length} onClick={() => dispatch({ type: 'wipe', digit: w })} data-testid="arm-wipe">
            擦掉
          </Button>
          <Button size="sm" disabled={off} onClick={() => dispatch({ type: 'sample', digit: w })} data-testid="arm-sample">
            用示例字
          </Button>
          <Button size="sm" variant="primary" disabled={off || !state.ink[w - 1].length} onClick={() => dispatch({ type: 'nextBlank' })} data-testid="arm-next">
            {state.ink.some((k, i) => !k.length && i !== w - 1) ? '写下一块' : '放回去'}
          </Button>
        </>
      ) : null}
      {!done ? (
        <Button size="sm" variant="quiet" disabled={off} onClick={() => dispatch({ type: 'sampleAll' })} data-testid="arm-sample-all">
          剩下的都用示例字
        </Button>
      ) : (
        <>
          <Button size="sm" disabled={off} onClick={() => dispatch({ type: 'shuffle' })} data-testid="arm-shuffle">
            打乱
          </Button>
          {state.run?.stage === 'end' && state.run.round.ending === 'done' && state.bet.steps !== null ? (
            <p className="arm-note" data-testid="arm-bet-steps-out">
              推了 {state.run.moved} 步，你猜 {state.bet.steps} 步。
            </p>
          ) : !state.run && !isFinished(state.board) ? (
            <Slider label="先猜：要推几步" value={state.bet.steps ?? 1} min={1} max={LONGEST} step={1} onChange={(steps) => dispatch({ type: 'bet', on: { steps } })} format={(v) => (state.bet.steps === null ? '还没猜' : `${v} 步`)} disabled={off} testId="arm-bet-steps" />
          ) : null}
          <Button size="sm" variant="primary" disabled={autoPlaying || (!busy && isFinished(state.board))} onClick={() => dispatch({ type: busy ? 'halt' : 'start' })} data-testid="arm-start">
            {busy ? '停下' : '启动'}
          </Button>
        </>
      )}
    </>
  );
}

const PROBES: readonly { value: Probe; label: string }[] = [
  { value: 'tilt', label: '把字转歪' },
  { value: 'search', label: '比两种找法' },
  { value: 'smudge', label: '涂坏一个字' },
];
const LOG = [10, 30, 100, 300, 1000, 3000, 10_000, 30_000, 100_000, 181_440];
const nearest = (v: number) => LOG.reduce((b, x, i) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(LOG[b] / v)) ? i : b), 0);

function InspectStrip({ state, dispatch, autoPlaying }: Props) {
  const { probe, shown, guess } = state;
  return (
    <>
      <Segmented aria-label="拆开看哪一处" value={probe} onChange={(p) => !autoPlaying && dispatch({ type: 'probe', probe: p })} options={PROBES.map((p) => ({ ...p, label: shown[p.value] ? `✓ ${p.label}` : p.label, testId: `arm-probe-${p.value}` }))} />
      {probe === 'tilt' ? (
        shown.tilt ? (
          <>
            <Slider label="转动" value={state.angle} min={0} max={ANGLES[ANGLES.length - 1]} step={5} onChange={(value) => dispatch({ type: 'angle', value })} format={(v) => `${v}°`} disabled={autoPlaying} testId="arm-angle" />
            <Look state={state} dispatch={dispatch} off={autoPlaying} />
            <Heard state={state} />
          </>
        ) : (
          <>
            <Slider label={`字转 ${TILT_AT}°，模板还能认对`} value={guess.tilt} min={0} max={100} step={5} onChange={(value) => dispatch({ type: 'guess', what: 'tilt', value })} format={(v) => `${v}%`} disabled={autoPlaying} testId="arm-guess-tilt" />
            <Button size="sm" variant="primary" disabled={autoPlaying} onClick={() => dispatch({ type: 'reveal' })} data-testid="arm-reveal">
              揭晓
            </Button>
          </>
        )
      ) : null}
      {probe === 'search' ? (
        shown.search ? (
          <p className="arm-note" data-testid="arm-race">
            盲搜翻了 <b>{raceResult().blind.toLocaleString('en-US')}</b> 个局面，数距离（曼哈顿距离）只翻 <b>{raceResult().guided.toLocaleString('en-US')}</b> 个，都找到 {raceResult().steps} 步的最短解。
          </p>
        ) : (
          <>
            <p className="arm-note">数距离：把每块棋离家还差几步加起来（曼哈顿距离）。</p>
            {(['blind', 'guided'] as const).map((k) => (
              <Slider key={k} label={k === 'blind' ? '我猜盲搜翻' : '我猜数距离翻'} value={nearest(guess[k])} min={0} max={LOG.length - 1} step={1} onChange={(i) => dispatch({ type: 'guess', what: k, value: LOG[i] })} format={() => guess[k].toLocaleString('en-US')} disabled={autoPlaying} testId={`arm-guess-${k}`} />
            ))}
            <Button size="sm" variant="primary" disabled={autoPlaying} onClick={() => dispatch({ type: 'reveal' })} data-testid="arm-reveal">
              一起开搜
            </Button>
          </>
        )
      ) : null}
      {probe === 'smudge' ? <SmudgeStrip state={state} dispatch={dispatch} off={autoPlaying} /> : null}
    </>
  );
}

/** Which of the eight tiles lies under the lens. */
function Look({ state, dispatch, off }: { state: ArmState; dispatch: Props['dispatch']; off: boolean }) {
  return (
    <div className="arm-digits" role="group" aria-label="看哪一块棋块">
      {state.ink.map((_, i) => (
        <button key={i} type="button" className="arm-digit arm-digit--small" data-state={state.mine[i] ? 'mine' : 'sample'} aria-pressed={state.look === i + 1} disabled={off} onClick={() => dispatch({ type: 'look', digit: i + 1 })}>
          {i + 1}
        </button>
      ))}
    </div>
  );
}

function Heard({ state }: { state: ArmState }) {
  return (
    <p className="arm-note" data-testid="arm-heard">
      {lensReadings(state).map((r) => (
        <span key={r.id} data-right={r.right}>
          {READER_NAME[r.id]}说 <b>{r.digit}</b>
        </span>
      ))}
    </p>
  );
}

/** Three strokes that turn a 5 into something else, for players who cannot use a pointer. */
export const SCRIBBLES = [
  [[0.3, 0.3], [0.32, 0.5], [0.34, 0.72], [0.4, 0.86]],
  [[0.36, 0.86], [0.52, 0.9], [0.66, 0.84]],
  [[0.66, 0.2], [0.72, 0.34], [0.7, 0.5]],
] as const;

function SmudgeStrip({ state, dispatch, off }: { state: ArmState; dispatch: Props['dispatch']; off: boolean }) {
  const r = smudged(state);
  return (
    <>
      <Look state={state} dispatch={dispatch} off={off} />
      <Button size="sm" disabled={off || state.smudge.length >= SCRIBBLES.length} onClick={() => dispatch({ type: 'scribble', points: SCRIBBLES[state.smudge.length % SCRIBBLES.length] })} data-testid="arm-scribble">
        划一道
      </Button>
      <Button size="sm" disabled={off || !state.smudge.length} onClick={() => dispatch({ type: 'clean' })} data-testid="arm-clean">
        擦干净
      </Button>
      <Button size="sm" variant={state.rule ? 'primary' : 'default'} aria-pressed={state.rule} disabled={off} onClick={() => dispatch({ type: 'rule', on: !state.rule })} data-testid="arm-rule">
        每个数字只出现一次
      </Button>
      {r.broken && !state.rule ? (
        <Segmented aria-label="先猜：打开规则，它能改回来吗" value={state.bet.saved === null ? '' : state.bet.saved ? 'yes' : 'no'} onChange={(v) => !off && v && dispatch({ type: 'bet', on: { saved: v === 'yes' } })} options={[{ value: 'yes', label: '我猜能改回来', testId: 'arm-bet-saved' }, { value: 'no', label: '我猜改不回来', testId: 'arm-bet-lost' }]} />
      ) : null}
      <p className="arm-note" data-testid="arm-smudged" data-broken={r.broken} data-saved={r.saved}>
        {!state.smudge.length
          ? `在 ${state.look} 上乱画，画到小网络认错为止。`
          : !r.broken
            ? `还认得出是 ${state.look}，再画一点。`
            : !state.rule
              ? `它把 ${state.look} 看成了 ${r.each[state.look - 1]}。${state.bet.saved === null ? '先猜规则救不救得回来，再打开它。' : '打开规则看看。'}`
              : r.saved
                ? `其余七个数字都有主了，剩下的只能是 ${state.look}。${state.bet.saved === null ? '' : state.bet.saved ? '你猜对了。' : '你猜它改不回来。'}`
                : '画得太狠，连别的字也被带偏了。擦掉重画。'}
      </p>
    </>
  );
}

function BuildStrip({ state, dispatch, autoPlaying }: Props) {
  const { parts, exam } = state;
  const off = autoPlaying || Boolean(exam?.running);
  const endings = exam?.rounds.map((r) => r.ending) ?? [];
  const spent = exam?.rounds.length ? exam.rounds.reduce((s, r) => s + totalOf(r), 0) / exam.rounds.length : 0;
  return (
    <>
      <label className="arm-part">
        <span>眼</span>
        <Segmented aria-label="眼" value={parts.eye ?? ''} onChange={(eye) => !off && eye && dispatch({ type: 'eye', eye: eye as never })} options={READER_IDS.map((id) => ({ value: id, label: READER_NAME[id], testId: `arm-eye-${id}` }))} />
      </label>
      <label className="arm-part">
        <span>规则</span>
        <Segmented aria-label="规则" value={parts.rule ? 'on' : 'off'} onChange={(v) => !off && dispatch({ type: 'partRule', on: v === 'on' })} options={[{ value: 'off', label: '不用', testId: 'arm-rule-off' }, { value: 'on', label: '各出现一次', testId: 'arm-rule-on' }]} />
      </label>
      <label className="arm-part">
        <span>脑</span>
        <Segmented aria-label="脑" value={parts.brain ?? ''} onChange={(b) => !off && b && dispatch({ type: 'brain', brain: b as never })} options={BRAIN_IDS.map((id) => ({ value: id, label: BRAIN_NAME[id], testId: `arm-brain-${id}` }))} />
      </label>
      <Slider label="把握不到多少就停手" value={STOPS.indexOf(parts.stop as (typeof STOPS)[number])} min={0} max={STOPS.length - 1} step={1} onChange={(i) => dispatch({ type: 'stop', value: STOPS[i] })} format={() => (parts.stop ? `${Math.round(parts.stop * 100)}%` : '从不停')} disabled={off} testId="arm-stop" />
      {parts.eye && parts.brain && !exam ? (
        <Slider label="先猜：拼好几盘" value={state.bet.done ?? 0} min={0} max={EXAM.length} step={1} onChange={(done) => dispatch({ type: 'bet', on: { done } })} format={(v) => (state.bet.done === null ? '还没猜' : `${v} 盘`)} disabled={off} testId="arm-bet-done" />
      ) : null}
      {exam && !exam.running && state.bet.done !== null ? (
        <p className="arm-note" data-testid="arm-bet-done-out">
          拼好 {endings.filter((e) => e === 'done').length} 盘，你猜 {state.bet.done} 盘。
        </p>
      ) : null}
      <Button size="sm" disabled={off || !parts.eye || !parts.brain} onClick={() => dispatch({ type: 'exam' })} data-testid="arm-exam">
        {exam?.running ? `第 ${endings.length + 1} 盘` : '试跑 12 盘'}
      </Button>
      {exam && !exam.running && endings.length === EXAM.length ? (
        <p className="arm-note sr-only" data-testid="arm-report" data-over={spent > BUDGET}>
          {(['done', 'asked', 'repeat', 'stuck', 'wrong'] as const)
            .filter((e) => endings.includes(e))
            .map((e) => `${ENDING_TEXT[e]} ${endings.filter((x) => x === e).length}`)
            .join('，')}
          。平均 {counted(spent, '次')}运算
        </p>
      ) : null}
    </>
  );
}
