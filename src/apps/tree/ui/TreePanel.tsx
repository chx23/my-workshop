import { useState } from 'react';
import type { AppViewProps } from '../../../platform/apps.ts';
import { Button, Segmented, Slider } from '../../../platform/ui/kit.tsx';
import { heights, outcome, rodName } from '../engine/board.ts';
import { CHECKED, FOUR, NARROW, PUZZLES, SAME_AT } from '../engine/exam.ts';
import { BUDGET, DEPTHS, JUDGES, KEEP, METHOD_IDS, METHOD_NAME, WIDTHS, type MethodId } from '../engine/methods.ts';
import { RATES, type PairId } from '../engine/rates.ts';
import { isWin, type Judge } from '../engine/search.ts';
import {
  boardOf, canDrop, choices, duelOf, findings, forceOf, JUDGE_NAME, KEEPS, knows, LEFT_CHOICES, LOOKS, PROBE_NAME, PROBES, rightIn, sameOf, scoreSays, scoreText, thoughtMs, thoughtOf, thousands, trialOf, waysTo, wayText, widthText,
  type TreeAction, type TreeState,
} from '../model.ts';
import { useMind } from './useMind.ts';
import './tree.css';

type Props = AppViewProps<TreeState, TreeAction>;
type Strip = { readonly s: TreeState; readonly go: Props['dispatch']; readonly off: boolean; /** A demonstration is running. */ readonly shown: boolean };

export function TreePanel(props: Props) {
  useMind(props);
  const { act, state, dispatch, autoPlaying } = props;
  const busy = state.job !== null || state.stage === 'growing' || state.duel === 'growing';
  const strip = { s: state, go: dispatch, off: autoPlaying || busy, shown: autoPlaying };
  return (
    <div className="tree-strip chip chip--strong" data-testid="tree-panel" data-stage={act === 'play' ? state.stage : undefined} data-duel={act === 'inspect' ? state.duel : undefined} data-job={state.job?.kind ?? 'none'} data-beads={boardOf(state, act).moves.length}>
      <div className="chip__body">{act === 'play' ? <PlayStrip {...strip} /> : act === 'inspect' ? <InspectStrip {...strip} /> : <BuildStrip {...strip} />}</div>
    </div>
  );
}

const at = <T,>(list: readonly T[], v: T) => list.indexOf(v);
const percent = (x: number) => `${(100 * x).toFixed(1)}%`;

/** A rod by its letter and number, for players without a pointer. */
function RodPicker({ s, act, off, onDrop }: { s: TreeState; act: string; off: boolean; onDrop: (rod: number) => void }) {
  const [column, setColumn] = useState(1);
  const [row, setRow] = useState(1);
  const rod = column + 4 * row, full = heights(boardOf(s, act).moves)[rod] > 3;
  return (
    <div className="tree-rods">
      <Segmented aria-label="哪一列" value={column} onChange={setColumn} options={[...'ABCD'].map((label, value) => ({ value, label, testId: `tree-column-${label}` }))} />
      <Segmented aria-label="哪一行" value={row} onChange={setRow} options={[0, 1, 2, 3].map((value) => ({ value, label: String(value + 1), testId: `tree-row-${value + 1}` }))} />
      <Button size="sm" variant="primary" disabled={off || full || !canDrop(s, act)} onClick={() => onDrop(rod)} data-testid="tree-drop">
        {full ? `${rodName(rod)} 满了` : `放到 ${rodName(rod)}`}
      </Button>
    </div>
  );
}

function PlayStrip({ s, go, off, shown }: Strip) {
  const t = thoughtOf(s), tree = t?.tree ?? null, end = outcome(s.moves);
  const first = tree ? choices(tree) : [];
  const way = tree && s.picked !== null ? waysTo(tree, s.picked) : [];
  const place = way.length ? first.findIndex((id) => tree!.rod[id] === way[0]) : -1;
  const next = tree && s.picked !== null ? choices(tree, s.picked)[0] : undefined;
  return (
    <>
      <RodPicker s={s} act="play" off={off} onDrop={(rod) => go({ type: 'drop', rod })} />
      <Slider label="它最多往前看" value={at<number>(LOOKS, s.look)} min={0} max={LOOKS.length - 1} onChange={(i) => go({ type: 'look', value: LOOKS[i] })} format={() => `${s.look} 步`} disabled={off} testId="tree-look" />
      <Button size="sm" disabled={off || s.moves.length < 2} onClick={() => go({ type: 'undo' })} data-testid="tree-undo">
        悔一步
      </Button>
      <Button size="sm" disabled={shown} onClick={() => go({ type: 'up', value: !s.up })} data-testid="tree-up">
        {s.up ? '低头看棋' : '抬头看树'}
      </Button>
      <Segmented aria-label="重新开始" value="" onChange={(how) => !off && go({ type: 'start', how: how as 'me' })} options={[{ value: 'me', label: '重开，我先', testId: 'tree-start-me' }, { value: 'machine', label: '它先', testId: 'tree-start-machine' }, { value: 'half', label: '接着下半盘', testId: 'tree-start-half' }]} />
      {tree && s.stage !== 'growing' ? (
        <>
          <Slider label="它想过的走法" value={Math.max(0, place)} min={0} max={first.length - 1} onChange={(i) => go({ type: 'pick', id: first[i] })} format={() => (place < 0 ? '还没选' : place ? `第 ${place + 1} 个，共 ${first.length} 个` : '它选的')} disabled={off} testId="tree-peek" />
          {s.picked === null ? (
            <Button size="sm" disabled={off} onClick={() => go({ type: 'pick', id: first[0] })} data-testid="tree-peek-best">
              看它选的
            </Button>
          ) : (
            <>
              <Button size="sm" disabled={off || next === undefined} onClick={() => go({ type: 'pick', id: next! })} data-testid="tree-deeper">
                再往下一步
              </Button>
              <Button size="sm" disabled={off} onClick={() => go({ type: 'pick', id: null })} data-testid="tree-peek-off">
                收起
              </Button>
            </>
          )}
        </>
      ) : null}
      <p className="tree-note" data-testid="tree-note" aria-live="polite">
        {s.stage === 'thinking' ? (
          '机器在想。'
        ) : s.stage === 'growing' ? (
          '每一点是它想过的一个局面。掉下来的枝，是已经看出没用、不再看的。'
        ) : tree && s.picked !== null ? (
          <span>
            假如走 <b>{wayText(way)}</b>，<b>{knows(tree, s.picked)}</b>。
          </span>
        ) : (
          <>
            {end.over ? <b data-testid="tree-end">{end.winner === null ? '和棋。' : end.winner === s.mine ? '你赢了。' : '机器赢了。'}</b> : null}
            {t ? (
              <>
                {end.over && !s.peeked ? <b>还差一步：点一个星点，看看它想过的局面。</b> : null}
                {s.peeked && !s.ended ? <span>它的想法看过了，把这盘下完就过关。</span> : null}
                <span>
                  {t.depth > 1 ? `它先看 1 步，再从头看 2 步${t.depth > 3 ? `，直到 ${t.depth} 步` : t.depth > 2 ? '、3 步' : ''}` : '它只看 1 步'}
                  ，一共 <b data-testid="tree-nodes">{thousands(t.nodes)}</b> 个局面{t.short ? '，到上限了' : ''}，<b>{thoughtMs(s)}</b> 毫秒。
                  {t.last < t.nodes ? `穹顶上是最后一轮的 ${thousands(t.last)} 个。` : '都画在穹顶上。'}
                </span>
                <span>
                  选 <b>{rodName(t.rod)}</b>，<b>{scoreSays(t.score)}</b>
                </span>
              </>
            ) : end.over ? (
              s.peeked ? null : <span>还差一步：看看它的想法。点「接着下半盘」走一步，再点一个星点。</span>
            ) : (
              '四颗连成一条直线就赢，横、竖、斜都算，也可以斜着往上。'
            )}
          </>
        )}
      </p>
    </>
  );
}

function InspectStrip(strip: Strip) {
  const { s, go, off } = strip;
  return (
    <>
      <Segmented aria-label="拆开看哪一处" value={s.probe} onChange={(probe) => !off && go({ type: 'probe', probe })} options={PROBES.map((p) => ({ value: p, label: s.shown[p] ? `✓ ${PROBE_NAME[p]}` : PROBE_NAME[p], testId: `tree-probe-${p}` }))} />
      {s.probe === 'same' ? <SameStrip {...strip} /> : s.probe === 'force' ? <ForceStrip {...strip} /> : <NarrowStrip {...strip} />}
    </>
  );
}

function SameStrip({ s, go, off }: Strip) {
  const r = sameOf(s), { left } = s.guess;
  return (
    <>
      {s.shown.same ? null : (
        <Slider label="剪枝以后，还要看原来的" value={left === null ? 0 : at<number>(LEFT_CHOICES, left) + 1} min={0} max={LEFT_CHOICES.length} onChange={(i) => go({ type: 'guessLeft', value: LEFT_CHOICES[i - 1] ?? null })} format={() => (left === null ? '猜一猜' : `${left}%`)} disabled={off} testId="tree-guess-left" />
      )}
      {r ? (
        <>
          <Segmented aria-label="换一个局面" value={s.sameAt} onChange={(value) => !off && go({ type: 'sameAt', value })} options={SAME_AT.map((_, i) => ({ value: i, label: `局面 ${i + 1}`, testId: `tree-same-${i + 1}` }))} />
          <p className="tree-note" data-testid="tree-same" data-same={r.full.rod === r.cut.rod && r.full.score === r.cut.score}>
            <span>
              穷举看 <b>{thousands(r.full.last)}</b> 个局面，剪枝只看 <b>{thousands(r.cut.last)}</b> 个。{left === null ? '剩' : `你猜 ${left}%，实际`} <b>{percent(r.cut.last / r.full.last)}</b>。
            </span>
            <span>
              穷举选 <b>{rodName(r.full.rod)}</b>，分数 {scoreText(r.full.score)}；剪枝选 <b>{rodName(r.cut.rod)}</b>，分数 {scoreText(r.cut.score)}
            </span>
          </p>
        </>
      ) : (
        <>
          <Button size="sm" variant="primary" disabled={off || (left === null && !s.shown.same)} onClick={() => go({ type: 'reveal' })} data-testid="tree-reveal">
            {s.shown.same ? '再剪一次' : '揭晓'}
          </Button>
          <p className="tree-note">穷举把每种走法都看完。α-β 剪枝（拓展）看出一步不如已有的，就不再看它剩下的应法。</p>
        </>
      )}
    </>
  );
}

/** What each way of searching does, said before anybody has to bet on one. */
const METHOD_SAYS: Readonly<Record<MethodId, string>> = {
  full: '穷举：每一种走法都看，一个不漏。',
  cut: 'α-β 剪枝：没用的枝不看，选的还是同一步。',
  value: '价值网络：看一眼局面就给一个分数，不用下到底。',
  policy: `策略网络：给走法排先后，每步只看前 ${KEEP} 种。`,
};

function ForceStrip({ s, go, off }: Strip) {
  const r = forceOf(s), open = r !== null;
  const t = r?.[s.best], [from, to] = FOUR.usual[METHOD_IDS.indexOf(s.best)];
  return (
    <>
      <Segmented
        aria-label={open ? '看哪一种搜法' : '你猜哪一种看得最深'}
        value={(open ? s.best : (s.guess.deepest ?? '')) as MethodId}
        onChange={(id) => !off && go(open ? { type: 'best', id } : { type: 'guessDeepest', id })}
        options={METHOD_IDS.map((id) => ({ value: id, label: METHOD_NAME[id], testId: `tree-method-${id}` }))}
      />
      {t ? (
        <p className="tree-note" data-testid="tree-force" data-depth={t.depth}>
          <span>
            {METHOD_NAME[s.best]}：几轮一共 {thousands(t.nodes)} 个局面，看完 <b>{t.depth}</b> 步，选 <b>{rodName(t.rod)}</b>，{rightIn(t.rod) ? `往后算 ${CHECKED} 步都守得住` : '会输'}。
          </span>
          <span>这个局面是挑出来的，别的局面多半看{from === to ? '' : ' '}{from === to ? `完 ${to} 步` : `${from} 到 ${to} 步`}。</span>
          <span data-testid="tree-rate">{RATE_TEXT[s.best]()}</span>
        </p>
      ) : (
        <>
          <Button size="sm" variant="primary" disabled={off || !s.guess.deepest} onClick={() => go({ type: 'reveal' })} data-testid="tree-reveal">
            {s.shown.force ? '再比一次' : '揭晓'}
          </Button>
          <p className="tree-note" data-testid="tree-method-says" aria-live="polite">
            {s.guess.deepest ? METHOD_SAYS[s.guess.deepest] : `${METHOD_SAYS.value}${METHOD_SAYS.policy}`}
          </p>
        </>
      )}
    </>
  );
}
const versus = (id: PairId, other: string) => {
  const r = RATES[id];
  return `和${other}下 ${r.games} 盘，得分 ${percent(r.rate)}（和棋算半盘）。只下了 ${r.games} 盘，真实水平大约在 ${percent(r.low)} 到 ${percent(r.high)} 之间。`;
};
const RATE_TEXT: Readonly<Record<MethodId, () => string>> = {
  full: () => '每一种走法都看。看不到底的局面它分不出好坏，所以星点是灰白的。',
  cut: () => versus('cut-full', '穷举'),
  value: () => versus('value-cut', '不会打分的'),
  policy: () => versus('keep8', '不用策略网络的'),
};

/** What so many moves are worth in whole games. */
function keepText(keep: number): string {
  const r = RATES[`keep${keep}` as PairId], even = r.low < 0.5 && r.high > 0.5;
  return `${keep < 16 ? `留 ${keep} 种的` : '全部都看、只排先后的'}，和不用策略网络的下 ${r.games} 盘，得分 ${percent(r.rate)}（和棋算半盘）。白线是误差范围：真实水平大约在 ${percent(r.low)} 到 ${percent(r.high)} 之间${even ? '，分不出高低' : ''}。`;
}

function NarrowStrip({ s, go, off }: Strip) {
  const t = duelOf(s), block = rodName(NARROW.block);
  return (
    <>
      <Slider label="策略网络每步留" value={at<number>(KEEPS, s.keep)} min={0} max={KEEPS.length - 1} onChange={(i) => go({ type: 'keep', value: KEEPS[i] })} format={() => widthText(s.keep)} disabled={off} testId="tree-keep" />
      {s.duel === 'strike' ? (
        <RodPicker s={s} act="inspect" off={off} onDrop={(rod) => go({ type: 'strike', rod })} />
      ) : (
        <Button size="sm" variant="primary" disabled={off} onClick={() => go({ type: 'duel' })} data-testid="tree-duel">
          {s.duel === 'set' ? '让它走一步' : '同样的局面再来一次'}
        </Button>
      )}
      <p className="tree-note" data-testid="tree-duel-note" aria-live="polite">
        {s.duel === 'strike'
          ? s.miss === null
            ? `它走了 ${rodName(t!.rod)}，以为${isWin(t!.score) ? '' : '分数是 '}${scoreText(t!.score)}。其实你有一步就能赢，找到它。`
            : `${rodName(s.miss)} 还连不成四颗。再找找。`
          : s.duel === 'lost'
            ? `轮到它时，${block} 被剪在外面；它走完以后，也没算到你会放在 ${block}。多留几种走法，再来一次。`
            : s.duel === 'held'
              ? `它看见了，走 ${rodName(t!.rod)} 挡住。${s.broke ? '' : '现在把走法留少一点，看它什么时候看不见。'}`
              : s.duel === 'set'
                ? '轮到机器走。你已经连了三颗，它必须挡。铜柱上的光越高，策略网络越看好；暗下去的就不看了。'
                : '机器在想。'}
      </p>
      {s.duel === 'set' ? (
        <p className="tree-note" data-testid="tree-keep-rate">
          {keepText(s.keep)}
        </p>
      ) : null}
    </>
  );
}

function BuildStrip({ s, go, off }: Strip) {
  const { setup: c } = s, trial = trialOf(s);
  const set = (patch: Partial<typeof c>) => !off && go({ type: 'set', patch });
  return (
    <>
      <Slider label="看几步" value={c.depth} min={DEPTHS[0]} max={DEPTHS[DEPTHS.length - 1]} onChange={(depth) => set({ depth })} format={(v) => `${v} 步`} disabled={off} testId="tree-depth" />
      <Segmented aria-label="剪不剪枝" value={c.cut ? 1 : 0} onChange={(v) => set({ cut: v === 1 })} options={[{ value: 0, label: '不剪枝', testId: 'tree-cut-0' }, { value: 1, label: 'α-β 剪枝', testId: 'tree-cut-1' }]} />
      <Segmented<Judge> aria-label="看不到底的局面怎么打分" value={c.judge} onChange={(judge) => set({ judge })} options={JUDGES.map((j) => ({ value: j, label: JUDGE_NAME[j], testId: `tree-judge-${j}` }))} />
      <Slider label="策略网络每步留" value={at<number>(WIDTHS, c.width)} min={0} max={WIDTHS.length - 1} onChange={(i) => set({ width: WIDTHS[i] })} format={() => widthText(c.width)} disabled={off} testId="tree-width" />
      <Button size="sm" disabled={off} onClick={() => go({ type: 'trial' })} data-testid="tree-trial">
        {s.job?.kind === 'trial' ? '正在试走' : '试走八题'}
      </Button>
      <Segmented aria-label="看哪一题" value={s.focus} onChange={(index) => go({ type: 'focus', index })} options={PUZZLES.map((_, i) => ({ value: i, label: `${trial ? (trial[i].right ? '✓' : '✗') : ''}${i + 1}`, testId: `tree-puzzle-${i + 1}` }))} />
      {trial ? (
        <p className="sr-only" data-testid="tree-report">
          {findings(trial).map((f) => `${f.label}：${f.detail}`).join('；')}
        </p>
      ) : null}
    </>
  );
}
