import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { atScales, OUTSIDE, panLoad, type LockAction, type LockState } from '../model.ts';
import { Balance, MOST } from './Balance.tsx';
import { Counter, Courier, Keys, Letter, Rack, RackWeight, SCALES } from './fittings.tsx';
import { Mouth, VaultDoor } from './Door.tsx';
import { SECONDS, SLOT } from './layout.ts';
import { BankKey, Readout } from './parts.tsx';
import { CopperLamp } from './Rooms.tsx';

export interface StationProps {
  readonly state: LockState;
  readonly dispatch: (a: LockAction) => void;
  readonly live: boolean;
}
const SOFT = '#e3cfae';
const FULL = OUTSIDE.reduce((s, w) => s + w, 0);

export function hallLines(s: LockState): DisplayLine[] {
  const group = atScales(s);
  if (!group) return [{ text: `投完了：${s.sent.join('、')}`, size: 0.46 }, { text: '门开了，走进去把它打开', size: 0.33, color: SOFT }];
  if (s.refused !== null) {
    const w = OUTSIDE[s.refused];
    return [{ text: `第 ${s.refused + 1} 位是 ${group[s.refused]}`, size: 0.46, color: '#ff8b6e' }, { text: group[s.refused] ? `${w} 还挂在墙上` : `${w} 不该在天平上`, size: 0.33, color: SOFT }];
  }
  const on = OUTSIDE.filter((_, i) => s.pan[i]), done = group.every((b, i) => Boolean(b) === s.pan[i]), extra = group.findIndex((b, i) => !b && s.pan[i]);
  return [
    { text: on.length ? `${on.join(' + ')}${on.length > 1 ? ` = ${panLoad(s)}` : ''}` : '牌子是 1，就放上天平', size: 0.46 },
    { text: done ? `总重 ${panLoad(s)} 就是密文，投进门` : extra >= 0 ? `${OUTSIDE[extra]} 的牌子是 0，拿下来` : on.length ? '把是 1 的都放上去' : '点一下砝码，或者拖过来', size: 0.33, color: SOFT },
  ];
}

export function HallStation({ state: s, dispatch, live }: StationProps) {
  const pans = useRef({ left: new THREE.Vector3(), right: new THREE.Vector3() });
  const group = atScales(s), load = panLoad(s);
  const lines = useMemo(() => hallLines(s), [s]);
  const enter = () => dispatch({ type: 'go', side: 'in' });
  return (
    <group>
      <CopperLamp position={[SCALES[0], 9.6, 1.4]} drop={9} spread={3.4} />
      <Rack sign="公开砝码，人人可取" bits={group ?? [null, null, null, null]} live={live} onFlip={(index) => dispatch({ type: 'flip', index })} />
      <Balance position={SCALES} pans={pans} lean={() => (load / FULL - 0.5) * 2 * MOST * 0.8} dial={{ most: FULL, load }} />
      {OUTSIDE.map((w, i) => (
        <RackWeight key={i} index={i} value={w} metal="steel" pans={pans} live={live && group !== null} where={() => (s.pan[i] ? 'left' : null)} onTap={() => dispatch({ type: 'load', index: i })} onDrop={(on) => on !== s.pan[i] && dispatch({ type: 'load', index: i })} />
      ))}
      <VaultDoor open={!group} onPress={live && !group ? enter : undefined} />
      <Mouth posting={s.sent.length} />
      <Courier values={s.sent} from={FROM} to={INTO} seconds={SECONDS.tube} />
      <Readout position={[1.75, 1.5, 2.6]} lines={lines} width={6.4} height={1} />
      <Counter warm={false}>
        <Letter state={s} inside={false} />
        <Keys>
          <BankKey position={[0, 0, -0.5]} width={3.5} depth={0.92} main text={group ? '投进门' : '走进门里'} disabled={!live} onPress={() => (group ? dispatch({ type: 'post' }) : enter())} />
          <BankKey position={[0, 0, 0.6]} width={3.5} depth={0.76} text="剩下的照样投完" disabled={!live || !group || s.sent.length < 2} onPress={() => dispatch({ type: 'rest' })} />
        </Keys>
      </Counter>
    </group>
  );
}
const FROM = [5.0, 1.9, 4.2] as const, INTO = new THREE.Vector3(SLOT[0], SLOT[1] + 0.42, SLOT[2] + 0.3);
