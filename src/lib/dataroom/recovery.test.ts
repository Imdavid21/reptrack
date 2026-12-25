import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { dayKinds, describeActiveGrowth, describeRestChange, lastRestDay, loggedNights, longestRun, nightsByLength, recentLoad, restPerWeek } from './recovery';

const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

interface Log { sleep?: Record<number, number>; workouts?: number[]; walks?: number[] }
/** A log with a meal every day, three sets and 60 minutes per workout, and walks of 30 minutes. */
const timelineOf = (days: number, { sleep = {}, workouts = [], walks = [] }: Log) => buildBodyTimeline({
  today: date(days - 1), checkins: [], water: [],
  meals: range(0, days - 1).map(day => ({ date: date(day), calories: 2000 })),
  metrics: Object.entries(sleep).map(([day, sleepHours]) => ({ date: date(Number(day)), bodyweight: null, sleepHours, extras: 0 })),
  sets: workouts.flatMap(day => [1, 2, 3].map(() => ({ date: date(day), exercise: 'Bench Press', weight: 50, reps: 8 }))),
  workouts: workouts.map(day => ({ date: date(day), minutes: 60, rated: false })),
  activities: walks.map(day => ({ date: date(day), type: 'walking', minutes: 30, km: 2 })),
}) as BodyTimeline;

describe('nights', () => {
  it('leaves out nights without a log and keeps the hours as entered', () => {
    const timeline = timelineOf(10, { sleep: { 0: 9, 3: 7.2, 5: 8 } });
    expect(loggedNights(timeline, { from: 1, to: 9 })).toEqual([7.2, 8]);
  });

  it('puts a night on a limit into the longer band', () => {
    expect(nightsByLength([5.98, 6, 6.99, 7, 8, 10]).map(band => band.nights)).toEqual([1, 2, 1, 2]);
    expect(nightsByLength([]).map(band => band.nights)).toEqual([0, 0, 0, 0]);
  });
});

describe('days without lifting', () => {
  it('tells a day with a walk from one with nothing', () => {
    const timeline = timelineOf(7, { workouts: [0, 2, 6], walks: [2, 3] });
    expect(dayKinds(timeline, { from: 0, to: 6 })).toEqual({ lifting: 3, active: 1, rest: 3 });
  });

  it('waits until today is over', () => {
    const timeline = timelineOf(7, { workouts: [0, 2], walks: [6] });
    expect(dayKinds(timeline, { from: 0, to: 6 })).toEqual({ lifting: 2, active: 0, rest: 4 });
    expect(restPerWeek(timeline, { from: 0, to: 6 })).toBe(4);
  });

  it('starts counting at the first workout', () => {
    const timeline = timelineOf(28, { workouts: [14, 16, 21, 27] });
    expect(restPerWeek(timeline, { from: 0, to: 27 })).toBe(5);
    expect(dayKinds(timeline, { from: 0, to: 13 })).toBeNull();
    expect(restPerWeek(timelineOf(28, { walks: [3] }), { from: 0, to: 27 })).toBeNull();
  });

  it('needs a week of lifting before it speaks of a week', () => {
    expect(restPerWeek(timelineOf(28, { workouts: [22, 27] }), { from: 0, to: 27 })).toBeNull();
    expect(restPerWeek(timelineOf(28, { workouts: [21, 27] }), { from: 0, to: 27 })).toBe(5);
  });

  it('are compared with the time before, or the newer weeks with the older ones', () => {
    const workouts = range(0, 83).filter(day => day % 7 < (day < 42 ? 5 : 3)), timeline = timelineOf(84, { workouts });
    expect(describeRestChange(timeline, { from: 42, to: 83 }, { from: 0, to: 41 }, '6 weeks')).toBe('2 a week in the 6 weeks before');
    expect(describeRestChange(timeline, { from: 0, to: 83 }, null, 'year')).toBe('Last 6 weeks: 3.8 a week, 2 in the 6 before');
    expect(describeRestChange(timelineOf(84, { workouts: workouts.slice(1) }), { from: 42, to: 83 }, { from: 0, to: 41 }, '6 weeks')).toBeNull();
    expect(describeRestChange(timelineOf(50, { workouts: [0, 20] }), { from: 0, to: 49 }, null, 'year')).toBeNull();
    expect(describeRestChange(timelineOf(84, {}), { from: 0, to: 83 }, null, 'year')).toBeNull();
  });

  it('finds the last one, unless there was none', () => {
    expect(lastRestDay(timelineOf(10, { workouts: [2, 5, 8] }))).toBe(7);
    expect(lastRestDay(timelineOf(10, { workouts: [2, 5, 9] }))).toBe(8);
    expect(lastRestDay(timelineOf(4, { workouts: [1, 2, 3] }))).toBeNull();
    expect(lastRestDay(timelineOf(4, {}))).toBeNull();
  });
});

describe('longest run of lifting days', () => {
  it('is the newest of equal runs and stops at the edge of the range', () => {
    const counts = [1, 1, 1, 0, 2, 1, 1, 0, 1];
    expect(longestRun(counts, { from: 0, to: 8 })).toEqual({ from: 4, to: 6 });
    expect(longestRun(counts, { from: 5, to: 8 })).toEqual({ from: 5, to: 6 });
    expect(longestRun(counts, { from: 7, to: 7 })).toBeNull();
    expect(longestRun([1], { from: 0, to: 0 })).toEqual({ from: 0, to: 0 });
  });
});

describe('active time', () => {
  it('is not said to grow because walks began to be logged', () => {
    const workouts = range(0, 119).filter(day => day % 2 === 0), span = { from: 60, to: 119 }, before = { from: 0, to: 59 };
    expect(describeActiveGrowth(timelineOf(120, { workouts, walks: range(55, 119) }), span, before, '60 days')).toBeNull();
    expect(describeActiveGrowth(timelineOf(120, { workouts, walks: range(0, 119) }), span, before, '60 days')).toBe('About the same as in the 60 days before');
    expect(describeActiveGrowth(timelineOf(120, { workouts }), span, before, '60 days')).toBe('About the same as in the 60 days before');
    expect(describeActiveGrowth(timelineOf(120, {}), span, before, '60 days')).toBeNull();
  });
});

describe('last seven days', () => {
  it('are held against an average week of the four before', () => {
    const timeline = timelineOf(36, { workouts: [...range(0, 27).filter(day => day % 7 < 4), 28, 30], walks: [0, 8, 15, 22, 29] });
    expect(recentLoad(timeline)).toEqual({ week: { sets: 6, minutes: 150, restDays: 5 }, usual: { sets: 12, minutes: 270, restDays: 3 } });
  });

  it('leave today out until something is logged', () => {
    const load = recentLoad(timelineOf(36, { workouts: range(0, 34) }));
    expect(load?.week).toEqual({ sets: 21, minutes: load?.usual.minutes, restDays: 0 });
  });

  it('need four earlier weeks of lifting', () => {
    expect(recentLoad(timelineOf(35, { workouts: [1, 8, 30] }))).toBeNull();
    expect(recentLoad(timelineOf(20, { workouts: [0, 8] }))).toBeNull();
    expect(recentLoad(timelineOf(60, { walks: [0, 30] }))).toBeNull();
    expect(recentLoad(timelineOf(60, { workouts: [0, 20, 55] }))).toBeNull();
  });
});
