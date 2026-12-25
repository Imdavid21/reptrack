import { describe, expect, it } from 'vitest';
import { describeGym, formatPlates, gymInUse, nearestLoads, readPlates, STANDARD_PLATES, usesStraightBar } from './plates';

describe('loading a bar', () => {
  it('finds the plates of an exact load, using as few as possible', () => {
    const exact = { total: 100, plates: [25, 15] };
    expect(nearestLoads(100, 20, STANDARD_PLATES)).toEqual({ below: exact, above: exact });
    expect(nearestLoads(22.5, 20, STANDARD_PLATES).below).toEqual({ total: 22.5, plates: [1.25] });
    expect(nearestLoads(140, 20, STANDARD_PLATES).below.plates).toEqual([25, 25, 10]);
  });

  it('finds an exact load that starting with the heaviest plate would miss', () => {
    expect(nearestLoads(80, 20, [15, 20]).below).toEqual({ total: 80, plates: [15, 15] });
  });

  it('offers the loads on both sides of one that cannot be made', () => {
    expect(nearestLoads(101, 20, STANDARD_PLATES)).toEqual({ below: { total: 100, plates: [25, 15] }, above: { total: 102.5, plates: [25, 15, 1.25] } });
    expect(nearestLoads(30, 20, [20])).toEqual({ below: { total: 20, plates: [] }, above: { total: 60, plates: [20] } });
  });

  it('stays at the empty bar below its weight, or without plates', () => {
    const bar = { total: 20, plates: [] };
    expect(nearestLoads(12, 20, STANDARD_PLATES)).toEqual({ below: bar, above: bar });
    expect(nearestLoads(20, 20, STANDARD_PLATES)).toEqual({ below: bar, above: bar });
    expect(nearestLoads(100, 20, [])).toEqual({ below: bar, above: bar });
  });

  it('is written with equal plates taken together', () => {
    expect(formatPlates([25, 15, 1.25])).toBe('25 + 15 + 1.25 kg');
    expect(formatPlates([25, 25, 25, 10])).toBe('3 × 25 + 10 kg');
    expect(formatPlates([])).toBe('No plates');
  });
});

describe('typed plates', () => {
  it('are read whatever separates them, sorted and without repeats', () => {
    expect(readPlates('10, 20 2.5/20;1.25kg 5 kg')).toEqual({ plates: [20, 10, 5, 2.5, 1.25], wrong: [] });
    expect(readPlates('  ')).toEqual({ plates: [], wrong: [] });
  });

  it('name what is not a weight instead of dropping it', () => {
    expect(readPlates('20, ten, -5, 0, 500')).toEqual({ plates: [20], wrong: ['ten', '-5', '0', '500'] });
  });
});

describe('the gym in use', () => {
  it('is the one marked for it, or else the first', () => {
    const [home, away] = [{ name: 'Home', isDefault: false }, { name: 'Away', isDefault: true }];
    expect(gymInUse([home, away])).toBe(away);
    expect(gymInUse([home])).toBe(home);
    expect(gymInUse([])).toBeUndefined();
  });

  it('is described by its bar and plates', () => {
    expect(describeGym({ barWeightKg: 7.5, platesKg: [10, 1.25] })).toBe('7.5\u00a0kg bar and plates of 10 and 1.25\u00a0kg');
  });
});

describe('lifts for this bar', () => {
  it('leave out machines, curl bars and dumbbells', () => {
    for (const name of ['Incline Barbell Bench Press', 'Conventional Deadlift', 'Overhead Press', 'Barbell Row', 'Hip Thrust']) expect(usesStraightBar(name)).toBe(true);
    for (const name of ['Dumbbell Bench Press', 'Smith Machine Overhead Press', 'EZ Bar Curl', 'Leg Press', 'Hack Squat', 'Seated Cable Row']) expect(usesStraightBar(name)).toBe(false);
  });
});
