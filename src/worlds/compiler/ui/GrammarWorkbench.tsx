import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, ChipPanel, Segmented, Tabs } from '../../../platform/ui/kit.tsx';
import { leftmostDerivation, prettySymbol } from '../engine/grammar.ts';
import { bracketed, crosscheck, plainNumber, working, type Crosscheck } from '../levels/crosscheck.ts';
import {
  CANDIDATES,
  NONTERMINAL_ORDER,
  PUBLIC_CASES,
  analyse,
  caseDetail,
  casePasses,
  currentSentence,
  explainFailure,
  findGap,
  grammarOf,
  verdictOf,
  type GrammarAction,
  type GrammarState,
  VARIABLES,
} from '../levels/grammarRuntime.ts';
import { SyntaxDiagram } from './SyntaxDiagram.tsx';
import './compiler.css';

const VERDICT_TEXT = { 'one-tree': '一棵树', ambiguous: '两棵树', rejected: '推不出' } as const;

/** C07 workspace: switch productions on and off, test sentences, read the syntax diagram and derivation. */
export function GrammarWorkbench({ state, dispatch, autoPlaying }: LevelViewProps<GrammarState, GrammarAction>) {
  const grammar = useMemo(() => grammarOf(state.enabled), [state.enabled]);
  const nts = useMemo(() => new Set(NONTERMINAL_ORDER as readonly string[]), []);
  const results = useMemo(() => PUBLIC_CASES.map((c) => ({ c, o: analyse(state.enabled, c.text) })), [state.enabled]);
  const sentence = currentSentence(state);
  const outcome = useMemo(() => analyse(state.enabled, sentence), [state.enabled, sentence]);
  const verdict = verdictOf(outcome);
  const tree = outcome.trees[Math.min(state.treeIndex, outcome.trees.length - 1)];
  const steps = useMemo(() => (tree ? leftmostDerivation(tree) : []), [tree]);
  const byId = new Map(CANDIDATES.map((c) => [c.id, c]));

  return (
    <div className="gram" data-testid="compiler-panel">
      <ChipPanel className="gram__rules" title="文法规则" actions={<span className="faint">点一条规则，把它加进或移出文法</span>}>
        {NONTERMINAL_ORDER.map((lhs) => (
          <div key={lhs} className="gram__rule">
            <span className="gram__lhs mono">{lhs} ::=</span>
            <span className="gram__alts">
              {CANDIDATES.filter((c) => c.lhs === lhs).map((c) => {
                const on = state.enabled.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className="gram__alt mono"
                    data-on={on ? 'true' : undefined}
                    data-locked={c.locked ? 'true' : undefined}
                    aria-pressed={on}
                    disabled={c.locked || autoPlaying}
                    title={c.locked ? '课件给定的规则' : on ? '点一下移出文法' : '点一下加入文法'}
                    data-testid={`gram-rule-${c.id}`}
                    onClick={() => dispatch({ type: 'set', id: c.id, on: !on })}
                  >
                    {c.rhs.map(prettySymbol).join(' ')}
                  </button>
                );
              })}
            </span>
          </div>
        ))}
      </ChipPanel>

      <ChipPanel className="gram__cases" title="测试句子" actions={<span className="faint">{results.filter((r) => casePasses(r.c, r.o)).length} / {results.length} 符合要求</span>}>
        <div className="gram__caselist">
          {results.map(({ c, o }, i) => {
            const ok = casePasses(c, o);
            const v = verdictOf(o);
            return (
              <button
                key={c.id}
                type="button"
                className="gram__case"
                aria-pressed={state.caseIndex === i}
                data-ok={ok ? 'true' : 'false'}
                title={caseDetail(c, o)}
                data-testid={`gram-case-${i}`}
                onClick={() => dispatch({ type: 'selectCase', index: i })}
              >
                <span className="gram__sentence mono">{c.text}</span>
                <span className="gram__expect">{c.expect === 'accept' ? '应接受' : '应拒绝'}</span>
                <span className="gram__verdict" data-verdict={v}>
                  {VERDICT_TEXT[v]}
                </span>
              </button>
            );
          })}
        </div>
        <label className="gram__custom">
          <span className="faint">自己写一句</span>
          <input
            className="mono"
            value={state.custom}
            placeholder="例如 y = z × x − y"
            disabled={autoPlaying}
            data-testid="gram-custom"
            onChange={(e) => dispatch({ type: 'custom', text: e.target.value })}
            onFocus={() => state.caseIndex !== -1 && dispatch({ type: 'custom', text: state.custom })}
          />
        </label>
      </ChipPanel>

      <ChipPanel
        className="gram__views"
        title={
          <Tabs
            aria-label="文法视图"
            value={state.tab}
            onChange={(tab) => dispatch({ type: 'tab', tab })}
            tabs={[
              { value: 'diagram', label: '语法图', testId: 'gram-tab-diagram' },
              { value: 'derivation', label: '推导过程', testId: 'gram-tab-derivation' },
              { value: 'machine', label: '和 C01 对一对', testId: 'gram-tab-machine' },
            ]}
          />
        }
        bodyClassName="gram__views-body"
      >
        {state.tab === 'diagram' ? (
          <div className="gram__diagrams" data-testid="gram-diagrams">
            {NONTERMINAL_ORDER.map((lhs) => (
              <SyntaxDiagram key={lhs} name={lhs} alts={grammar.productions.filter((p) => p.lhs === lhs)} nonterminals={nts} />
            ))}
          </div>
        ) : state.tab === 'machine' ? (
          <Duel state={state} dispatch={dispatch} off={autoPlaying} />
        ) : (
          <div className="gram__deriv" data-testid="gram-derivation">
            <p className="gram__deriv-head mono">{outcome.tokens.map(prettySymbol).join(' ') || '（空句子）'}</p>
            {verdict === 'ambiguous' ? (
              <Segmented
                aria-label="选择语法树"
                value={state.treeIndex}
                onChange={(index) => dispatch({ type: 'showTree', index })}
                options={outcome.trees.map((_, i) => ({ value: i, label: `第 ${i + 1} 棵树`, testId: `gram-tree-${i}` }))}
              />
            ) : null}
            {verdict === 'rejected' ? (
              <p className="gram__fail">推导不出来：{explainFailure(outcome)}。</p>
            ) : (
              <ol className="gram__steps">
                {steps.map((s, i) => {
                  const p = s.productionId ? byId.get(s.productionId) : null;
                  const width = p ? Math.max(1, p.rhs.length) : 1;
                  return (
                    <li key={i}>
                      <span className="mono">
                        {i === 0 ? '' : '⇒ '}
                        {s.form.map((sym, k) => (
                          <span key={k} className={i > 0 && k >= s.expanded && k < s.expanded + width ? 'gram__new' : nts.has(sym) ? 'gram__nt' : undefined}>
                            {prettySymbol(sym)}{' '}
                          </span>
                        ))}
                      </span>
                      {p ? <span className="gram__by mono">{p.lhs} ::= {p.rhs.map(prettySymbol).join(' ')}</span> : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        )}
      </ChipPanel>
    </div>
  );
}

const WHY: Record<Crosscheck['verdict'], string> = {
  order:
    '你的规则里，运算符右边是一整段，所以右边先结合。C01 的编译器用循环来读：每读到一项，就和左边算好的结果合起来，所以从左往右算，和平时一样。规则写成 Expression − Term 也有这个效果，桌上没放这一块。只有一棵树，不等于这棵树就是你想要的。',
  agree: '这一句，两边算出来一样。',
  whole: '两边的次序没有差别。C01 的编译器只算整数，除不尽时丢掉小数。',
  narrow: '两边的次序没有差别。C01 的机器一个数只有 16 位，装不下这么大的结果。',
};

/** The same sentence by the player's rules and by the compiler of the first act: guess first, then the sums side by side. */
function Duel({ state, dispatch, off }: Pick<LevelViewProps<GrammarState, GrammarAction>, 'state' | 'dispatch'> & { off: boolean }) {
  const sentence = currentSentence(state);
  const outcome = useMemo(() => analyse(state.enabled, sentence), [state.enabled, sentence]);
  const check = useMemo(() => (outcome.trees.length === 1 ? crosscheck(outcome.trees[0], outcome.tokens) : null), [outcome]);
  const known = state.bet !== null;
  const apart = known && check?.verdict === 'order';
  const gap = useMemo(() => (known && !apart ? findGap(state.enabled) : null), [known, apart, state.enabled]);
  const sides = check && [
    { who: '你的规则', tree: check.mine.tree, steps: working(check.mine.tree, false).steps, value: check.mine.value },
    { who: 'C01 的编译器', tree: check.compiler.tree, steps: working(check.compiler.tree, true).steps, value: check.compiler.value },
  ];
  return (
    <div className="gram__deriv" data-testid="gram-duel" data-verdict={known ? check?.verdict : undefined}>
      <p className="gram__deriv-head mono">
        {outcome.tokens.map(prettySymbol).join(' ') || '（空句子）'}（{Object.entries(VARIABLES).map(([k, v]) => `${k} = ${v}`).join('，')}）
      </p>
      {!sides ? (
        <p className="gram__fail">{outcome.accepted ? '这句话现在有两棵树。先让它只长一棵，再来对。' : '这句话还没长成树，先补上规则。'}</p>
      ) : !known ? (
        <div className="gram__ask">
          <span>你的规则算出 {plainNumber(check.mine.value)}。C01 的编译器也得这个数吗？</span>
          <Button size="sm" disabled={off} onClick={() => dispatch({ type: 'bet', on: 'same' })} data-testid="gram-bet-same">
            一样
          </Button>
          <Button size="sm" disabled={off} onClick={() => dispatch({ type: 'bet', on: 'differ' })} data-testid="gram-bet-differ">
            不一样
          </Button>
        </div>
      ) : (
        <>
          <div className="gram__duel">
            {sides.map((s) => (
              <div key={s.who} className="gram__side" data-apart={apart ? 'true' : undefined}>
                <span className="gram__who">{s.who}</span>
                <span className="mono">{bracketed(s.tree)}</span>
                <span className="gram__by mono">{s.steps.join('，')}</span>
                <b className="mono">{plainNumber(s.value)}</b>
              </div>
            ))}
          </div>
          <p className="gram__why">{WHY[check.verdict]}</p>
          {gap ? (
            <Button size="sm" disabled={off} onClick={() => dispatch({ type: 'custom', text: gap })} data-testid="gram-gap">
              换一句试试：{gap}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
