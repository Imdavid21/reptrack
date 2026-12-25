import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline, type LoggedSet } from '@/lib/avatar/timeline';
import { findLift } from './lifts';
import { allRecords, averageTotal, closestVariation, dayLabel, formatSets, judged, matchesSearch, raisedIn, topSet } from './records';

const LAST = 90;
const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const train = (sets: { day: number; exercise: string; weight: number; reps: number }[]) => buildBodyTimeline({
  today: date(LAST), metrics: [{ date: date(0), bodyweight: 80, sleepHours: null, extras: 0 }], checkins: [], workouts: [], activities: [], meals: [], water: [],
  sets: sets.map(({ day, ...set }) => ({ ...set, date: date(day) })),
}) as BodyTimeline;
/** Sessions of one lift, each a day with its sets as [weight, reps]. */
const lifted = (exercise: string, sessions: Record<number, [number, number][]>) => Object.entries(sessions).flatMap(([day, sets]) => sets.map(([weight, reps]) => ({ day: Number(day), exercise, weight, reps })));
const recordOf = (exercise: string, sessions: Record<number, [number, number][]>) => allRecords(train(lifted(exercise, sessions)))[0];
const sets = (...pairs: [number, number][]): LoggedSet[] => pairs.map(([weight, reps]) => ({ day: 0, weight, reps }));

describe('a record', () => {
  it('is the heaviest load, then the most reps with it', () => {
    expect(topSet('weight', sets([60, 12], [70, 3], [70, 5], [65, 8]))).toMatchObject({ weight: 70, reps: 5 });
    expect(topSet('added', sets([0, 15], [10, 4]))).toMatchObject({ weight: 10, reps: 4 });
  });

  it('goes by reps, seconds or the least help where there is no load to compare', () => {
    expect(topSet('reps', sets([0, 9], [0, 12]))).toMatchObject({ reps: 12 });
    expect(topSet('timed', sets([0, 45], [0, 70]))).toMatchObject({ reps: 70 });
    expect(topSet('assisted', sets([30, 12], [20, 6], [20, 8]))).toMatchObject({ weight: 20, reps: 8 });
  });

  it('needs reps, and a load where the lift has one', () => {
    expect(topSet('weight', sets([0, 20], [50, 0]))).toBeNull();
    expect(recordOf('Barbell Row', { 0: [[0, 20]], 3: [[40, 8]] }).steps).toMatchObject([{ set: { weight: 40 }, before: null }]);
  });

  it('is only raised by something better, and once a day', () => {
    const { steps, sessions } = recordOf('Barbell Row', { 0: [[60, 8]], 4: [[60, 8], [60, 7]], 8: [[62.5, 5], [65, 5], [65, 6]], 12: [[60, 15]] });
    expect(sessions).toBe(4);
    expect(steps).toMatchObject([{ set: { day: 0, weight: 60, reps: 8 }, before: null }, { set: { day: 8, weight: 65, reps: 6 }, before: { day: 0, weight: 60, reps: 8 } }]);
  });

  it('goes by reps when a loaded lift was only ever done without a load', () => {
    expect(recordOf('Glute Bridge', { 0: [[0, 20]], 3: [[0, 25]] })).toMatchObject({ kind: 'reps', steps: [{}, { set: { reps: 25 } }] });
    expect(judged(findLift(train(lifted('Glute Bridge', { 0: [[0, 20]], 3: [[40, 10]] })), 'Glute Bridge')!).kind).toBe('weight');
  });
});

describe('records in a span', () => {
  const timeline = train([
    ...lifted('Barbell Row', { 0: [[50, 8]], 61: [[55, 8]], 80: [[60, 8]] }),
    ...lifted('Leg Press', { 0: [[100, 8]], 60: [[120, 8]], 70: [[110, 8]] }),
    ...lifted('Plank', { 10: [[0, 40]], 90: [[0, 50]] }),
    ...lifted('Hack Squat', { 85: [[80, 8]] }),
  ]);

  it('are the last raise of each lift inside it, newest first, without lifts done for the first time', () => {
    const raised = raisedIn(allRecords(timeline), { from: LAST - 29, to: LAST });
    expect(raised.map(({ record, set, before }) => [record.exercise, set.day, before.day])).toEqual([['Plank', 90, 10], ['Barbell Row', 80, 61]]);
  });

  it('include both ends of the span', () => {
    expect(raisedIn(allRecords(timeline), { from: 60, to: 61 }).map(({ set }) => set.day)).toEqual([61, 60]);
    expect(raisedIn(allRecords(timeline), { from: 0, to: 0 })).toEqual([]);
  });

  it('start with the lift trained most often', () => {
    const records = allRecords(train([...lifted('Leg Press', { 0: [[100, 8], [100, 8], [100, 8]] }), ...lifted('Barbell Row', { 0: [[50, 8]], 2: [[50, 8]] })]));
    expect(records.map(record => record.exercise)).toEqual(['Barbell Row', 'Leg Press']);
  });
});

describe('the search', () => {
  const finds = (exercise: string, bodyPart: string, search: string) => matchesSearch({ exercise, bodyPart }, search);

  it('takes words in any order, with or without hyphens and plurals', () => {
    expect(finds('Incline Barbell Bench Press', 'Chest', 'bench incline')).toBe(true);
    expect(finds('Pull-ups', 'Back', 'pull up')).toBe(true);
    expect(finds('Lat Pulldown', 'Back', 'lat pull down')).toBe(true);
    expect(finds('Reverse Fly', 'Shoulders', 'flyes')).toBe(true);
    expect(finds('Barbell Row', 'Back', 'incline')).toBe(false);
    expect(finds('Barbell Row', 'Back', '')).toBe(true);
  });

  it('knows abbreviations, other names and body parts, but not two letters inside a word', () => {
    expect(finds('Romanian Deadlift', 'Hamstrings', 'rdl')).toBe(true);
    expect(finds('Barbell Row', 'Back', 'bb row')).toBe(true);
    expect(finds('Single Arm Dumbbell Row', 'Back', 'bb row')).toBe(false);
    expect(finds('Leg Extension', 'Quads', 'quads')).toBe(true);
  });
});

describe('the sets of a session', () => {
  it('are in the order they were done, with those at one load together', () => {
    expect(formatSets('weight', sets([50, 12], [60, 8], [60, 8], [60, 7]))).toEqual(['50 kg × 12', '60 kg × 8, 8, 7']);
    expect(formatSets('weight', sets([60, 8], [70, 5], [60, 6]))).toEqual(['60 kg × 8', '70 kg × 5', '60 kg × 6']);
    expect(formatSets('added', sets([0, 12], [0, 8], [10, 5]))).toEqual(['12, 8 reps', '+10 kg × 5']);
    expect(formatSets('assisted', sets([30, 10], [20, 8], [20, 6]))).toEqual(['10 reps, 30 kg help', '8, 6 reps, 20 kg help']);
    expect(formatSets('timed', sets([0, 45], [0, 90]))).toEqual(['45 s, 1 min 30 s']);
  });

  it('are counted when many are the same', () => {
    expect(formatSets('reps', sets([0, 5], [0, 5], [0, 5], [0, 5], [0, 5], [0, 5]))).toEqual(['6 sets of 5 reps']);
    expect(formatSets('weight', sets([20, 5], [20, 5]))).toEqual(['20 kg × 5, 5']);
  });

  it('say so when reps are missing', () => {
    expect(formatSets('weight', sets([60, 8], [60, 0], [0, 0]))).toEqual(['60 kg × 8', '2 sets without reps']);
    expect(formatSets('timed', sets([0, 0]))).toEqual(['1 set without a time']);
  });
});

it('a session without reps does not lower the average', () => {
  expect(averageTotal([{ sets: sets([0, 10], [0, 8]) }, { sets: sets([0, 0]) }, { sets: sets([0, 12]) }])).toBe(15);
  expect(averageTotal([{ sets: sets([0, 0]) }])).toBeNull();
  expect(averageTotal([])).toBeNull();
});

describe('the closest variation', () => {
  const closest = (exercise: string, ...others: string[]) => {
    const timeline = train([exercise, ...others].flatMap(name => lifted(name, { 0: [[20, 8]] })));
    return closestVariation(timeline, findLift(timeline, exercise)!)?.exercise;
  };

  it('is a logged lift that is listed as one, in either direction', () => {
    expect(closest('Incline Barbell Bench Press', 'Incline Machine Press', 'Incline Dumbbell Press')).toBe('Incline Dumbbell Press');
    expect(closest('Incline Machine Press', 'Incline Barbell Bench Press')).toBe('Incline Barbell Bench Press');
  });

  it('is never a mere replacement, nor the lift itself under another name', () => {
    expect(closest('Incline Barbell Bench Press', 'Machine Chest Press', 'Leg Press')).toBeUndefined();
    expect(closest('Lever Seated Row Machine')).toBeUndefined();
  });
});

it('a day has its year only when that is not the current one', () => {
  expect(dayLabel(['2029-12-31', '2030-01-01', '2030-01-02'], 0)).toBe('Dec 31, 2029');
  expect(dayLabel(['2029-12-31', '2030-01-01', '2030-01-02'], 1)).toBe('Jan 1');
});
