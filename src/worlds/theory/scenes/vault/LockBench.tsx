import { useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { COURSE_KEYS, modPow } from '../../engine/rsa.ts';
import { pileEdgeLog } from '../../engine/tsp.ts';
import { durationOfLog, takes } from '../../levels/scale.ts';
import { KEY_BITS, MESSAGE, MOD, P, PHI, Q, TRY_GUESSES, codes, guessFor, keyExponent, keyTeeth, lastTry, letter, nextTooth, publicKey, replyCipher, ringBase, thiefNeeds, trueD, type T05Action, type T05State } from '../../levels/T05.runtime.ts';
import { NamePlate } from '../attic/RuleRack.tsx';
import { Riser } from '../attic/Desk.tsx';
import { Jewel, Plate, Press, Print } from '../kit.tsx';
import { AskBoard, Notice } from './Boards.tsx';
import { ByteLock, useByteLock } from './ByteLock.tsx';
import { DialFace, type Spin } from './DialFace.tsx';
import { KeyRail } from './KeyRail.tsx';
import { KeyShop } from './KeyShop.tsx';
import { COSMIC, Pile } from './Pile.tsx';
import { Lights, RoundDoor, boxesFrom } from './Room.tsx';
import { DOOR, STATIONS } from './layout.ts';

const TABS = [
  { tab: 'keys', text: '配钥匙' },
  { tab: 'enc', text: '上锁' },
  { tab: 'dec', text: '开锁' },
  { tab: 'pick', text: '撬锁' },
] as const;
const PER_SECOND = 9;
/** Keys there are to try, as a power of ten. */
export const keysLog = (bits: number) => (bits === KEY_BITS[0] ? Math.log10(MOD) : bits * Math.log10(2));

const GOLD = '#ffd48a', GREEN = '#8df0b4', RED = '#ff9a7c', BLUE = '#8fc4ff';

/** One strongbox: what goes in on paper, what came out in the window. */
function Strongbox({ x, tag, input, output, extra, on, live, onPick }: { x: number; tag: string; input: number; output: number | null; extra: string; on: boolean; live: boolean; onPick: () => void }) {
  return (
    <group position={[x, 4.05, -0.5]}>
      <Press onPress={onPick} disabled={!live || on} sound="relay">
        {(hot) => (
          <>
            <Block mat="steel" tint={on ? '#c5d1df' : hot ? '#b4c1d1' : '#8593a5'} size={[3.5, 1.5, 0.7]} position={[0, 0, -0.3]} bevel={0.1} />
            {on ? <Block mat="brass" size={[3.56, 0.08, 0.76]} position={[0, -0.74, -0.3]} bevel={0.02} /> : null}
            <Block mat="paper" tint={on ? '#fff0cf' : '#cbbd9d'} size={[1.36, 1.0, 0.05]} position={[-0.92, 0, 0.06]} bevel={0.02} />
            <Print text={tag} height={0.4} color="#5a4020" position={[-0.92, 0.27, 0.09]} />
            <Print text={String(input)} height={0.62} weight={700} color="#20160a" position={[-0.92, -0.16, 0.09]} />
            <Plate text={output === null ? '…' : String(output)} position={[0.72, 0.08, 0.1]} width={1.44} height={0.82} size={0.76} color={output === null ? '#50647c' : '#ffd27a'} />
            <Print text={extra} height={0.34} weight={700} glow color="#dbe7f7" position={[0.72, -0.53, 0.06]} />
            <Jewel position={[-0.06, 0, 0.08]} radius={0.09} color="#43d17c" on={output !== null} />
          </>
        )}
      </Press>
    </group>
  );
}

function Button({ text, x, w, on, live, strong = false, onPress }: { text: string; x: number; w: number; on: boolean; live: boolean; strong?: boolean; onPress: () => void }) {
  return (
    <group position={[x, 0.5, 2.75]} rotation={[-0.5, 0, 0]}>
      <Press onPress={onPress} disabled={!live || !on} sound="relay" reach={[w, 0.66, 0.2]}>
        {(hot) => <Plate text={text} width={w} height={0.6} size={0.48} tint={hot ? '#3a2408' : strong && on ? '#4a2c06' : undefined} color={on ? '#ffd27a' : '#6f7b8b'} />}
      </Press>
    </group>
  );
}

const LENGTH = 6.2;
const stopAt = (i: number) => (i / (KEY_BITS.length - 1) - 0.5) * LENGTH;

function KeyLength({ state, dispatch, live }: { state: T05State; dispatch: (a: T05Action) => void; live: boolean }) {
  return (
    <group position={[-3.4, 0.34, 2.9]} rotation={[0.3, 0, 0]}>
      <Block mat="iron" size={[LENGTH + 1.4, 0.3, 1.7]} position={[0, -0.18, 0.16]} bevel={0.09} />
      <Slider position={[0, 0, -0.1]} length={LENGTH} value={state.bits / (KEY_BITS.length - 1)} steps={KEY_BITS.length} disabled={!live} onChange={(v) => dispatch({ type: 'bits', index: Math.round(v * (KEY_BITS.length - 1)) })}>
        <group position={[0, 0.72, 0.05]} rotation={[-0.3, 0, 0]}>
          <Block mat="brass" size={[0.07, 0.62, 0.07]} position={[0, -0.28, -0.04]} />
          <Plate text={`${KEY_BITS[state.bits]} 位`} width={1.42} height={0.52} size={0.44} color="#ffd27a" />
        </group>
      </Slider>
      {KEY_BITS.map((b, i) => (
        <group key={b} position={[stopAt(i), 0, 0.44]} rotation={[-Math.PI / 2 + 0.2, 0, 0]}>
          <Print text={String(b)} height={0.38} glow color={i === state.bits ? '#ffd27a' : '#c9d6e8'} />
        </group>
      ))}
      <group position={[0, 0.1, 0.94]} rotation={[-0.7, 0, 0]}>
        <Plate text="钥匙有多长（拓展）" width={3.0} height={0.4} size={0.35} />
      </group>
    </group>
  );
}

/** What the notice says while keys are being cut. */
function keysLine(s: T05State): { text: string; color: string } {
  const n = Number(s.n || NaN), phi = Number(s.phi || NaN), d = Number(s.d || NaN);
  if (!s.n) return { text: '先定表盘：两个轮子的红点再碰上时，一共走了几格？', color: GOLD };
  if (n !== MOD) return { text: `${n} 格不对：n 是两个轮子齿数的乘积`, color: RED };
  if (!s.phi) return { text: '再算 φ：两个素数各减 1，再相乘。这个数不能告诉别人', color: GOLD };
  if (phi !== PHI) return { text: `${phi} 不对：φ 是 (${P}−1) × (${Q}−1)`, color: RED };
  if (s.e === null) return { text: `挑一把公钥坯子：它和 ${PHI} 不能有公因数，不然指针永远碰不到 1`, color: GOLD };
  if (trueD(s.e) === null) return { text: `${s.e} 这把转不动：指针每次走 ${s.e} 格，永远停不到 1`, color: RED };
  if (!s.d) return { text: `找 d：小指针每次走 ${s.e} 格，走几次刚好停在 1？`, color: GOLD };
  if (d !== trueD(s.e)) return { text: `走 ${d} 次停在 ${(s.e * d) % PHI}，不是 1。换一个 d`, color: RED };
  return { text: `配好了：(${MOD}, ${s.e}) 告诉所有人，${d} 只有你知道`, color: GREEN };
}

/** Act five: the dial on the vault door. */
export function LockBench({ state, dispatch, live, active, closing }: { state: T05State; dispatch: (a: T05Action) => void; live: boolean; active: boolean; closing: boolean }) {
  const { tab, ring } = state;
  const cells = useRef(1);
  const [laps, setLaps] = useState(0);
  const pk = publicKey(state) ?? { n: MOD, e: Number(COURSE_KEYS.e) };
  const lock = useByteLock(closing, pk.e, trueD(pk.e) ?? Number(COURSE_KEYS.d));
  const picking = tab === 'pick' && !closing;
  const needs = thiefNeeds(state);
  const opened = picking && state.tried >= needs;

  /* the thief has a locked letter in front of them and turns it once more with every try */
  const { stolen, letter: seems } = lastTry(state);
  const reached = (k: number) => Number(modPow(BigInt(stolen), BigInt(k), BigInt(MOD)));

  const spin: Spin = closing
    ? lock.spin
    : picking
      ? { id: `pick${state.tried}`, value: state.tried === 0 ? stolen : reached(state.tried), cells: state.tried < 2 ? null : reached(state.tried - 1) * stolen - reached(state.tried - 1) }
      : tab === 'keys'
        ? { id: `keys${laps}`, value: 0, cells: laps ? MOD : null }
        : { id: `ring${tab}${state.tick}`, value: ring.value, cells: ring.k > 0 && ring.raw !== null && ring.prev !== null ? ring.raw - ring.prev : null };

  const teeth = useMemo(() => keyTeeth(state), [state]);
  const next = nextTooth(state);
  const done = ring.k === 0 ? 0 : next === 'off' ? null : teeth.findIndex((t) => Number(t.k) === ring.k) + 1;
  const base = tab === 'enc' || tab === 'dec' ? ringBase(state) : null;
  const exponent = keyExponent(state);
  const inputs = tab === 'enc' ? codes(MESSAGE) : tab === 'dec' ? replyCipher(state) : null;
  const results = tab === 'enc' ? state.enc : state.dec;

  const crowd = useMemo(() => boxesFrom(STATIONS[1] - 4.6, 4.7).filter((b) => b.x > STATIONS[1] - 14), []);
  const bits = KEY_BITS[state.bits];
  const log = keysLog(bits);
  const lit = !picking ? 0 : state.bits === 0 ? MOD - state.tried : crowd.length;
  const since = useRef({ key: '', at: 0 });
  if (since.current.key !== `${state.bits}`) since.current = { key: `${state.bits}`, at: performance.now() };
  const worked = () => (stageBridge.motionReduced() ? 0 : state.bits === 0 ? state.tried / MOD : 10 ** Math.max(-300, Math.log10((performance.now() - since.current.at) / 1000 + 1e-3) + PER_SECOND - log));

  const was = useRef(opened);
  useEffect(() => {
    if (opened && !was.current && active) {
      sfx('success');
      sfx('whoosh', { gain: 0.8, pitch: 0.6 });
    }
    was.current = opened;
  }, [opened, active]);

  const swung = ring.raw !== null && ring.k > 0 ? Math.floor(ring.raw / MOD) - Math.floor(ring.prev! / MOD) : 0;
  const line = closing
    ? lock.busy
      ? { text: '指针带着半个字节在转', color: GOLD }
      : lock.shut
        ? { text: `${lock.own ? '第一个字节' : '示例字节'}锁好了。拉杆，用私钥把它放出来`, color: BLUE }
        : { text: `${lock.own ? '这段路从这个字节开始' : '示例字节'}：${lock.byte.toString(2).padStart(8, '0')}。现在它能保密了`, color: GREEN }
    : picking
      ? opened
        ? state.bits === 0
          ? { text: `没有钥匙，试 ${needs} 次就开了。${MOD} 格太小，把钥匙加长`, color: RED }
          : { text: state.bits === KEY_BITS.length - 1 ? `全试一遍要 ${durationOfLog(log - PER_SECOND)}，宇宙到现在才 138 亿年` : `${bits} 位的钥匙，每秒试 10 亿把，全试一遍${takes(durationOfLog(log - PER_SECOND))}`, color: log - PER_SECOND > 7.5 ? GREEN : RED }
        : { text: state.tried ? `第 ${state.tried} 把：${stolen} 的 ${state.tried} 次方停在 ${reached(state.tried)}，${seems ? `是 ${seems}，可锁回去不是 ${stolen}` : '不是字母的编号'}` : `偷来一个锁住的数 ${stolen}，不知道 d，只能一把一把试`, color: GOLD }
      : tab === 'keys'
        ? keysLine(state)
        : !inputs
          ? { text: '朋友要用你的公钥回信。先去把 n 和 e 配好', color: RED }
          : exponent === null
            ? { text: tab === 'enc' ? '还没有公钥。先去挑一把 e' : '还没有私钥。先去把 d 配好', color: RED }
            : ring.k === 0
              ? { text: `${tab === 'enc' ? '锁上' : '打开'} ${base}：从 1 出发，走到 ${exponent} 次方`, color: GOLD }
              : { text: `${ring.raw === ring.prev! * base! && next !== 'square' && ring.k !== 2 ? `${ring.prev} × ${base}` : ring.raw === ring.prev! * ring.prev! ? `${ring.prev} × ${ring.prev}` : `${ring.prev} × ${base}`} = ${ring.raw}：转 ${swung} 圈，停在 ${ring.value}`, color: ring.k === exponent ? GREEN : GOLD };

  const say = (a: T05Action) => () => dispatch(a);
  return (
    <group>
      <group position={[-STATIONS[1], 0, 0]}>
        <Lights order={crowd} count={lit} color="#7db8ff" />
      </group>
      <Pile position={[DOOR.x + 0.4, -0.1, -12.6]} logEdge={pileEdgeLog(log)} references={COSMIC} done={worked} hidden={!picking} />
      <RoundDoor
        x={DOOR.x}
        open={opened}
        face={
          <DialFace
            size={DOOR.r / 3.05}
            spin={spin}
            from={closing ? null : picking ? stolen : base}
            base={closing ? null : base}
            live={live && !closing}
            canMul={base !== null}
            canSquare={!closing && base !== null && ring.k > 0}
            onMul={say({ type: 'mul' })}
            onSquare={say({ type: 'square' })}
            cells={cells}
          />
        }
      />

      <Riser up={closing} depth={7}>
        <ByteLock lock={lock} e={pk.e} live={closing} />
      </Riser>
      <Riser up={tab === 'keys' && !closing} depth={7}>
        <KeyShop state={state} dispatch={dispatch} live={live && tab === 'keys'} cells={cells} lapped={laps > 0} onLap={() => setLaps((n) => n + 1)} />
      </Riser>
      <Riser up={(tab === 'enc' || tab === 'dec') && !closing} depth={7}>
        <Block mat="iron" size={[7.7, 0.9, 2.0]} position={[-3.4, 0.35, 1.3]} bevel={0.1} />
        <Block mat="brass" size={[7.76, 0.06, 2.06]} position={[-3.4, 0.8, 1.3]} bevel={0.02} cast={false} />
        <Block mat="iron" size={[7.7, 0.3, 1.2]} position={[-3.4, 3.12, -0.8]} bevel={0.08} />
        {[-7.0, 0.2].map((x) => (
          <Block key={x} mat="iron" size={[0.26, 3.1, 0.3]} position={[x, 1.55, -1.0]} bevel={0.06} />
        ))}
        {inputs?.map((v, i) => (
          <Strongbox key={`${tab}${i}`} x={-5.28 + i * 3.76} tag={tab === 'enc' ? `字母 ${MESSAGE[i]}` : `密文 ${i + 1}`} input={v} output={results[i]} extra={tab === 'dec' && results[i] !== null ? `字母 ${letter(results[i])}` : tab === 'enc' ? '锁成' : '打开是'} on={ring.index === i} live={live} onPick={say({ type: 'ringSelect', mode: tab === 'enc' ? 'enc' : 'dec', index: i })} />
        ))}
        {base !== null && exponent !== null ? (
          <KeyRail key={`${tab}${exponent}`} position={[-3.72, 1.95, 1.75]} teeth={teeth} done={done} name={`${tab === 'enc' ? 'e' : 'd'} ${exponent}`} base={base} live={live} tint={tab === 'enc' ? '#d8a45c' : '#9fb8d8'} onTooth={say({ type: 'turnKey' })} />
        ) : null}
        <Button text={ring.k === 0 ? '记下' : `记下 ${ring.value}`} x={-4.7} w={2.5} on={ring.k > 0} strong={ring.k === exponent} live={live} onPress={say({ type: 'commit' })} />
        <Button text="回到 1" x={-2.3} w={1.7} on={ring.k > 0} live={live} onPress={say({ type: 'ringReset' })} />
      </Riser>
      <Riser up={picking} depth={7}>
        <AskBoard
          position={[-5.1, 1.42, 0.2]}
          rotation={[-0.14, 0.2, 0]}
          ask="没有私钥，要试几把才开？"
          options={TRY_GUESSES}
          value={state.guess}
          right={opened ? guessFor(needs) : null}
          note={opened ? (state.bits >= 4 ? '拆开 n 比试钥匙快得多，真网站用 2048 位' : `试了 ${needs} 把。真锁靠的是格数多得试不完`) : state.guess === null ? '先猜一个，再动手试' : '锁孔在下面，一把一把试'}
          noteColor={opened ? GREEN : undefined}
          live={live && picking && state.tried === 0}
          onPick={(index) => dispatch({ type: 'guess', index })}
        />
        {opened ? (
          <KeyLength state={state} dispatch={dispatch} live={live} />
        ) : (
          <group position={[-3.4, 0, 0]}>
            <Block mat="iron" size={[5.6, 0.5, 1.3]} position={[0, 0.1, 2.6]} bevel={0.1} />
            <Button text={`试第 ${state.tried + 1} 把`} x={state.tried ? -1.35 : 0} w={2.5} on={state.guess !== null && !state.rush} strong live={live && picking} onPress={say({ type: 'tryKey' })} />
            {state.tried ? <Button text={state.rush ? '停一停' : '接着往下试'} x={1.35} w={2.5} on live={live && picking} onPress={say({ type: 'rush', on: !state.rush })} /> : null}
          </group>
        )}
      </Riser>

      <Notice text={line.text} color={line.color} />
      {closing
        ? null
        : TABS.map((t, i) => (
            <NamePlate
              key={t.tab}
              position={[8.0, 6.3 - i * 0.82, -3.8]}
              text={t.text}
              on={tab === t.tab}
              done={t.tab === 'keys' ? state.n === String(MOD) && state.phi === String(PHI) && state.d !== '' && Number(state.d) === trueD(state.e) : t.tab === 'enc' ? state.enc.every((x) => x !== null) : t.tab === 'dec' ? state.dec.every((x) => x !== null) : state.tried >= needs}
              disabled={!live}
              onPress={() => dispatch({ type: 'tab', tab: t.tab })}
            />
          ))}
    </group>
  );
}
