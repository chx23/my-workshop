import { useCallback, useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Tabs } from '../../../platform/ui/kit.tsx';
import { egcdTable } from '../engine/rsa.ts';
import { E_CHOICES, KEY_BITS, MESSAGE, MOD, P, Q, TRY_GUESSES, codes, keyExponent, letter, nextTooth, replyCipher, ringBase, thiefNeeds, type T05Action, type T05State, type T05Tab } from '../levels/T05.runtime.ts';
import { Strip, usePlayback } from './TmKit.tsx';

type Props = Pick<LevelViewProps<T05State, T05Action>, 'state' | 'dispatch' | 'autoPlaying'>;

const TABS: { value: T05Tab; label: string; testId: string }[] = [
  { value: 'keys', label: '配钥匙', testId: 't05-tab-keys' },
  { value: 'enc', label: `上锁 ${MESSAGE}`, testId: 't05-tab-enc' },
  { value: 'dec', label: '开锁', testId: 't05-tab-dec' },
  { value: 'pick', label: '撬锁', testId: 't05-tab-pick' },
];

export function T05Panel({ state, dispatch, autoPlaying }: LevelViewProps<T05State, T05Action>) {
  const view = { state, dispatch, autoPlaying };
  return (
    <Strip label="公钥加密：精确控制">
      <div className="th-row">
        <Tabs aria-label="四步" value={state.tab} onChange={(v) => dispatch({ type: 'tab', tab: v as T05Tab })} tabs={TABS} />
        {state.tab === 'keys' ? <Keys {...view} /> : state.tab === 'pick' ? <Thief {...view} /> : <RingPick {...view} />}
      </div>
      {state.tab === 'keys' ? <Private {...view} /> : state.tab === 'pick' ? null : <RingWork {...view} />}
    </Strip>
  );
}

function Field({ label, value, onChange, disabled, testId }: { label: string; value: string; onChange: (t: string) => void; disabled?: boolean; testId: string }) {
  return (
    <label className="th-row">
      <span className="th-label">{label}</span>
      <input className="th-input th-input--num mono" inputMode="numeric" value={value} disabled={disabled} data-testid={testId} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const num = (t: string) => (/^\d+$/.test(t) ? Number(t) : null);

function Keys({ state, dispatch, autoPlaying }: Props) {
  return (
    <>
      <Field label={`n = ${P} × ${Q}`} value={state.n} disabled={autoPlaying} testId="t05-n" onChange={(text) => dispatch({ type: 'field', field: 'n', text })} />
      <Field label={`φ = (${P}−1)(${Q}−1)`} value={state.phi} disabled={autoPlaying} testId="t05-phi" onChange={(text) => dispatch({ type: 'field', field: 'phi', text })} />
      <span className="th-label">公钥 e</span>
      <div className="th-choices" role="group" aria-label="公钥 e">
        {E_CHOICES.map((e) => (
          <button key={e} type="button" className="th-choice mono" aria-pressed={state.e === e} disabled={autoPlaying} data-testid={`t05-e-${e}`} onClick={() => dispatch({ type: 'pickE', e })}>
            {e}
          </button>
        ))}
      </div>
    </>
  );
}

function Private({ state, dispatch, autoPlaying }: Props) {
  const [showTable, setShowTable] = useState(false);
  const phi = num(state.phi), d = num(state.d);
  const rows = phi !== null && phi > 1 && state.e !== null ? egcdTable(BigInt(phi), BigInt(state.e)) : null;
  return (
    <>
      <div className="th-row">
        <Field label="私钥 d" value={state.d} disabled={autoPlaying} testId="t05-d" onChange={(text) => dispatch({ type: 'field', field: 'd', text })} />
        {state.e !== null && d !== null && phi !== null && phi > 0 ? (
          <span className="th-note mono" data-testid="t05-dcheck">
            {state.e} × {d} = {state.e * d}，除以 {phi} 余 {(state.e * d) % phi}
          </span>
        ) : (
          <span className="th-note">e × d 除以 φ 要余 1</span>
        )}
        <span className="th-spacer" />
        {rows ? (
          <Button size="sm" variant="quiet" onClick={() => setShowTable((v) => !v)} data-testid="t05-egcd">
            {showTable ? '收起扩展欧几里得' : '用扩展欧几里得算'}
          </Button>
        ) : null}
      </div>
      {rows && showTable ? (
        <div className="th-row">
          {rows.map((r, i) => (
            <span key={i} className="th-note mono">
              {r.q === null ? '' : `商 ${r.q}，`}余 {String(r.r)}，系数 {String(r.t)}
            </span>
          ))}
          <span className="th-note">余数是 1 的那一步，系数（负数就加上 φ）就是 d</span>
        </div>
      ) : null}
    </>
  );
}

function RingPick({ state, dispatch, autoPlaying }: Props) {
  const mode = state.tab === 'enc' ? 'enc' : 'dec';
  const inputs = mode === 'enc' ? codes(MESSAGE) : replyCipher(state);
  const results = mode === 'enc' ? state.enc : state.dec;
  const r = state.ring;
  if (!inputs) return <span className="th-note">朋友要用你的公钥 (n, e) 锁回信。先去“配钥匙”，把 n 填对并选一个能用的 e。</span>;
  return (
    <>
      <div className="th-cases" role="group" aria-label="要处理的数">
        {inputs.map((v, i) => (
          <button
            key={i}
            type="button"
            className="th-case mono"
            aria-pressed={r.mode === mode && r.index === i}
            data-state={results[i] !== null ? 'pass' : undefined}
            disabled={autoPlaying}
            data-testid={`t05-${mode}-pick-${i}`}
            onClick={() => dispatch({ type: 'ringSelect', mode, index: i })}
          >
            <span className="th-case__dot" aria-hidden />
            {mode === 'enc' ? `${MESSAGE[i]} = ${v}` : `密文 ${v}`}
          </button>
        ))}
      </div>
      <span className="th-note mono" data-testid={`t05-${mode}-results`}>
        {inputs.map((v, i) => `${v} → ${results[i] === null ? '…' : mode === 'dec' ? `${results[i]}（字母 ${letter(results[i])}）` : results[i]}`).join('，')}
      </span>
    </>
  );
}

function RingWork({ state, dispatch, autoPlaying }: Props) {
  const base = ringBase(state);
  const r = state.ring;
  if (base === null) return null;
  const exp = keyExponent(state);
  const next = nextTooth(state);
  return (
    <div className="th-row">
      <Button size="sm" disabled={autoPlaying || (next !== 'mul' && next !== 'square')} onClick={() => dispatch({ type: 'turnKey' })} data-testid="t05-turn">
        过一个齿
      </Button>
      <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'mul' })} data-testid="t05-mul">
        ×{base}
      </Button>
      <Button size="sm" variant="quiet" disabled={autoPlaying || r.k === 0} onClick={() => dispatch({ type: 'square' })} data-testid="t05-square">
        平方
      </Button>
      <Button size="sm" variant="quiet" disabled={autoPlaying || r.k === 0} onClick={() => dispatch({ type: 'ringReset' })} data-testid="t05-ring-reset">
        回到 1
      </Button>
      <span className="mono" data-testid="t05-ring">
        {base}^{r.k} mod {MOD} = {r.value}
      </span>
      <span className="th-note">{exp === null ? (state.tab === 'enc' ? '先选 e' : '先填 d') : `要走到 ${exp} 次方。乘一次指数加 1，平方指数翻倍`}</span>
      <span className="th-spacer" />
      <Button variant="primary" size="sm" disabled={autoPlaying || r.k === 0} onClick={() => dispatch({ type: 'commit' })} data-testid="t05-commit">
        记下 {r.value}
      </Button>
    </div>
  );
}

/** One key after another, slow enough to see where the hand stops. */
const RUSH_MS = 420;

function Thief({ state, dispatch, autoPlaying }: Props) {
  const needs = thiefNeeds(state);
  const opened = state.tried >= needs;
  const step = useCallback(() => dispatch({ type: 'tryKey' }), [dispatch]);
  usePlayback(state.rush, step, RUSH_MS);
  return (
    <>
      <div className="th-choices" role="group" aria-label="没有私钥要试几把">
        {TRY_GUESSES.map((t, i) => (
          <button key={t} type="button" className="th-choice" aria-pressed={state.guess === i} disabled={autoPlaying || state.tried > 0} data-testid={`t05-guess-${i}`} onClick={() => dispatch({ type: 'guess', index: i })}>
            {t}
          </button>
        ))}
      </div>
      <Button size="sm" disabled={autoPlaying || opened || state.rush || state.guess === null} onClick={step} data-testid="t05-try">
        {opened ? `试 ${needs} 把就开了` : `试第 ${state.tried + 1} 把`}
      </Button>
      {state.tried > 0 && !opened ? (
        <Button size="sm" variant="quiet" disabled={autoPlaying} onClick={() => dispatch({ type: 'rush', on: !state.rush })} data-testid="t05-rush">
          {state.rush ? '停一停' : '接着往下试'}
        </Button>
      ) : null}
      {opened ? (
        <div className="th-choices" role="group" aria-label="钥匙的位数">
          {KEY_BITS.map((b, i) => (
            <button key={b} type="button" className="th-choice mono" aria-pressed={state.bits === i} disabled={autoPlaying} data-testid={`t05-bits-${b}`} onClick={() => dispatch({ type: 'bits', index: i })}>
              {b} 位
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
