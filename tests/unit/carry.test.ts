import { beforeEach, describe, expect, it } from 'vitest';
import { carry, travelling, useCarry, type Load } from '../../src/platform/three/carry.ts';

const adder: Load = { kind: 'adder', data: { a: 5, b: 3, subtract: true, out: 2 }, name: '一台加减法器', own: true };
const here = { position: [0, 0, 0] as const };
const there = { position: [9, 0, 0] as const, scale: 2 };
const hand = () => useCarry.getState().hand;

beforeEach(() => carry.landed());

describe('a keepsake carried from one room to the next', () => {
  it('goes from bench to hand to bench, and is only away from them in between', () => {
    carry.offer(adder, here);
    expect(travelling(useCarry.getState())).toBe(false);
    carry.prepared(adder);
    expect(carry.take()).toBe(true);
    expect(travelling(useCarry.getState())).toBe(true);
    carry.put({ ...adder, data: { ...(adder.data as object) } }, there);
    expect([hand(), useCarry.getState().spot]).toEqual(['down', there]);
    expect(travelling(useCarry.getState())).toBe(true);
    carry.landed();
    expect(travelling(useCarry.getState())).toBe(false);
  });

  it('never keeps the traveller waiting: unprepared, it stays behind', () => {
    carry.offer(adder, here);
    expect(carry.take()).toBe(false);
    expect(travelling(useCarry.getState())).toBe(false);
  });

  it('is let go of where something else, or nothing, is expected', () => {
    for (const wanted of [null, { ...adder, own: false }, { ...adder, data: { a: 1, b: 1, subtract: false, out: 2 } }]) {
      carry.offer(adder, here);
      carry.prepared(adder);
      carry.take();
      carry.put(wanted, there);
      expect(hand()).toBe('empty');
    }
  });

  it('a page that closes takes back its offer, but not what is already in hand', () => {
    const withdraw = carry.offer(adder, here);
    withdraw();
    expect(hand()).toBe('empty');
    const late = carry.offer(adder, here);
    carry.prepared(adder);
    carry.take();
    late();
    expect(hand()).toBe('held');
  });
});
