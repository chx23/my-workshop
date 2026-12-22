import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { show, sum, weigh } from '../engine/knapsack.ts';
import { textOfBits } from '../engine/message.ts';
import { atDial, atRule, BACK, INSIDE, OUTSIDE, rackWeights, ROUND, type LockState, type Tried } from '../model.ts';
import { Balance, MOST } from './Balance.tsx';
import { PrivateDial } from './Dial.tsx';
import { Counter, Keys, Letter, Rack, RackWeight, SCALES, Signpost, Slip, Token } from './fittings.tsx';
import { codeFont, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { StationProps } from './HallStation.tsx';
import { BankKey, girth, Readout, Weight } from './parts.tsx';
import { CopperLamp } from './Rooms.tsx';

const SOFT = '#e3cfae';

/** What the scales behind the door are being used for: the player's own number, or the rule by itself. */
interface Desk {
  readonly weights: readonly number[];
  readonly load: number | null;
  readonly tried: Tried;
  readonly left: number;
  readonly next: number | null;
  readonly done: boolean;
}
function deskOf(s: LockState, rule: boolean): Desk {
  if (rule) {
    const r = atRule(s);
    return { weights: rackWeights(s.rack), load: r.load, tried: s.ruleTried, left: r.left, next: r.next, done: r.done };
  }
  const d = atDial(s);
  return { weights: INSIDE, load: d?.landed ? d.load : null, tried: s.tried, left: d?.left ?? 0, next: d?.landed ? d.next : null, done: d?.done ?? false };
}

function vaultLines(s: LockState, d: Desk): DisplayLine[] {
  const at = atDial(s);
  if (!at) {
    const back = s.opened.flat();
    return [{ text: `打开了：${s.text ? textOfBits(back) : s.opened.map(show).join(' ')}`, size: 0.46, color: '#7ff0b2' }, { text: '和门外写的一模一样', size: 0.33, color: SOFT }];
  }
  if (!at.landed) return [{ text: s.turned ? `${s.turned} × ${BACK} = ${s.turned * BACK}` : `投进来的是 ${at.total}`, size: 0.46 }, { text: s.turned ? `转到 ${at.total} 会停住` : `转轮子：指针比它快 ${BACK} 倍`, size: 0.33, color: SOFT }];
  if (at.done) return [{ text: `配平了：${show(s.tried as number[])}`, size: 0.46, color: '#7ff0b2' }, { text: `${INSIDE.filter((_, i) => s.tried[i]).join(' + ')} = ${at.load}`, size: 0.33, color: SOFT }];
  if (at.left === at.load) return [{ text: `${at.total} × ${BACK} = ${at.total * BACK}，停在 ${at.load}`, size: 0.46 }, { text: `去掉 ${Math.floor((at.total * BACK) / ROUND)} 圈。从最重的砝码开始试`, size: 0.33, color: SOFT }];
  return [{ text: `还差 ${d.left}`, size: 0.46 }, { text: `再试 ${INSIDE[d.next!]}`, size: 0.33, color: SOFT }];
}
function ruleLines(s: LockState, d: Desk): DisplayLine[] {
  const w = d.next === null ? 0 : d.weights[d.next];
  if (!d.done) return [{ text: d.left === d.load ? `称出 ${d.load}` : `还差 ${d.left}`, size: 0.46 }, { text: d.left === d.load ? `从最重的 ${w} 开始，放得下就留` : `再试 ${w}`, size: 0.33, color: SOFT }];
  if (d.left) return [{ text: `卡住了，还差 ${d.left}`, size: 0.46, color: '#ff8b6e' }, { text: `可是 ${OUTSIDE[0]} + ${OUTSIDE[1]} = ${weigh(OUTSIDE, [1, 1, 0, 0])}，明明有答案`, size: 0.33, color: SOFT }];
  return s.shown.rule ? [{ text: `${d.weights.length} 眼就定了：${show(s.ruleTried as number[])}`, size: 0.46, color: '#7ff0b2' }, { text: '每个都比前面加起来还重', size: 0.33, color: SOFT }] : [{ text: '换成公开砝码，还行吗？', size: 0.46 }, { text: '按一个键，猜一下', size: 0.33, color: SOFT }];
}

export function VaultStation({ state: s, dispatch, live, rule, bare = false }: StationProps & { rule: boolean; /** Only the furniture: seen through the door while something else is going on. */ bare?: boolean }) {
  const pans = useRef({ left: new THREE.Vector3(), right: new THREE.Vector3() });
  const d = deskOf(s, rule), at = atDial(s);
  const put = weigh(d.weights, d.tried.map((t) => t ?? 0));
  // a weight that turns out too heavy stands on the pan for a moment before it goes back
  const visit = useRef<{ index: number; t: number } | null>(null);
  const before = useRef(d);
  if (before.current.tried !== d.tried) {
    const i = before.current.next;
    visit.current = i !== null && before.current.tried[i] === null && d.tried[i] === 0 && before.current.left > 0 ? { index: i, t: 0 } : null;
  }
  before.current = d;
  useFrame((_, dt) => {
    const v = visit.current;
    if (v && (v.t += Math.min(dt, 0.05)) > 0.85) visit.current = null;
  }, -0.8);
  const grown = useSpring(d.load === null ? 0 : 1, 120, 13);
  const lean = () => {
    if (d.load === null) return 0;
    const v = visit.current, diff = put + (v && v.t > 0.3 ? d.weights[v.index] : 0) - d.load;
    return diff ? Math.sign(diff) * Math.min(MOST, 0.045 + Math.abs(diff) * 0.012) : 0;
  };
  const lines = useMemo(() => (rule ? ruleLines(s, d) : vaultLines(s, d)), [s, rule]);
  const press = (index: number) => dispatch(rule ? { type: 'rule', index } : { type: 'try', index });
  const metal = rule && s.rack === 'public' ? 'steel' : 'brass';
  const asking = rule && s.rack === 'private' && d.done && !s.shown.rule;
  return (
    <group>
      <CopperLamp position={[SCALES[0], 9.4, 1.4]} drop={9} spread={3.4} />
      <Rack sign={bare ? '' : metal === 'steel' ? '门外那四个公开砝码' : '私有砝码，只有你有'} bits={d.tried} next={d.done ? null : d.next} live={live && d.next !== null && !d.done} onFlip={(i) => i === d.next && press(i)} />
      <Balance position={SCALES} pans={pans} lean={lean} />
      {d.weights.map((w, i) => (
        <RackWeight key={`${metal}${i}`} index={i} value={w} metal={metal} mute={bare} pans={pans} live={live && d.next === i && !d.done} where={() => (d.tried[i] === 1 || visit.current?.index === i ? 'left' : null)} onTap={() => press(i)} onDrop={(on) => on && press(i)} />
      ))}
      <Load pans={pans} value={d.load} grown={grown} />
      <PrivateDial position={[5.02, 4.35, -3.75]} marks={ROUND} times={BACK} plain={bare} turned={rule ? (d.load ?? 0) / BACK : s.turned} total={at?.total ?? 0} live={live && !rule && Boolean(at) && !at!.landed} onTurn={(by) => dispatch({ type: 'turn', by })} />
      <Tray state={s} empty={rule || bare} />
      {bare ? null : <>
      <Readout position={[1.75, 1.5, 2.6]} lines={lines} width={6.4} height={1} />
      {rule ? <Signpost state={s} live={live} onGo={(probe) => dispatch({ type: 'probe', probe })} /> : null}
      <Counter warm>
        {rule ? null : <Letter state={s} inside />}
        {rule ? <Reason weights={d.weights} /> : null}
        {rule ? (
          <Keys>
            <BankKey position={[0, 0, -0.5]} width={3.9} depth={0.88} text={asking || !s.bet ? '换成公开的也行' : '挂上公开砝码'} main={asking} disabled={!live || (!asking && !(s.shown.rule && s.rack === 'private'))} onPress={() => dispatch(asking ? { type: 'bet', answer: 'yes' } : { type: 'rack', rack: 'public' })} />
            <BankKey position={[0, 0, 0.56]} width={3.9} depth={0.88} text={asking || !s.bet ? '换了就不行' : '挂回私有砝码'} main={asking} disabled={!live || (!asking && !(s.shown.rule && d.done && s.rack === 'public'))} onPress={() => dispatch(asking ? { type: 'bet', answer: 'no' } : { type: 'rack', rack: 'private' })} />
          </Keys>
        ) : (
          <Keys>
            <BankKey position={[0, 0, -0.5]} width={3.5} depth={0.92} main text={at ? '转到底' : '再锁一条'} disabled={!live || Boolean(at?.landed)} onPress={() => (at ? dispatch({ type: 'turn', by: at.total }) : dispatch({ type: 'write', text: s.text ?? show(s.bits) }))} />
            <BankKey position={[0, 0, 0.6]} width={3.5} depth={0.76} text="剩下的照样打开" disabled={!live || !at || s.opened.length < 2} onPress={() => dispatch({ type: 'rest' })} />
          </Keys>
        )}
      </Counter>
      </>}
    </group>
  );
}

/** Why four looks are enough, or not: each weight against all the lighter ones together. */
function Reason({ weights }: { weights: readonly number[] }) {
  return (
    <Slip at={-2.6} width={6.2} deps={[weights]} text="每一个和前面加起来的比一比更重不够重" draw={(c, w, h) => {
      c.font = uiFont(h * 0.145, 600);
      c.fillStyle = '#6b532f';
      c.fillText('每一个，和前面加起来的比一比', w * 0.03, h * 0.14);
      weights.slice(1).forEach((v, i) => {
        const before = weights.slice(0, i + 1), all = sum(before), y = h * (0.39 + i * 0.235), wins = v > all;
        c.font = codeFont(h * 0.19, 700);
        c.fillStyle = '#23180c';
        c.fillText(String(v).padStart(2), w * 0.03, y);
        c.fillText(`${before.join(' + ')}${i ? ` = ${all}` : ''}`, w * 0.3, y);
        c.font = uiFont(h * 0.17, 700);
        c.fillStyle = wins ? '#1d6b3c' : '#b02d18';
        c.fillText(wins ? '重过' : '不如', w * 0.145, y);
      });
    }} />
  );
}

/** What the dial hands over: a copper piece as heavy as the number it stopped at. */
function Load({ pans, value, grown }: { pans: React.RefObject<{ right: THREE.Vector3 }>; value: number | null; grown: { readonly current: number } }) {
  const ref = useRef<THREE.Group>(null), last = useRef(value ?? 1);
  if (value) last.current = value;
  useFrame(() => {
    const g = ref.current!, k = Math.max(0, grown.current);
    g.visible = k > 0.01 && last.current > 0;
    g.scale.setScalar(Math.max(0.001, k));
    g.position.copy(pans.current.right);
    g.position.y += (1 - Math.min(1, k)) * 1.6;
    g.position.z += 0.1;
  });
  return (
    <group ref={ref}>
      <Weight value={last.current} metal="copper" />
      <group position={[0, 0, girth(last.current)]} />
    </group>
  );
}

/** Numbers slide out of the wall below the dial and wait in a row; the one at hand stands in front. */
function Tray({ state: s, empty }: { state: LockState; empty: boolean }) {
  const waiting = empty ? [] : s.sent.slice(s.opened.length);
  return (
    <group position={[8.75, 1.05, -3.3]}>
      <Block mat="brass" size={[1.8, 1.1, 0.14]} position={[0, 0.3, -0.5]} bevel={0.04} />
      <Block mat="rubber" tint="#060403" size={[1.3, 0.34, 0.06]} position={[0, 0.5, -0.42]} bevel={0.02} cast={false} />
      <Block mat="walnut" tint="#a98a6c" size={[2.0, 0.14, 1.9]} position={[0, -0.4, 0.4]} bevel={0.04} />
      <Block mat="walnut" tint="#7a5f49" size={[1.5, 2.3, 1.5]} position={[0, -1.6, 0.3]} bevel={0.06} />
      {waiting.map((v, i) => (
        <group key={s.opened.length + i} position={[i ? 0.62 : -0.45, 0.12 + (i ? 0 : 0.02), i ? 0.95 - i * 0.34 : 0.9]} rotation={[-0.18, 0, 0]}>
          <Token value={v} />
        </group>
      ))}
    </group>
  );
}
