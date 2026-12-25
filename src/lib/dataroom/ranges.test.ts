import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { comparedWith, daysWith, domainPerDay, formatSpan, nutrientPerDay, spanBefore, spanDays, splitRange, sumIn } from './ranges';

describe('splitRange', () => {
  it('uses single days up to a month and whole weeks beyond it, always ending today', () => {
    expect(splitRange(400, 7)).toHaveLength(7);
    expect(splitRange(400, 30)).toHaveLength(30);
    expect(splitRange(400, 90)).toHaveLength(13);
    expect(splitRange(400, 365)).toHaveLength(52);
    for (const days of [7, 30, 90, 180, 365]) {
      const spans = splitRange(400, days);
      expect(spans.at(-1)?.to).toBe(399);
      spans.slice(1).forEach((span, i) => expect(span.from).toBe(spans[i].to + 1));
    }
  });

  it('starts with the first logged day when the range reaches further back', () => {
    const spans = splitRange(17, 90);
    expect(spans).toEqual([{ from: 0, to: 2 }, { from: 3, to: 9 }, { from: 10, to: 16 }]);
    expect(splitRange(1, 30)).toEqual([{ from: 0, to: 0 }]);
  });
});

describe('windows', () => {
  it('compares with the same number of days before, or with nothing', () => {
    expect(spanBefore({ from: 10, to: 19 })).toEqual({ from: 0, to: 9 });
    expect(spanBefore({ from: 9, to: 18 })).toBeNull();
    expect(spanDays({ from: 10, to: 19 })).toBe(10);
  });

  it('says how a value moved, unless there is nothing to compare', () => {
    expect(comparedWith(117, 100, '3 months')).toBe('17% more than in the 3 months before');
    expect(comparedWith(80, 100, 'year')).toBe('20% less than in the year before');
    expect(comparedWith(102, 100, '7 days')).toBe('about the same as in the 7 days before');
    expect(comparedWith(100, null, '7 days')).toBeNull();
    expect(comparedWith(100, 0, '7 days')).toBeNull();
    expect(comparedWith(null, 100, '7 days')).toBeNull();
  });

  it('names a span without repeating the month', () => {
    const days = ['2030-01-30', '2030-01-31', '2030-02-01', '2030-02-02'];
    expect(formatSpan(days, { from: 0, to: 1 })).toBe('Jan 30 – 31');
    expect(formatSpan(days, { from: 1, to: 2 })).toBe('Jan 31 – Feb 1');
    expect(formatSpan(days, { from: 3, to: 3 })).toBe('Sat, Feb 2');
  });
});

describe('averages', () => {
  const timeline = buildBodyTimeline({
    today: '2030-01-04', metrics: [{ date: '2030-01-01', bodyweight: 80, sleepHours: null, extras: 0 }], checkins: [], sets: [], workouts: [], activities: [], water: [],
    meals: [
      { date: '2030-01-02', calories: 1000, protein: 50, sodium: 400 },
      { date: '2030-01-02', calories: 800, protein: 30 },
      { date: '2030-01-04', calories: 2000, protein: 100 },
    ],
  }) as BodyTimeline;
  const all = { from: 0, to: 3 };

  it('leave out the days without a log', () => {
    expect(domainPerDay(timeline, 'food', all)).toBe(1900);
    expect(daysWith(timeline.domains.food.counts, all)).toBe(2);
    expect(sumIn(timeline.domains.food.amounts, all)).toBe(3800);
    expect(domainPerDay(timeline, 'sleep', all)).toBeNull();
  });

  it('are withheld for a nutrient most meals did not record', () => {
    expect(nutrientPerDay(timeline, 'protein', all)).toEqual({ value: 90, coverage: 1 });
    expect(nutrientPerDay(timeline, 'sodium', all).value).toBeNull();
    expect(nutrientPerDay(timeline, 'sodium', all).coverage).toBeCloseTo(1 / 3);
  });
});
