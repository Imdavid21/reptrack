import { describe, expect, it } from 'vitest';
import { deficitBehind, lightestHealthy, weightPlan } from './weightPlan';

describe('weight plan', () => {
  it('turns a deficit into food, pace and time', () => {
    const plan = weightPlan({ current: 80, goal: 76, deficit: 550, burned: 2200 });
    expect(plan).toMatchObject({ calories: 1650, deficit: 550, kgPerWeek: 0.5 });
    expect(plan.weeks).toBeCloseTo(8);
  });

  it('never plans less food than the app does, and says how much deficit that leaves', () => {
    const plan = weightPlan({ current: 60, goal: 55, deficit: 1000, burned: 1770 });
    expect(plan).toMatchObject({ calories: 1000, deficit: 770, kgPerWeek: 0.7 });
    expect(plan.weeks).toBeCloseTo(7.1);
    expect(weightPlan({ current: 45, goal: 42, deficit: 500, burned: 1000 })).toEqual({ calories: 1000, deficit: 0, kgPerWeek: 0, weeks: null });
  });

  it('has no end when there is nothing to lose or no deficit', () => {
    expect(weightPlan({ current: 70, goal: 72, deficit: 500, burned: 2000 }).weeks).toBeNull();
    expect(weightPlan({ current: 70, goal: 70, deficit: 500, burned: 2000 }).weeks).toBeNull();
    expect(weightPlan({ current: 70, goal: 65, deficit: 0, burned: 2000 })).toEqual({ calories: 2000, deficit: 0, kgPerWeek: 0, weeks: null });
  });
});

it('reads the deficit back from a change in weight', () => {
  expect(deficitBehind(-0.5)).toBeCloseTo(550);
  expect(deficitBehind(0.1)).toBeCloseTo(-110);
});

it('knows the lightest healthy weight for a height', () => {
  expect(lightestHealthy(180)).toBeCloseTo(59.9, 1);
});
