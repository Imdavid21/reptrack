import { describe, expect, it } from 'vitest';
import { LANDMARKS } from '@/lib/muscleInsights';
import { BODY_REGIONS } from './bodyMesh';
import { buildBodyTimeline, inkAt, liftGain, liftsAt, loggedMonths, loggedPerDay, middleGain, setsInWindow, totalsAt, type BodyTimeline, type TimelineInput } from './timeline';
import { toTimelineInput, type TimelineRows } from './timelineRows';

const day = (offset: number) => new Date(Date.UTC(2030, 0, 1 + offset)).toISOString().slice(0, 10);
const nothing: Omit<TimelineInput, 'today'> = { metrics: [], checkins: [], sets: [], workouts: [], activities: [], meals: [], water: [] };
const weighIn = (offset: number, kg: number) => ({ date: day(offset), bodyweight: kg, sleepHours: null, extras: 0 });
const build = (input: Partial<TimelineInput>, last = 100) => buildBodyTimeline({ ...nothing, today: day(last), heightCm: 180, ...input }) as BodyTimeline;

describe('timeline', () => {
  it('is empty until something is logged', () => {
    expect(buildBodyTimeline({ ...nothing, today: day(0) })).toBeNull();
  });

  it('runs one entry per calendar day and ignores later dates', () => {
    const timeline = build({ metrics: [weighIn(0, 80), weighIn(101, 60)] });
    expect(timeline.days).toHaveLength(101);
    expect(timeline.days.at(-1)).toBe(day(100));
    expect(timeline.weighIns).toHaveLength(1);
  });

  it('averages a week of weigh-ins and carries weight across gaps', () => {
    const { weight } = build({ metrics: [weighIn(0, 80), weighIn(2, 82), weighIn(30, 74)] });
    expect(weight[2]).toBeCloseTo(81);
    expect(weight[16]).toBeCloseTo(77.5);
    expect(weight[30]).toBeCloseTo(74);
    expect(weight[100]).toBeCloseTo(74);
  });

  it('passes through measured body fat and moves it with weight elsewhere', () => {
    const timeline = build({ metrics: [weighIn(0, 80), weighIn(20, 80), weighIn(60, 72)], checkins: [{ date: day(20), bodyFatPercent: 20, waist_cm: 85 }] });
    expect(timeline.bodyFatIsMeasured).toBe(true);
    expect(timeline.bodyFat[20]).toBeCloseTo(20);
    // 8 kg lost, a quarter of it lean: 64 - 2 = 62 kg lean of 72 kg.
    expect(timeline.bodyFat[60]).toBeCloseTo((1 - 62 / 72) * 100, 3);
  });

  it('reads check-ins typed in inches and says so', () => {
    const { checkins } = build({ metrics: [weighIn(0, 80)], checkins: [{ date: day(3), bodyFatPercent: null, waist_cm: 33, chest_cm: 40 }] });
    expect(checkins[0]).toMatchObject({ day: 3, convertedFromInches: true, girths: { waist: 83.8, chest: 101.6 } });
  });

  it('skips check-ins with nothing measured', () => {
    expect(build({ metrics: [weighIn(0, 80)], checkins: [{ date: day(3), bodyFatPercent: null, waist_cm: 0 }] }).checkins).toHaveLength(0);
  });

  it('counts entries and the days that have one', () => {
    const timeline = build({ meals: [{ date: day(0), calories: 900, protein: 40 }, { date: day(0), calories: 1100, protein: 60 }, { date: day(3), calories: 1000, protein: 50 }] });
    expect(totalsAt(timeline, 40)).toMatchObject({ loggedDays: 2, records: { food: 3, water: 0 } });
  });

  it('sums up each month, including the ones cut short', () => {
    const months = loggedMonths(build({ metrics: [weighIn(20, 80), weighIn(40, 79)], meals: [40, 40, 41].map(offset => ({ date: day(offset), calories: 500, protein: 20 })) }, 45));
    expect(months.map(month => [month.start, month.days])).toEqual([['2030-01-01', 11], ['2030-02-01', 15]]);
    expect(months[1]).toMatchObject({ loggedDays: { weight: 1, food: 2, water: 0 }, records: { weight: 1, food: 3 } });
  });

  it('counts a day as fully logged only when every everyday domain has an entry', () => {
    const date = day(0);
    const ring = loggedPerDay(build({
      metrics: [{ date, bodyweight: 80, sleepHours: 7, extras: 0 }, weighIn(1, 80)], meals: [{ date, calories: 500, protein: 20 }], water: [{ date, litres: 1 }],
      sets: [{ date, exercise: 'Lat Pulldown', weight: 50, reps: 10 }], activities: [{ date, type: 'walking', minutes: 20, km: 2 }],
    }));
    expect([...ring.slice(0, 3)]).toEqual([255, 43, 0]);
  });
});

describe('muscle ink', () => {
  const sets = (offset: number, count: number, weight = 50, exercise = 'Lat Pulldown') => Array.from({ length: count }, () => ({ date: day(offset), exercise, weight, reps: 10 }));

  it('covers the seven days ending on the date', () => {
    const timeline = build({ sets: [...sets(0, 4), ...sets(6, 2)] });
    const full = setsInWindow(timeline, 'Lats', 6);
    expect(full).toBeGreaterThan(0);
    expect(setsInWindow(timeline, 'Lats', 7)).toBeCloseTo(full / 3);
    expect(setsInWindow(timeline, 'Lats', 13)).toBe(0);
    expect(inkAt(timeline, 'week', 6)[BODY_REGIONS.indexOf('Lats')]).toBeCloseTo(full / LANDMARKS.Lats.mav);
  });

  it('credits walking to the legs', () => {
    expect(setsInWindow(build({ activities: [{ date: day(0), type: 'walking', minutes: 60, km: 5 }] }), 'Calves', 0)).toBeCloseTo(2);
  });

  const latGain = (timeline: BodyTimeline, on: number) => middleGain(liftsAt(timeline, on, 'Lats'));

  it('compares strength with the first four weeks of each lift', () => {
    expect(latGain(build({ sets: [...sets(0, 3, 50), ...sets(20, 3, 60), ...sets(27, 3, 55)] }), 27)).toBeNull();
    const timeline = build({ sets: [...sets(0, 3, 50), ...sets(20, 3, 60), ...sets(40, 3, 75)] });
    expect(latGain(timeline, 40)).toBeCloseTo(0.25);
    // A lift that is dropped keeps its last known strength.
    expect(latGain(timeline, 100)).toBeCloseTo(0.25);
  });

  it('is not carried away by one lift that changed equipment', () => {
    const steady = [...sets(0, 6, 50), ...sets(40, 6, 60)], jump = [...sets(0, 2, 5, 'Seated Cable Row'), ...sets(40, 2, 50, 'Seated Cable Row')];
    const timeline = build({ sets: [...steady, ...jump] });
    expect(latGain(timeline, 40)).toBeCloseTo(0.2);
    expect(liftsAt(timeline, 40, 'Lats').map(lift => [lift.exercise, lift.sets])).toEqual([['Lat Pulldown', 12], ['Seated Cable Row', 4]]);
  });

  it('goes on rising with the reps of long sets, a little less with each', () => {
    const gain = (first: number, then: number) => liftGain(build({ sets: [{ date: day(0), exercise: 'Push-ups', weight: 0, reps: first }, { date: day(40), exercise: 'Push-ups', weight: 0, reps: then }] }).lifts[0], 40)!;
    expect(gain(12, 24)).toBeGreaterThan(gain(12, 18));
    expect(gain(12, 18)).toBeGreaterThan(0.1);
    expect(gain(24, 30)).toBeLessThan(gain(12, 18) / 2);
  });

  it('does not count a typed bodyweight as added load', () => {
    const timeline = build({ metrics: [weighIn(0, 80)], sets: [...sets(0, 1, 80, 'Push-ups'), ...sets(40, 1, 0, 'Push-ups')] });
    expect(liftGain(timeline.lifts[0], 40)).toBeCloseTo(0);
  });
});

describe('database rows', () => {
  const workout = (id: string, offset: number, extra = {}) => ({ id, date: day(offset), started_at: null as string | null, day_name: 'Push', is_skipped: false, workout_duration_minutes: null, post_difficulty: null, post_satisfaction: null, ...extra });
  const rows = (extra: Partial<TimelineRows>): TimelineRows => ({ metrics: [], habits: [], checkins: [], workouts: [], exercises: [], legacySets: [], activities: [], meals: [], water: [], ...extra });
  const set = (workout_id: string, name: string, actual_weight: string | null, actual_reps: string, sort_order = 0) => ({ workout_id, name, actual_weight, actual_reps, sort_order });

  it('reads loads as they were typed', () => {
    const input = toTimelineInput(rows({ workouts: [workout('a', 0)], exercises: [set('a', 'Lat Pulldown (Set 1)', '42.5kg', '10'), set('a', 'Lat Pulldown (Set 2)', 'Level 6', '12'), set('a', 'Lat Pulldown (Set 3)', null, '8')] }));
    expect(input.sets.map(item => [item.exercise, item.weight, item.reps])).toEqual([['Lat Pulldown', 42.5, 10], ['Lat Pulldown', 0, 12], ['Lat Pulldown', 0, 8]]);
  });

  it('puts sessions in the order they started and sets in the order they were done', () => {
    const input = toTimelineInput(rows({
      workouts: [workout('evening', 0, { started_at: `${day(0)}T18:00:00Z` }), workout('morning', 0, { started_at: `${day(0)}T07:00:00Z`, day_name: 'Run and row' })],
      exercises: [set('evening', 'Dips (Set 2)', null, '9', 5), set('evening', 'Dips (Set 1)', null, '12', 4), set('morning', 'Dips (Set 1)', null, '20', 9)],
    }));
    expect(input.sets.map(item => item.reps)).toEqual([20, 12, 9]);
    expect(input.workouts.map(item => item.id)).toEqual(['morning', 'evening']);
  });

  it('adds sessions that only the old table has, once', () => {
    const legacy = (workout_id: string) => ({ workout_id, exercise_name: 'T-Bar Row', actual_weight: 30, actual_reps: 12, set_number: 1 });
    const input = toTimelineInput(rows({
      workouts: [workout('copied', 0), workout('old', 5), workout('old again', 5)],
      exercises: [set('copied', 'T-Bar Row', '30', '12')], legacySets: ['copied', 'old', 'old again'].map(legacy),
    }));
    expect(input.sets.map(item => item.date)).toEqual([day(0), day(5)]);
    expect(input.workouts).toHaveLength(2);
  });

  it('counts a session that was stored twice once', () => {
    const twice = { started_at: `${day(0)}T07:15:42.318Z`, workout_duration_minutes: 50 };
    const input = toTimelineInput(rows({
      workouts: [workout('short', 0, twice), workout('whole', 0, twice), workout('other', 0, twice), workout('later', 0, { workout_duration_minutes: 50 })],
      exercises: [
        set('short', 'Dips (Set 1)', '', '10'),
        set('whole', 'Dips (Set 1)', '', '10'), set('whole', 'Dips (Set 2)', '', '9'),
        // The same start and length, but not the same sets: that is another session.
        set('other', 'Squat (Set 1)', '60', '10'), set('later', 'Dips (Set 1)', '', '10'),
      ],
    }));
    expect(input.workouts.map(session => session.id).sort()).toEqual(['later', 'other', 'whole']);
    expect(input.sets).toHaveLength(4);
  });
  it('ignores skipped and empty sessions', () => {
    const input = toTimelineInput(rows({ workouts: [workout('empty', 0), workout('skipped', 1, { is_skipped: true }), workout('timed', 2, { workout_duration_minutes: 40 })], exercises: [set('skipped', 'Dips', '', '10')] }));
    expect(input.workouts.map(item => item.date)).toEqual([day(2)]);
    expect(input.sets).toHaveLength(0);
  });

  it('counts energy, pull-ups and each supplement taken as separate entries', () => {
    const input = toTimelineInput(rows({ metrics: [{ date: day(0), bodyweight: null, sleep_hours: null, energy_level: 4, pullups: 12, supplements: { zinc: true, whey: true, casein: false } }] }));
    expect(input.metrics[0].extras).toBe(4);
  });
});
