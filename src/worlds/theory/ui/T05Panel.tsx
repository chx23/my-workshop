import { useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel, Tabs } from '../../../platform/ui/kit.tsx';
import { egcdTable } from '../engine/rsa.ts';
import { E_CHOICES, MESSAGE, MOD, P, Q, REPLY, codes, letter, replyCipher, ringBase, trueD, type T05Action, type T05State, type T05Tab } from '../levels/T05.runtime.ts';
import './theory.css';

type Props = Pick<LevelViewProps<T05State, T05Action>, 'state' | 'dispatch' | 'autoPlaying'>;

export function T05Panel({ state, dispatch, autoPlaying }: LevelViewProps<T05State, T05Action>) {
  const tabs: { value: T05Tab; label: string; testId: string }[] = [
    { value: 'keys', label: '生成密钥', testId: 't05-tab-keys' },
    { value: 'enc', label: `加密 ${MESSAGE}`, testId: 't05-tab-enc' },
    { value: 'dec', label: '解密回信', testId: 't05-tab-dec' },
  ];
  return (
    <ChipPanel
      className="th-dock"
      title={<Tabs aria-label="三步" value={state.tab} onChange={(v) => dispatch({ type: 'tab', tab: v as T05Tab })} tabs={tabs} />}
      data-testid="theory-panel"
      bodyClassName="th-dock__body"
    >
      {state.tab === 'keys' ? <Keys state={state} dispatch={dispatch} autoPlaying={autoPlaying} /> : <RingWork state={state} dispatch={dispatch} autoPlaying={autoPlaying} />}
    </ChipPanel>
  );
}

function Field({ label, value, onChange, disabled, testId }: { label: string; value: string; onChange: (t: string) => void; disabled?: boolean; testId: string }) {
  return (
    <label className="th-row">
      <span className="th-kv__k">{label}</span>
      <input className="th-input th-input--num mono" inputMode="numeric" value={value} disabled={disabled} data-testid={testId} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Keys({ state, dispatch, autoPlaying }: Props) {
  const [showTable, setShowTable] = useState(false);
  const phi = /^\d+$/.test(state.phi) ? Number(state.phi) : null;
  const d = /^\d+$/.test(state.d) ? Number(state.d) : null;
  const rows = phi !== null && phi > 1 && state.e !== null ? egcdTable(BigInt(phi), BigInt(state.e)) : null;
  return (
    <div className="th-t03">
      <section className="th-q">
        <p className="th-q__text">
          1. 本关的两个素数 p = {P}，q = {Q}
        </p>
        <Field label="n = p × q" value={state.n} disabled={autoPlaying} testId="t05-n" onChange={(text) => dispatch({ type: 'field', field: 'n', text })} />
        <Field label="φ = (p−1)(q−1)" value={state.phi} disabled={autoPlaying} testId="t05-phi" onChange={(text) => dispatch({ type: 'field', field: 'phi', text })} />
        <p className="th-note">n 公开，φ 只有你知道：别人只拿到 n 很难拆回 p 和 q。</p>
      </section>
      <section className="th-q">
        <p className="th-q__text">2. 公钥 e：和 φ 没有公因数</p>
        <div className="th-choices">
          {E_CHOICES.map((e) => (
            <button key={e} type="button" className="th-choice mono" aria-pressed={state.e === e} disabled={autoPlaying} data-testid={`t05-e-${e}`} onClick={() => dispatch({ type: 'pickE', e })}>
              {e}
            </button>
          ))}
        </div>
        <p className="th-note">选好后，(n, e) 就是你的公钥，任何人都可以用它给你加密。</p>
      </section>
      <section className="th-q">
        <p className="th-q__text">3. 私钥 d：e × d 除以 φ 余 1</p>
        <Field label="d" value={state.d} disabled={autoPlaying} testId="t05-d" onChange={(text) => dispatch({ type: 'field', field: 'd', text })} />
        {state.e !== null && d !== null && phi !== null && phi > 0 ? (
          <p className="th-note mono" data-testid="t05-dcheck">
            {state.e} × {d} = {state.e * d}，除以 {phi} 余 {(state.e * d) % phi}
          </p>
        ) : null}
        {rows ? (
          <>
            <Button size="sm" variant="quiet" onClick={() => setShowTable((v) => !v)} data-testid="t05-egcd">
              {showTable ? '收起扩展欧几里得' : '用扩展欧几里得算'}
            </Button>
            {showTable ? (
              <table className="th-table-plain">
                <thead>
                  <tr>
                    <th>商</th>
                    <th>余数</th>
                    <th>e 的系数</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td className="mono">{r.q === null ? '' : String(r.q)}</td>
                      <td className="mono">{String(r.r)}</td>
                      <td className="mono">{String(r.t)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {showTable ? <p className="th-note">余数变成 1 的那一行，e 的系数（负数就加上 φ）就是 d。</p> : null}
          </>
        ) : null}
      </section>
    </div>
  );
}

function RingWork({ state, dispatch, autoPlaying }: Props) {
  const mode = state.tab === 'enc' ? 'enc' : 'dec';
  const inputs = mode === 'enc' ? codes(MESSAGE) : replyCipher(state);
  const results = mode === 'enc' ? state.enc : state.dec;
  const r = state.ring;
  const base = ringBase(state);
  const exp = mode === 'enc' ? state.e : trueD(state.e);
  const expName = mode === 'enc' ? 'e' : 'd';
  if (!inputs) {
    return <p className="th-task">朋友要用你的公钥 (n, e) 加密回信。先回到“生成密钥”，把 n 填对并选一个能用的 e。</p>;
  }
  return (
    <div className="th-t03">
      <section className="th-q">
        <p className="th-q__text">{mode === 'enc' ? `把 ${MESSAGE} 的字符编码加密：c = m^e mod ${MOD}` : `朋友发来的密文，用私钥解开：m = c^d mod ${MOD}`}</p>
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
        <table className="th-table-plain" data-testid={`t05-${mode}-results`}>
          <tbody>
            {inputs.map((v, i) => (
              <tr key={i}>
                <td className="mono">{v}</td>
                <td className="mono">{results[i] === null ? '…' : results[i]}</td>
                <td>{mode === 'dec' && results[i] !== null ? `字母 ${letter(results[i])}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="th-q">
        <p className="th-q__text">在表盘上转：指针从 1 出发</p>
        <p className="th-note mono" data-testid="t05-ring">
          {base}^{r.k} mod {MOD} = {r.value}
        </p>
        <p className="th-note">
          目标指数 {expName} = {mode === 'enc' ? (exp ?? '先选 e') : '你的私钥 d'}。乘一次底数指数加 1，平方指数翻倍。
        </p>
        <div className="th-row">
          <Button size="sm" disabled={autoPlaying} onClick={() => dispatch({ type: 'mul' })} data-testid="t05-mul">
            ×{base}
          </Button>
          <Button size="sm" disabled={autoPlaying || r.k === 0} onClick={() => dispatch({ type: 'square' })} data-testid="t05-square">
            平方
          </Button>
          <Button size="sm" variant="quiet" disabled={autoPlaying || r.k === 0} onClick={() => dispatch({ type: 'ringReset' })} data-testid="t05-ring-reset">
            回到 1
          </Button>
        </div>
      </section>
      <section className="th-q">
        <p className="th-q__text">指数到了就记下结果</p>
        <Button variant="primary" size="sm" disabled={autoPlaying || r.k === 0} onClick={() => dispatch({ type: 'commit' })} data-testid="t05-commit">
          记下 {r.value}
        </Button>
        <p className="th-note">当前指数 {r.k}。记错了可以重新转一遍再记，后记的会覆盖前面的。</p>
      </section>
    </div>
  );
}
