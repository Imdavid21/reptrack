import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline, type TimelineInput } from '@/lib/avatar/timeline';
import { coachReport, coachReportText, type CoachReportInput } from './coachReport';

/** Day 0 is Jan 1, 2030; today is day 40. */
const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const timelineOf = (input: Partial<TimelineInput>) => buildBodyTimeline({
  today: date(40), goalWeightKg: 75, metrics: [], checkins: [], sets: [], workouts: [], activities: [], meals: [], water: [], ...input,
}) as BodyTimeline;
const report = (timeline: BodyTimeline, rest: Partial<CoachReportInput> = {}) =>
  coachReport({ timeline, days: 30, settings: { enabled: true, specializationMuscles: [], sessionVolumeModifier: 1 }, blocks: [], experiments: [], gyms: [], ...rest });

const weighIn = (day: number, bodyweight: number | null, sleepHours: number | null = null) => ({ date: date(day), bodyweight, sleepHours, extras: 0 });

describe('coach report', () => {
  it('counts what lies in its days, and averages over the days with a log', () => {
    const { range, training, nutrition, activity } = report(timelineOf({
      workouts: [{ date: date(10), minutes: 60, rated: false }, { date: date(11), minutes: 60, rated: false }, { date: date(40), minutes: 45, rated: false }],
      sets: [10, 11, 40].map(day => ({ date: date(day), exercise: 'Barbell Row', weight: 60, reps: 8 })),
      meals: [{ date: date(20), calories: 900, protein: 80 }, { date: date(20), calories: 900, protein: 60 }, { date: date(30), calories: 2200, protein: 100 }, { date: date(5), calories: 9000 }],
      activities: [{ date: date(39), type: 'walking', minutes: 30, km: 2 }, { date: date(9), type: 'walking', minutes: 500, km: 2 }],
    }));
    expect(range).toEqual({ days: 30, start: date(11), end: date(40) });
    expect(training).toMatchObject({ workouts: 2, sets: 2 });
    expect(nutrition).toMatchObject({ logged_days: 2, average_calories_per_logged_day: 2000, average_protein_g_per_logged_day: 120 });
    expect(activity).toEqual({ entries: 1, duration_minutes: 30 });
  });

  it('reads the weight from seven-day averages, so one odd weigh-in does not set the rate', () => {
    const steady = Array.from({ length: 41 }, (_, day) => weighIn(day, 80));
    expect(report(timelineOf({ metrics: [...steady.slice(0, 40), weighIn(40, 83.5)] })).bodyweight).toMatchObject({ latest: 80.5, weeklyRate: 0.12, samples: 30 });
    const falling = Array.from({ length: 41 }, (_, day) => weighIn(day, 80 - day * 0.1));
    expect(report(timelineOf({ metrics: falling })).bodyweight).toMatchObject({ latest: 76.3, weeklyRate: -0.7, target: 75, weeks: 1.9, status: 'on_course', band: 'on_track' });
    expect(report(timelineOf({ metrics: falling, goalWeightKg: 85 })).bodyweight).toMatchObject({ weeks: null, status: 'off_course' });
  });

  it('gives no rate for a few weigh-ins', () => {
    expect(report(timelineOf({ metrics: [weighIn(0, 80), weighIn(30, 79), weighIn(40, 78)] })).bodyweight).toMatchObject({ samples: 2, weeklyRate: null, weeks: null, status: 'insufficient', band: 'learning' });
  });

  it('compares the nights of the last seven days with those of the seven before', () => {
    const nights = (...days: [number, number][]) => report(timelineOf({ metrics: days.map(([day, hours]) => weighIn(day, null, hours)) })).recovery;
    expect(nights([40, 8], [34, 7], [33, 6], [20, 9])).toEqual({ current: 7.5, previous: 6, delta: 1.5, nights: 2 });
    expect(nights([20, 9])).toEqual({ current: null, previous: null, delta: null, nights: 0 });
  });

  it('names only the block and the experiments that are running', () => {
    const block = { id: 'b', name: 'Base', focus: 'Legs', startsOn: date(0), endsOn: date(39), status: 'active' as const };
    const timeline = timelineOf({ metrics: [weighIn(40, 80)] });
    expect(report(timeline, { blocks: [block] }).advanced.active_block).toBeNull();
    expect(coachReportText(report(timeline, { blocks: [{ ...block, endsOn: date(40) }] }))).toContain('- Block: Base · Legs');
  });

  it('has words in the text for everything that is missing', () => {
    const text = coachReportText(report(timelineOf({ metrics: [weighIn(40, null, 8)], goalWeightKg: null })));
    expect(text).not.toMatch(/null|undefined|NaN/);
    expect(text).toContain('- 7D trend: not available');
    expect(text).toContain('- Goal: not set');
    expect(text).toContain('- Avg protein / logged day: —');
    expect(text).toContain('- Block: none');
  });
});
