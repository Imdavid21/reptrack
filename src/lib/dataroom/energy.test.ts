import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { averageOf, caloriesByWeekday, energyBalance, fullDays, recordedPart, trackOf, weekPattern } from './energy';

/** Days since Tuesday, Jan 1, 2030. */
const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);

interface Log {
  /** Up to and including today. */
  days: number;
  /** The foods of a day. Null for a day without any. */
  foods?: (day: number) => { calories: number; protein?: number }[] | null;
  weights?: { day: number; kg: number }[];
  litres?: (day: number) => number;
}

const logged = ({ days, foods = () => [{ calories: 2000 }], weights = [], litres = () => 0 }: Log) => {
  const all = Array.from({ length: days }, (_, day) => day);
  return buildBodyTimeline({
    today: date(days - 1), checkins: [], sets: [], workouts: [], activities: [],
    metrics: weights.map(({ day, kg }) => ({ date: date(day), bodyweight: kg, sleepHours: null, extras: 0 })),
    meals: all.flatMap(day => (foods(day) ?? []).map(food => ({ date: date(day), ...food }))),
    water: all.filter(litres).map(day => ({ date: date(day), litres: litres(day) })),
  }) as BodyTimeline;
};
const burning = (kcal: number, days = 400) => Array.from({ length: days }, (_, day) => ({ date: date(day), expenditure: kcal }));
const all = ({ days }: BodyTimeline) => ({ from: 0, to: days.length - 1 });

describe('full days', () => {
  it('leaves out today, unfinished logs and days without food', () => {
    const timeline = logged({ days: 6, foods: day => [[{ calories: 600 }, { calories: 400 }], [{ calories: 999 }], null, [{ calories: 0 }], [{ calories: 2000 }], [{ calories: 3000 }]][day] });
    expect([...fullDays(timeline)]).toEqual([1, 0, 0, 0, 1, 0]);
    expect(averageOf(trackOf(timeline, 'calories'), all(timeline))).toEqual({ value: 1500, days: 2 });
  });
});

describe('averages', () => {
  it('are unknown when no day is complete', () => {
    const timeline = logged({ days: 3, foods: day => (day === 2 ? [{ calories: 2500 }] : day ? null : [{ calories: 300 }]) });
    expect(averageOf(trackOf(timeline, 'calories'), all(timeline))).toEqual({ value: null, days: 0 });
    expect(averageOf(trackOf(timeline, 'water'), all(timeline))).toEqual({ value: null, days: 0 });
  });

  it('take a nutrient only from days on which nearly every food has a value', () => {
    const tenFoods = (missing: number) => Array.from({ length: 10 }, (_, i) => ({ calories: 200, protein: i < missing ? undefined : 10 }));
    const timeline = logged({ days: 5, foods: day => tenFoods([0, 1, 2, 10, 0][day]) });
    expect([...trackOf(timeline, 'protein').known]).toEqual([1, 1, 0, 0, 1]);
    expect(averageOf(trackOf(timeline, 'protein'), all(timeline))).toEqual({ value: 95, days: 2 });
  });

  it('are unknown for a nutrient that most full days miss', () => {
    const timeline = logged({ days: 10, foods: day => [{ calories: 2000, protein: day < 4 ? 100 : undefined }] });
    expect(averageOf(trackOf(timeline, 'protein'), all(timeline))).toEqual({ value: null, days: 4 });
    expect(averageOf(trackOf(timeline, 'protein'), { from: 0, to: 7 })).toEqual({ value: 100, days: 4 });
  });

  it('count a value of zero as recorded', () => {
    const timeline = logged({ days: 3, foods: day => [{ calories: 2000, protein: day * 50 }] });
    expect(averageOf(trackOf(timeline, 'protein'), all(timeline))).toEqual({ value: 25, days: 2 });
  });

  it('take water from every day with a drink but today', () => {
    const timeline = logged({ days: 5, foods: day => (day ? null : [{ calories: 300 }]), litres: day => [2, 0, 3, 0, 1][day] });
    expect(averageOf(trackOf(timeline, 'water'), all(timeline))).toEqual({ value: 2.5, days: 2 });
    expect(trackOf(timeline, 'water').known[4]).toBe(1);
  });
});

describe('recorded part of a nutrient', () => {
  it('gives the share of foods with a value and what they add up to', () => {
    const timeline = logged({ days: 5, foods: day => [{ calories: 1500, protein: 40 }, { calories: 500, protein: day % 2 ? 20 : undefined }] });
    expect(recordedPart(timeline, 'protein', all(timeline))).toEqual({ share: 0.75, atLeast: 50 });
    expect(recordedPart(timeline, 'fibre', all(timeline))).toEqual({ share: 0, atLeast: 0 });
  });

  it('is zero without a full day', () => {
    expect(recordedPart(logged({ days: 1 }), 'protein', { from: 0, to: 0 })).toEqual({ share: 0, atLeast: 0 });
  });
});

describe('energy balance', () => {
  const losing = (days: number, perDay: number) => Array.from({ length: days }, (_, day) => ({ day, kg: 80 + day * perDay }));

  it('sets eaten against burned, and paper against the scale', () => {
    const timeline = logged({ days: 78, weights: losing(78, -0.05) });
    const balance = energyBalance(burning(2500), timeline, all(timeline));
    expect(balance).toMatchObject({ span: { from: 0, to: 76 }, fullDays: 77, eaten: 2000, burned: 2500, difference: -500, obstacle: null });
    expect(balance?.weight?.days).toBe(77);
    expect(balance?.weight?.paperKg).toBeCloseTo(-5);
    expect(balance?.weight?.scaleKg).toBeCloseTo(-3.65, 1);
  });

  it('compares both on the full days only', () => {
    const foods = (day: number) => (day % 4 === 0 ? null : day % 4 === 1 ? [{ calories: 300 }] : [{ calories: 2200 }]);
    const energy = burning(2400).map((item, day) => (day % 4 < 2 ? { ...item, expenditure: 9000 } : item));
    // The weigh-in makes the first day part of the log, although nothing was eaten.
    const timeline = logged({ days: 41, foods, weights: [{ day: 0, kg: 80 }] });
    expect(energyBalance(energy, timeline, all(timeline))).toMatchObject({ span: { from: 2, to: 39 }, fullDays: 20, eaten: 2200, burned: 2400, difference: -200 });
  });

  it('ends at the range, not at the log', () => {
    const timeline = logged({ days: 60, foods: day => [{ calories: day < 30 ? 3000 : 2000 }] });
    expect(energyBalance(burning(2500), timeline, { from: 30, to: 59 })).toMatchObject({ span: { from: 30, to: 58 }, eaten: 2000 });
  });

  it('needs three full days with a known burn', () => {
    const timeline = logged({ days: 4 });
    expect(energyBalance(burning(2500), timeline, all(timeline))?.fullDays).toBe(3);
    expect(energyBalance(burning(2500, 2), timeline, all(timeline))).toBeNull();
    expect(energyBalance(burning(2500), logged({ days: 3 }), { from: 0, to: 2 })).toBeNull();
    expect(energyBalance([], logged({ days: 1 }), { from: 0, to: 0 })).toBeNull();
  });

  it('says why the scale cannot tell', () => {
    const obstacle = (log: Log) => {
      const timeline = logged(log), balance = energyBalance(burning(2500), timeline, all(timeline));
      return balance && (balance.weight ? 'none' : balance.obstacle);
    };
    const ends = [{ day: 0, kg: 80 }, { day: 39, kg: 79 }];
    expect(obstacle({ days: 21, weights: losing(21, 0) })).toBe('time');
    expect(obstacle({ days: 22, weights: losing(22, 0) })).toBe('none');
    expect(obstacle({ days: 40, weights: ends })).toBe('none');
    expect(obstacle({ days: 40, weights: [ends[0]] })).toBe('weighIns');
    expect(obstacle({ days: 40, weights: [{ day: 8, kg: 80 }, ends[1]] })).toBe('weighIns');
    expect(obstacle({ days: 40, weights: ends, foods: day => (day % 3 ? [{ calories: 2000 }] : null) })).toBe('none');
    expect(obstacle({ days: 40, weights: ends, foods: day => (day % 2 ? [{ calories: 2000 }] : null) })).toBe('logs');
  });
});

describe('weekdays', () => {
  it('start on Monday and leave out unfinished logs', () => {
    const timeline = logged({ days: 15, foods: day => [{ calories: day === 6 ? 500 : 2000 + day }] });
    expect(caloriesByWeekday(timeline, all(timeline))).toEqual([[2013], [2000, 2007], [2001, 2008], [2002, 2009], [2003, 2010], [2004, 2011], [2005, 2012]]);
  });

  /** Twelve weeks that swing evenly around the given averages. */
  const weeks = (averages: number[]) => averages.map(average => Array.from({ length: 12 }, (_, week) => average + (week % 2 ? 300 : -300)));

  it('name the weekend when it is higher', () => {
    const pattern = weekPattern(weeks([2000, 2000, 2000, 2000, 2000, 2200, 2200]));
    expect(pattern?.weekdays).toEqual([5, 6]);
    expect(pattern?.difference).toBeCloseTo(200);
  });

  it('name another part of the week only when it is clearer still', () => {
    expect(weekPattern(weeks([2000, 2000, 1800, 1800, 2000, 2000, 2000]))).toBeNull();
    expect(weekPattern(weeks([1700, 1700, 1700, 2100, 2100, 2100, 2100]))).toMatchObject({ weekdays: [0, 1, 2], difference: expect.closeTo(-400) });
    expect(weekPattern(weeks([2500, 2000, 2000, 2000, 2000, 2000, 2500]))?.weekdays).toEqual([6, 0]);
  });

  it('name nothing when the days are alike', () => {
    expect(weekPattern(weeks([2000, 2010, 1990, 2000, 2005, 2010, 1995]))).toBeNull();
  });
});
