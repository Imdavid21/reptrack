import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline, type TimelineInput } from '@/lib/avatar/timeline';
import { compareExperiment, formatMeasure, measureBefore, measureLabel, measureOf, MEASURES } from './experiments';

const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const TODAY = 40;
const log = (input: Partial<TimelineInput>) => buildBodyTimeline({
  today: date(TODAY), metrics: [], checkins: [], sets: [], workouts: [], activities: [], meals: [], water: [], ...input,
}) as BodyTimeline;
const night = (day: number, sleepHours: number) => ({ date: date(day), bodyweight: null, sleepHours, extras: 0 });
const workout = (day: number) => ({ date: date(day), minutes: 60, rated: false });
const measure = (name: string) => measureOf(name)!;

describe('a measure', () => {
  it('covers the two weeks before the start, with the night or without the day itself', () => {
    const timeline = log({ metrics: [night(6, 4), night(7, 6), night(20, 8), night(21, 11)], water: [6, 19, 20].map(day => ({ date: date(day), litres: day / 10 })) });
    expect(measureBefore(measure('Sleep'), timeline, date(20))).toBe(7);
    expect(measureBefore(measure('Water'), timeline, date(20))).toBe((0.6 + 1.9) / 2);
    expect(measureBefore(measure('Sleep'), timeline, date(5))).toBeNull();
    expect(measureBefore(measure('Water'), timeline, date(0))).toBeNull();
    expect(measureBefore(measure('Sleep'), timeline, date(36))).toBeNull();
  });

  it('counts a week without workouts as none, but only once there was one', () => {
    const timeline = log({ metrics: [night(0, 7)], workouts: [workout(14), workout(15), workout(17), workout(20)] });
    expect(measureBefore(measure('Workouts'), timeline, date(28))).toBe(2);
    expect(measureBefore(measure('Workouts'), timeline, date(TODAY))).toBe(0);
    expect(measureBefore(measure('Workouts'), timeline, date(14))).toBeNull();
  });

  it('spreads a week over the days there are when logging has just started', () => {
    const timeline = log({ workouts: [workout(0), workout(3)] });
    expect(measureBefore(measure('Workouts'), timeline, date(7))).toBe(2);
  });

  it('leaves holds and the help of a machine out of the weight lifted', () => {
    const set = (exercise: string, weight: number, reps: number) => ({ date: date(TODAY - 1), exercise, weight, reps });
    const timeline = log({ metrics: [night(0, 7)], sets: [set('Barbell Row', 50, 10), set('Assisted Pull-ups', 40, 10), set('Plank', 0, 60)] });
    expect(measureBefore(measure('Volume lifted'), timeline, date(TODAY))).toBe(250);
  });

  it('is found by its own name and by the words people typed', () => {
    for (const item of MEASURES) expect(measureOf(item.name)).toBe(item);
    expect(['bodyweight', 'Avg sleep', 'daily protein (g)', 'calorie intake', 'sessions per week', 'training volume', 'cardio minutes'].map(text => measureOf(text)?.name))
      .toEqual(['Weight', 'Sleep', 'Protein', 'Calories', 'Workouts', 'Volume lifted', 'Activity']);
    expect(measureOf('mood')).toBeUndefined();
  });

  it('is written with its unit', () => {
    expect(formatMeasure(measure('Sleep'), 6.44)).toBe('6.4 h');
    expect(formatMeasure(measure('Workouts'), 4.5)).toBe('4.5');
    expect(measureLabel(measure('Sleep'))).toBe('Sleep a night');
    expect(measureLabel(measure('Weight'))).toBe('Weight');
  });
});

describe('an experiment', () => {
  const nights = log({ metrics: [[0, 1], [25, 2], [27, 4], [32, 5], [33, 9], [38, 10], [TODAY, 11]].map(([day, hours]) => night(day, hours)) });
  const sleep = (start: number, until = TODAY, baseline: number | null = null) => compareExperiment(measure('Sleep'), nights, { startsOn: date(start), baseline }, date(until));

  it('is compared after a full week, over two weeks at the most', () => {
    expect(sleep(TODAY)).toMatchObject({ since: null, day: 1, isFirstWeek: true });
    expect(sleep(34)).toMatchObject({ since: null, day: 7, isFirstWeek: true });
    expect(sleep(33)).toMatchObject({ since: 10.5, day: 8, isFirstWeek: false });
    expect(sleep(26).since).toBe((4 + 5 + 9 + 10 + 11) / 5);
    expect(sleep(5).since).toBe((4 + 5 + 9 + 10 + 11) / 5);
  });

  it('keeps the value of its last weeks once it has ended', () => {
    expect(sleep(24, 33)).toMatchObject({ since: 5, day: 10 });
    expect(sleep(24, 28)).toMatchObject({ since: null, isFirstWeek: true });
  });

  it('starts from the log, and from the saved value where the log has none', () => {
    expect(sleep(27, TODAY, 7).before).toBe(3);
    expect(sleep(20, TODAY, 7).before).toBe(7);
    expect(sleep(20).before).toBeNull();
  });

  it('leaves today out of what still adds up', () => {
    const timeline = log({ metrics: [night(0, 7)], workouts: [workout(30), workout(35), workout(TODAY)], water: [{ date: date(39), litres: 3 }, { date: date(TODAY), litres: 0.2 }] });
    const since = (name: string) => compareExperiment(measure(name), timeline, { startsOn: date(10), baseline: null }, date(TODAY)).since;
    expect(since('Water')).toBe(3);
    expect(since('Workouts')).toBe(1);
  });

  it('says so when nothing was logged since', () => {
    const timeline = log({ metrics: [night(10, 7)] });
    expect(compareExperiment(measure('Sleep'), timeline, { startsOn: date(12), baseline: null }, date(TODAY))).toMatchObject({ before: 7, since: null, isFirstWeek: false });
  });
});
