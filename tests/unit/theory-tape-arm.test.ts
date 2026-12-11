import { describe, expect, it } from 'vitest';
import { armTip, etchDip, etchGlow, ETCH_AT, passWave, PASS_CELL_GAP, PASS_RISE, saluteLift, saluteStart, SALUTE_S, solveArm } from '../../src/worlds/theory/scenes/tapeArm.ts';

const L1 = 0.85;
const L2 = 0.75;
const LS = 0.42;

describe('theory tape arm IK', () => {
  it('places the stylus tip on reachable targets (rest pose, etch dip, salute)', () => {
    const targets: [number, number, number][] = [
      [-1.28, 0.95, Math.PI - 0.5],
      [-1.38, 0.92, Math.PI - 0.5],
      [-0.28, 1.3, Math.PI - 0.5 - 1.9],
      [-0.6, 1.2, Math.PI / 2],
    ];
    for (const [y, z, stylus] of targets) {
      const pose = solveArm(y, z, L1, L2, LS, stylus);
      const [ty, tz] = armTip(pose, L1, L2, LS);
      expect(ty).toBeCloseTo(y, 6);
      expect(tz).toBeCloseTo(z, 6);
      // the stylus keeps its absolute angle
      expect(pose.shoulder + pose.elbow + pose.wrist).toBeCloseTo(stylus, 9);
    }
  });

  it('raises the elbow (first bone leans up from the shoulder-to-wrist line)', () => {
    const pose = solveArm(-1.28, 0.95, L1, L2, LS, Math.PI - 0.5);
    expect(Math.cos(pose.shoulder)).toBeGreaterThan(-0.2);
  });

  it('clamps unreachable targets instead of producing NaN', () => {
    for (const [y, z] of [
      [-10, 10],
      [0, 0.0001],
    ]) {
      const pose = solveArm(y, z, L1, L2, LS, Math.PI - 0.5);
      expect(Number.isFinite(pose.shoulder) && Number.isFinite(pose.elbow) && Number.isFinite(pose.wrist)).toBe(true);
    }
  });
});

describe('theory tape timing curves', () => {
  it('etch dips to full depth at the etch moment and glows only afterwards', () => {
    expect(etchDip(-0.1)).toBe(0);
    expect(etchDip(ETCH_AT)).toBeCloseTo(1, 9);
    expect(etchDip(1)).toBe(0);
    expect(etchGlow(ETCH_AT - 0.01)).toBe(0);
    expect(etchGlow(ETCH_AT)).toBeCloseTo(1, 9);
    expect(etchGlow(Infinity)).toBe(0);
    expect(etchGlow(-Infinity)).toBe(0);
  });

  it('pass wave lights cells left to right', () => {
    const t = 3 * PASS_CELL_GAP + PASS_RISE;
    expect(passWave(t, 0)).toBeGreaterThan(0);
    expect(passWave(t, 3)).toBeGreaterThan(passWave(t, 0));
    expect(passWave(t, 4)).toBe(0);
    expect(passWave(-1, 0)).toBe(0);
    expect(passWave(100, 0)).toBe(0);
  });

  it('salute starts as the wave reaches the right end and returns to rest', () => {
    expect(saluteStart(13)).toBeGreaterThan(saluteStart(9));
    expect(saluteLift(0)).toBe(0);
    expect(saluteLift(SALUTE_S * 0.5)).toBe(1);
    expect(saluteLift(SALUTE_S)).toBe(0);
    let prev = 0;
    for (let t = 0; t <= SALUTE_S * 0.3; t += 0.01) {
      const v = saluteLift(t);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = v;
    }
  });
});
