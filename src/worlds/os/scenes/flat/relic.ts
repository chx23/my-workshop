import type { Relic } from '../../../../platform/journey.ts';
import { createO05State, type O05State } from '../../levels/O05.runtime.ts';
import { holderNames } from './flatMath.ts';

/** Who held the only key, in the order in which the locked run really handed it out. */
export function mutexRelic(acts: readonly unknown[]): Relic {
  const holders = holderNames((acts[0] as O05State | undefined) ?? createO05State());
  return { kind: 'mutex', data: { holders }, caption: `钥匙先后在${holders.join('、')}手里，一次只有一个人` };
}
