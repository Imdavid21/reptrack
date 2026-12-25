import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline, type TimelineInput } from '@/lib/avatar/timeline';
import { weekAt } from './week';

const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
/** Forty-one days, the last of them today. The weigh-in on the first makes the log start there. */
const build = (input: Partial<TimelineInput>) => buildBodyTimeline({
  today: date(40), metrics: [{ date: date(0), bodyweight: 80, sleepHours: null, extras: 0 }], checkins: [], sets: [], workouts: [], activities: [], meals: [], water: [], ...input,
}) as BodyTimeline;
const meal = (day: number, calories: number, protein: number | null = 100) => ({ date: date(day), calories, protein });

describe('a week in numbers', () => {
  it('averages the days with a full log, so an unfinished one does not pull it down', () => {
    const timeline = build({ meals: [meal(0, 900, 40), meal(0, 1100, 60), meal(3, 1600, 120), meal(4, 300, 5)] });
    expect(weekAt(timeline, 4)).toMatchObject({ calories: 1800, protein: 110 });
  });

  it('leaves today out, because it is not over', () => {
    const timeline = build({ meals: [meal(39, 2000), meal(40, 1200)], water: [{ date: date(39), litres: 3 }, { date: date(40), litres: 0.5 }] });
    expect(weekAt(timeline, 40)).toMatchObject({ calories: 2000, litres: 3 });
  });

  it('is empty where nothing was logged, and sums what can be summed', () => {
    const timeline = build({
      meals: [meal(0, 2000)], workouts: [{ date: date(30), id: 'a', name: 'A', minutes: 50, rated: false }],
      activities: [{ date: date(31), type: 'walking', minutes: 40, km: 3 }], sets: [{ date: date(30), exercise: 'Barbell Row', weight: 60, reps: 8, workoutId: 'a' }],
    });
    expect(weekAt(timeline, 33)).toEqual({ workouts: 1, sets: 1, activeMinutes: 90, km: 3, calories: null, protein: null, litres: null, sleepHours: null });
    expect(weekAt(timeline, 38)).toMatchObject({ workouts: 0, km: 0 });
  });
});
