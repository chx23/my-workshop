import { createProbe } from '../engine/probe.ts';
import { referenceCircuit, teachingLibrary } from './referenceCircuits.ts';

const adder = createProbe(referenceCircuit('L04'), teachingLibrary());

/** Repeat L04 four times, low nibble first. Each Cin is the previous gate result. */
export function probe(a: number, b: number, cin = 0) {
  const stages = [];
  let sum = 0, carry = cin;
  for (let shift = 0; shift < 16; shift += 4) {
    const A = (a >>> shift) & 15, B = (b >>> shift) & 15;
    const { Sum, Cout } = adder.evaluate({ A, B, Cin: carry }).outputs;
    if (typeof Sum !== 'number' || typeof Cout !== 'number') throw Error('L04 进位链信号未确定');
    stages.push({ a: A, b: B, cin: carry, sum: Sum, cout: Cout });
    sum |= Sum << shift;
    carry = Cout;
  }
  return { sum, cout: carry, stages };
}
