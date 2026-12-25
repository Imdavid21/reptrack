import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { weightChange, weightOutlook } from './weight';

/** One weigh-in a day from Jan 1, 2030, starting on the given day of the log. */
const weighed = (days: number, kilos: (day: number) => number, first = 0) => {
  const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
  return buildBodyTimeline({
    today: date(days - 1), checkins: [], sets: [], workouts: [], activities: [], water: [],
    meals: [{ date: date(0), calories: 2000 }],
    metrics: Array.from({ length: days - first }, (_, i) => ({ date: date(first + i), bodyweight: kilos(first + i), sleepHours: null, extras: 0 })),
  }) as BodyTimeline;
};

describe('weight change', () => {
  it('measures the average, not two single weigh-ins', () => {
    const change = weightChange(weighed(60, day => 80 - day * 0.1 + (day % 2 ? 0.8 : -0.8)), 28);
    expect(change?.kg).toBeCloseTo(-2.8, 0);
    expect(change?.perWeek).toBeCloseTo(-0.7, 1);
  });

  it('is unknown when weighing had not started by then', () => {
    const timeline = weighed(60, () => 80, 20);
    expect(weightChange(timeline, 28)?.kg).toBeCloseTo(0);
    expect(weightChange(timeline, 45)).toBeNull();
    expect(weightChange(timeline, 90)).toBeNull();
    expect(weightChange(timeline, 3)).toBeNull();
  });

  it('is unknown once weighing has stopped for more than a week', () => {
    const timeline = weighed(60, () => 80), last = (day: number) => ({ ...timeline, weighIns: timeline.weighIns.filter(item => item.day <= day) });
    expect(weightChange(last(52), 28)?.kg).toBeCloseTo(0);
    expect(weightChange(last(51), 28)).toBeNull();
  });
});

describe('weight outlook', () => {
  it('gives the weeks left at a pace that leads to the goal, up or down', () => {
    expect(weightOutlook(80, 76, -0.5)).toEqual({ state: 'toward', weeks: 8 });
    expect(weightOutlook(60, 66, 0.25)).toEqual({ state: 'toward', weeks: 24 });
  });

  it('promises no date when weight is steady, moving away or already there', () => {
    expect(weightOutlook(70, 65, -0.04)).toEqual({ state: 'steady' });
    expect(weightOutlook(70, 65, 0.3)).toEqual({ state: 'away' });
    expect(weightOutlook(65.1, 65, 0.3)).toEqual({ state: 'reached' });
  });
});
