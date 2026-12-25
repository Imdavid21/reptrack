import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { trainedIn } from './blocks';

const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const TODAY = 60;
/** One workout with a chest set and a leg set on each of the days. */
const train = (days: number[]) => buildBodyTimeline({
  today: date(TODAY), metrics: [{ date: date(0), bodyweight: 80, sleepHours: null, extras: 0 }], checkins: [], activities: [], meals: [], water: [],
  workouts: days.map(day => ({ date: date(day), minutes: 60, rated: false })),
  sets: days.flatMap(day => ['Dumbbell Bench Press', 'Leg Press'].map(exercise => ({ date: date(day), exercise, weight: 44, reps: 9 }))),
}) as BodyTimeline;
const block = (from: number, to: number | null, extra = {}) => ({ startsOn: date(from), endsOn: to === null ? null : date(to), status: 'active', focus: null as string | null, ...extra });

describe('what was trained in a block', () => {
  const timeline = train([8, 15, 22, 29, 36, 38, 40, 42, 43, 49, 50]);

  it('counts its first and last day and compares it with the four weeks before', () => {
    expect(trainedIn(timeline, block(36, 49), date(TODAY))).toEqual({
      workouts: 6, figures: [{ label: 'Workouts a week', perWeek: 3, before: 1 }, { label: 'Sets a week', perWeek: 6, before: 2 }],
    });
  });

  it('follows the muscle it focuses on, and leaves out any other focus', () => {
    expect(trainedIn(timeline, block(36, 49, { focus: ' chest ' }), date(TODAY))?.figures[2]).toEqual({ label: 'Sets for chest a week', perWeek: 3, before: 1 });
    expect(trainedIn(timeline, block(36, 49, { focus: 'Strength' }), date(TODAY))?.figures).toHaveLength(2);
  });

  it('counts a running block up to today, and its first days as a week', () => {
    expect(trainedIn(timeline, block(47, 90), date(TODAY))).toMatchObject({ workouts: 2, figures: [{ perWeek: 1 }, { perWeek: 2 }] });
    expect(trainedIn(timeline, block(49, null), date(50))?.figures[0].perWeek).toBe(2);
  });

  it('has nothing to compare with when the log starts with it', () => {
    expect(trainedIn(timeline, block(6, 19), date(TODAY))?.figures[0]).toEqual({ label: 'Workouts a week', perWeek: 1, before: null });
    expect(trainedIn(timeline, block(-10, 13), date(TODAY))).toMatchObject({ workouts: 1, figures: [{ perWeek: 0.5, before: null }, {}] });
  });

  it('claims no zero for a time without a log or an end', () => {
    expect(trainedIn(timeline, block(-40, -10), date(TODAY))).toBeNull();
    expect(trainedIn(timeline, block(70, 90), date(TODAY))).toBeNull();
    expect(trainedIn(timeline, block(36, null, { status: 'completed' }), date(TODAY))).toBeNull();
    expect(trainedIn(timeline, block(36, 90, { status: 'completed' }), date(TODAY))).toBeNull();
  });
});
