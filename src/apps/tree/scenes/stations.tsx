import { useMemo } from 'react';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import type { DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { outcome, rodName, sideOf } from '../engine/board.ts';
import { PUZZLES } from '../engine/exam.ts';
import { AT_MOST } from '../engine/search.ts';
import { BUDGET, DEPTHS, JUDGES, METHOD_NAME, WIDTHS } from '../engine/methods.ts';
import { RATES, type PairId } from '../engine/rates.ts';
import { duelOf, forceOf, KEEPS, knows, LEFT_CHOICES, LOOKS, PROBE_NAME, PROBES, rightIn, sameOf, scoreSays, scoreText, thoughtMs, thoughtOf, thousands, trialOf, unsure, waysTo, wayText, widthText, type TreeAction, type TreeState } from '../model.ts';
import { Dial, Key, Lectern, Plate, Press, Screen, Signs, Switch } from './desk.tsx';
import { Minis } from './Minis.tsx';

/** What stands left and right of the rack in each act: the controls and what they answer. */
interface Props { readonly state: TreeState; readonly dispatch: (a: TreeAction) => void; readonly live: boolean }
const DIM = '#b9c6e8', GOOD = '#7ff0b2', BAD = '#ff8b6e', WARM = '#ffd58a';
const at = <T,>(list: readonly T[], v: T) => list.indexOf(v);

export function PlayDesk({ state: s, dispatch, live }: Props) {
  const free = live && s.job === null && s.stage !== 'growing';
  const lines = useMemo<DisplayLine[]>(() => {
    const t = thoughtOf(s), end = outcome(s.moves);
    // its choice is not given away while the tree is still growing
    if (s.stage === 'thinking' || s.stage === 'growing') return [{ text: '机器在想', size: 0.42 }];
    if (t?.tree && s.picked !== null) {
      const score = t.tree.score[s.picked], way = waysTo(t.tree, s.picked), open = unsure(t.tree, s.picked);
      return [{ text: way.length > 4 ? `假如走到第 ${way.length} 步` : `假如走 ${wayText(way)}`, size: 0.38 }, { text: knows(t.tree, s.picked), size: 0.4, color: '#ffffff' }, { text: open ? `没看完，只知道${t.tree.bound[s.picked] === AT_MOST ? '上' : '下'}限` : score > 0 ? '对机器有利' : score < 0 ? '对你有利' : '不分上下', size: 0.36, color: open ? DIM : score > 0 ? '#8fbcff' : score < 0 ? '#ffb27a' : DIM }];
    }
    const result = !end.over ? null : end.winner === null ? '和棋' : end.winner === s.mine ? '你赢了' : '机器赢了';
    if (!t) return [{ text: result ?? (s.moves.length ? '轮到你走' : '你先走'), size: 0.42, color: result ? WARM : undefined }, { text: result ? '再下一盘，看它怎样想' : '它走完，这里有数字', size: 0.32, color: DIM }];
    const last = result ?? `它选 ${rodName(t.rod)}，${scoreSays(t.score)}`;
    return [{ text: `看了 ${thousands(t.nodes)} 个局面`, size: 0.4 }, { text: `${t.depth} 步，${thoughtMs(s)} 毫秒`, size: 0.36, color: DIM }, { text: last, size: 0.38, color: end.over ? WARM : '#ffffff' }];
  }, [s]);
  return (
    <Lectern side={1} back={<Screen lines={lines} />}>
      <Dial x={-0.85} name="最多往前看" text={`${s.look} 步`} value={at<number>(LOOKS, s.look)} steps={LOOKS.length} live={free} onChange={(i) => dispatch({ type: 'look', value: LOOKS[i] })} />
      <Key position={[1.02, 0, -0.42]} text={s.up ? '低头看棋' : '抬头看树'} width={1.62} on={s.up} live={live} onPress={() => dispatch({ type: 'up', value: !s.up })} />
      <Key position={[1.02, 0, 0.42]} text="悔一步" width={1.62} live={free && s.moves.length > 1} onPress={() => dispatch({ type: 'undo' })} />
    </Lectern>
  );
}

const KEPT: readonly { readonly keep: number; readonly id: PairId }[] = KEEPS.map((keep) => ({ keep, id: `keep${keep}` as PairId }));
/** How often a machine wins that keeps so many moves, against one that keeps them all. Measured, with its 95 % interval. */
function Chart({ keep }: { keep: number }) {
  const W = 4.1, H = 1.8, top = 0.92;
  const y = (rate: number) => -0.5 + rate * top;
  return (
    <group position={[0, 0.2, 0]}>
      <Screen lines={[]} width={W} height={H} />
      {/* even strength */}
      <mesh position={[0, y(0.5) + 0.1, 0.028]}>
        <planeGeometry args={[W - 0.3, 0.016]} />
        <meshBasicMaterial color="#a98a4e" toneMapped={false} />
      </mesh>
      {KEPT.map(({ keep: k, id }, i) => {
        const r = RATES[id], x = (i - (KEPT.length - 1) / 2) * 0.49, on = k === keep;
        return (
          <group key={id} position={[x, 0.1, 0]}>
            <mesh position={[0, (y(r.rate) + y(0)) / 2, 0.03]}>
              <planeGeometry args={[0.3, Math.max(0.01, r.rate * top)]} />
              <meshBasicMaterial color={on ? '#ffc04f' : '#4c78d6'} toneMapped={false} />
            </mesh>
            <mesh position={[0, (y(r.low) + y(r.high)) / 2, 0.035]}>
              <planeGeometry args={[0.035, (r.high - r.low) * top]} />
              <meshBasicMaterial color="#ffffff" toneMapped={false} />
            </mesh>
            <Engraving glow text={k < 16 ? String(k) : '全部'} height={0.28} color={on ? '#ffd58a' : DIM} position={[0, -0.66, 0.03]} />
            <Engraving glow text={`${Math.round(100 * r.rate)}%`} height={0.23} color={on ? '#ffd58a' : '#ffffff'} position={[0, y(r.high) + 0.13, 0.03]} />
          </group>
        );
      })}
      <Engraving glow text={`和不用策略网络的下 ${RATES.keep8.games} 盘，得分`} height={0.27} color="#ffffff" position={[0, 0.72, 0.03]} />
    </group>
  );
}

export function InspectDesk({ state: s, dispatch, live }: Props) {
  const free = live && s.job === null && s.duel !== 'growing';
  const lines = useMemo<DisplayLine[]>(() => {
    if (s.probe === 'same') {
      const r = sameOf(s);
      if (!r) return [{ text: '剪枝会不会', size: 0.42 }, { text: '改变选的那一步？', size: 0.42 }];
      return [
        { text: `穷举 ${thousands(r.full.last)} 个，选 ${rodName(r.full.rod)}`, size: 0.36, color: DIM },
        { text: `剪枝 ${thousands(r.cut.last)} 个，选 ${rodName(r.cut.rod)}`, size: 0.36, color: '#ffffff' },
        { text: `分数都是 ${scoreText(r.cut.score)}`, size: 0.36, color: GOOD },
      ];
    }
    const t = forceOf(s)?.[s.best];
    if (!t) return [{ text: '每种只许看', size: 0.4 }, { text: `${thousands(BUDGET)} 个局面`, size: 0.46, color: '#ffffff' }];
    return [
      { text: METHOD_NAME[s.best], size: 0.38 },
      { text: `看完 ${t.depth} 步`, size: 0.42, color: '#ffffff' },
      { text: `选 ${rodName(t.rod)}，${rightIn(t.rod) ? '守得住' : '会输'}`, size: 0.38, color: rightIn(t.rod) ? GOOD : BAD },
    ];
  }, [s]);
  const t = duelOf(s), { left } = s.guess, guessed = s.shown.same || left !== null;
  return (
    <>
      <Lectern side={-1} back={<group position={[0, 0.22, 0]}><Signs items={PROBES.map((id) => ({ id, text: `${s.shown[id] ? '✓ ' : ''}${PROBE_NAME[id]}`, on: s.probe === id, live: free }))} onPick={(probe) => dispatch({ type: 'probe', probe })} /></group>}>
        {s.probe === 'same' ? (
          // the first stop is no guess at all
          <Dial x={0} name={s.shown.same ? '你猜还要看' : '剪枝以后还要看'} text={left === null ? '猜一猜' : `${left}%`} value={left === null ? 0 : at<number>(LEFT_CHOICES, left) + 1} steps={LEFT_CHOICES.length + 1} live={free && !s.shown.same} onChange={(i) => dispatch({ type: 'guessLeft', value: LEFT_CHOICES[i - 1] ?? null })} />
        ) : s.probe === 'narrow' ? (
          <Dial x={0} name="策略网络每步留" text={widthText(s.keep)} value={at<number>(KEEPS, s.keep)} steps={KEEPS.length} live={free} onChange={(i) => dispatch({ type: 'keep', value: KEEPS[i] })} />
        ) : (
          <>
            <Plate text={forceOf(s) ? '点一棵树的名字' : '哪棵树长得最高？'} position={[0, 0.02, -0.42]} height={0.4} />
            <Plate text={forceOf(s) ? '看它选的路' : '点它的名字来猜'} position={[0, 0.02, 0.2]} height={0.4} color="#ffffff" />
          </>
        )}
      </Lectern>
      <Lectern side={1} width={s.probe === 'narrow' ? 4.1 : 3.8} back={s.probe === 'narrow' ? <Chart keep={s.keep} /> : <Screen lines={lines} />}>
        {s.probe === 'narrow' ? (
          <Press x={0} text={s.duel === 'set' ? '让它走一步' : s.duel === 'strike' ? `它走了 ${rodName(t!.rod)}` : s.duel === 'lost' || s.duel === 'held' ? '再来一次' : '它在想'} lit={s.duel === 'thinking' || s.duel === 'growing'} live={free && s.duel !== 'strike'} color="#3f7dff" onPress={() => dispatch({ type: 'duel' })} />
        ) : s.probe === 'same' ? (
          <group position={[0, 0, 0.1]}>
            <Switch on={Boolean(sameOf(s))} live={free && guessed} onThrow={() => dispatch(sameOf(s) ? { type: 'sameAt', value: (s.sameAt + 1) % 3 } : { type: 'reveal' })} />
            <Plate text={sameOf(s) ? '换一个局面' : guessed ? '拉闸剪枝' : '先猜，再拉闸'} position={[0, 0.02, 0.78]} color="#ffffff" />
          </group>
        ) : (
          <Press x={0} text={forceOf(s) ? '再比一次' : '开始比'} lit={s.job !== null} live={free && s.guess.deepest !== null} onPress={() => dispatch({ type: 'reveal' })} />
        )}
      </Lectern>
    </>
  );
}

export function BuildDesk({ state: s, dispatch, live }: Props) {
  const free = live && s.job === null, { setup: c } = s, trial = trialOf(s);
  const p = PUZZLES[s.focus], a = trial?.[s.focus];
  const lines = useMemo<DisplayLine[]>(
    () => [
      { text: `第 ${s.focus + 1} 题：${sideOf(p.moves) ? '蓝色' : '浅色'}走，${p.kind === 'win' ? `${p.within} 步里能赢` : '走错就会输'}`, size: 0.37 },
      a ? { text: a.thought.short ? '局面数用光，没想完' : `它走 ${rodName(a.rod)}，${a.right ? '走对了' : `该走 ${p.answers.map(rodName).join(' 或 ')}`}`, size: 0.36, color: a.right ? GOOD : BAD } : { text: s.job ? '正在试走' : '还没试走', size: 0.36, color: DIM },
      { text: a ? `看了 ${thousands(a.thought.nodes)} 个局面` : `每题最多 ${thousands(BUDGET)} 个`, size: 0.34, color: DIM },
    ],
    [s.focus, p, a, s.job]
  );
  const set = (patch: Partial<typeof c>) => dispatch({ type: 'set', patch });
  return (
    <>
      <Lectern side={-1} width={4.2}>
        <Dial x={-1.0} name="往前看" text={`${c.depth} 步`} value={at<number>(DEPTHS, c.depth)} steps={DEPTHS.length} live={free} onChange={(i) => set({ depth: DEPTHS[i] })} />
        <group position={[1.05, 0, -0.06]}>
          <Switch on={c.cut} live={free} onThrow={() => set({ cut: !c.cut })} />
          <Plate text="α-β 剪枝" position={[0, 0.02, 0.56]} />
          <Plate text={c.cut ? '接通' : '断开'} position={[0, 0.02, 0.98]} color="#ffffff" />
        </group>
      </Lectern>
      <Lectern side={1} width={4.6} back={<Screen width={4.2} lines={lines} />}>
        <Dial x={-1.5} name="策略网络留" text={widthText(c.width)} radius={0.38} value={at<number>(WIDTHS, c.width)} steps={WIDTHS.length} live={free} onChange={(i) => set({ width: WIDTHS[i] })} />
        {JUDGES.map((j, i) => (
          <Key key={j} position={[0.16, 0, -0.64 + i * 0.64]} width={1.54} depth={0.44} text={['不打分', '没训练过', '价值网络'][i]} on={c.judge === j} live={free} onPress={() => set({ judge: j })} />
        ))}
        <Press x={1.66} text="试走八题" lit={Boolean(trial) || s.job !== null} live={free} color="#ff6a3d" onPress={() => dispatch({ type: 'trial' })} />
      </Lectern>
      <Minis marks={trial ? trial.map((x) => x.right) : null} focus={s.focus} live={live} onPick={(index) => dispatch({ type: 'focus', index })} />
    </>
  );
}
