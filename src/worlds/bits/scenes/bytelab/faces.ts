import type { IntEncoding } from '../../engine/integers.ts';
import type { Faceplate } from './Carriage.tsx';

/** What each lever is worth to the machine that is reading. The levers never change; these do. */
export const UNSIGNED_FACE: Faceplate = { plates: ['128', '64', '32', '16', '8', '4', '2', '1'] };

const LEAD: Readonly<Record<IntEncoding, string>> = { unsigned: '8', signMagnitude: '±', onesComplement: '−7', twosComplement: '−8', excess: '8' };
const NAME: Readonly<Record<IntEncoding, string>> = {
  unsigned: '四位无符号数',
  signMagnitude: '最左一位只管正负号',
  onesComplement: '最左一位值 −7',
  twosComplement: '最左一位值 −8',
  excess: '加起来再减 8',
};

export function nibbleFace(encoding: IntEncoding): Faceplate {
  return { plates: ['', '', '', '', LEAD[encoding], '4', '2', '1'], groups: [{ from: 4, to: 7, name: NAME[encoding], color: '#f5c451' }] };
}

export const FLOAT_FACE: Faceplate = {
  plates: ['±', '4', '2', '1', '1/2', '1/4', '1/8', '1/16'],
  groups: [
    { from: 0, to: 0, name: '符号', color: '#ff8a80' },
    { from: 1, to: 3, name: '阶码，减 4', color: '#7ad7e8' },
    { from: 4, to: 7, name: '尾数', color: '#f5c451' },
  ],
};

const GOLD = '#ffb03b';
export const PLAIN_TINTS: readonly string[] = Array<string>(8).fill(GOLD);
export const FLOAT_TINTS: readonly string[] = ['#ff6f61', '#4fc3d9', '#4fc3d9', '#4fc3d9', GOLD, GOLD, GOLD, GOLD];
