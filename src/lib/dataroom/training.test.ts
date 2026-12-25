import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline, type TimelineInput } from '@/lib/avatar/timeline';
import { spanDays, splitRange } from './ranges';
import { liftMoves, liftsFor, liftsIn, muscleWork, reachesTarget, setsOf, timeOf, trainingCalendar, weeksIn, weeksOf, workoutsIn } from './training';

/** Day 0 is a Tuesday. */
const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const build = (last: number, input: Partial<TimelineInput>) => buildBodyTimeline({
  today: date(last), metrics: [{ date: date(0), bodyweight: 80, sleepHours: null, extras: 0 }], checkins: [], sets: [], workouts: [], activities: [], meals: [], water: [], ...input,
}) as BodyTimeline;
const workout = (day: number, id: string, minutes = 60) => ({ date: date(day), id, name: `Workout ${id}`, minutes, rated: false });
const set = (day: number, exercise: string, weight: number, reps: number, workoutId?: string) => ({ date: date(day), exercise, weight, reps, workoutId });

describe('weeks', () => {
  it('count back from the last day, so only the oldest can be short', () => {
    expect(weeksOf({ from: 70, to: 99 }).map(spanDays)).toEqual([2, 7, 7, 7, 7]);
    expect(weeksOf({ from: 0, to: 0 })).toEqual([{ from: 0, to: 0 }]);
  });

  it('are the bars of a chart longer than a month', () => {
    for (const dayCount of [3, 40, 400]) for (const range of [90, 180, 365]) {
      const bars = splitRange(dayCount, range);
      expect(weeksOf({ from: bars[0].from, to: dayCount - 1 })).toEqual(bars);
    }
  });

  it('do not make a log of a few days look like a busy week', () => {
    expect(weeksIn({ from: 0, to: 0 })).toBe(1);
    expect(weeksIn({ from: 0, to: 29 })).toBeCloseTo(30 / 7);
  });
});

describe('workouts', () => {
  const timeline = build(20, {
    workouts: [workout(8, 'early'), workout(9, 'a', 0), workout(9, 'b', 45), workout(20, 'c', 90)],
    sets: [set(8, 'Barbell Row', 60, 8, 'early'), set(9, 'Barbell Row', 60, 8, 'a'), set(9, 'Plank', 0, 60, 'b'), set(9, 'Barbell Row', 60, 8, 'b')],
  });
  const inRange = workoutsIn(timeline, { from: 9, to: 20 });

  it('stay two when both are on one day, each with its own sets', () => {
    expect(inRange.map(({ id, sets }) => [id, sets])).toEqual([['a', 1], ['b', 2], ['c', 0]]);
    expect(setsOf(inRange)).toBe(3);
  });

  it('without a time are left out of the average', () => {
    expect(timeOf(inRange)).toEqual({ total: 135, timed: 2, average: 67.5 });
    expect(timeOf(inRange.slice(0, 1))).toEqual({ total: 0, timed: 0, average: null });
    expect(timeOf([]).average).toBeNull();
  });
});

describe('the work of a muscle', () => {
  const timeline = build(34, {
    sets: [set(0, 'Barbell Row', 60, 8), ...[1, 2, 3, 4].map(() => set(30, 'Barbell Row', 60, 8))],
    activities: [{ date: date(31), type: 'walking', minutes: 60, km: 5 }],
  });
  const read = (from: number, region: string) => muscleWork(timeline, { from, to: 34 }).find(muscle => muscle.region === region)!;

  it('is a weekly average in which the parts a lift trains share its sets', () => {
    const { regions } = timeline.lifts[0];
    expect(regions.length).toBeGreaterThan(1);
    for (const { region, fraction } of regions) {
      expect(read(21, region).perWeek).toBeCloseTo(4 * fraction / 2);
      expect(read(21, region)).toMatchObject({ days: 1, lastDay: 30 });
    }
  });

  it('keeps apart what came from lifts and from activities', () => {
    const calves = read(21, 'Calves');
    expect(calves.perWeek).toBeGreaterThan(0);
    expect(calves).toMatchObject({ fromLifts: 0, days: 0, lastDay: null });
    const lats = read(21, 'Lats');
    expect(lats.fromLifts).toBeCloseTo(lats.perWeek);
  });

  it('remembers the last lift from before the range', () => {
    expect(read(31, 'Lats')).toMatchObject({ perWeek: 0, days: 0, lastDay: 30 });
  });

  it('reaches its target when the figure on screen does', () => {
    const lats = read(21, 'Lats');
    expect(reachesTarget({ ...lats, perWeek: 5.95, target: 6 })).toBe(true);
    expect(reachesTarget({ ...lats, perWeek: 5.94, target: 6 })).toBe(false);
  });
});

describe('lifts in a range', () => {
  const steps = (exercise: string, loads: number[]) => loads.map((weight, i) => set(10 + i * 10, exercise, weight, 5));

  it('come with the best set and the change of that range alone, most sets first', () => {
    const timeline = build(60, { sets: [set(0, 'Barbell Row', 100, 5), ...steps('Barbell Row', [60, 65, 70, 75]), ...[1, 2, 3, 4, 5].map(reps => set(50, 'Barbell Curl', 20, reps)), set(1, 'Leg Press', 90, 5)] });
    const [curl, row, ...rest] = liftsIn(timeline, { from: 5, to: 60 });
    expect(rest).toHaveLength(0);
    expect(curl).toMatchObject({ lift: { exercise: 'Barbell Curl' }, sets: 5, best: { reps: 5 }, change: null });
    expect(row).toMatchObject({ lift: { exercise: 'Barbell Row' }, sets: 4, best: { weight: 75, reps: 5 } });
    expect(row.change).toBeCloseTo(75 / 65 - 1);
  });

  it('show the longest of equal weights, and most repetitions when there is no weight', () => {
    const timeline = build(60, {
      sets: [
        set(1, 'Lateral Raises', 10, 15), set(3, 'Lateral Raises', 10, 14), set(3, 'Lateral Raises', 10, 18), set(3, 'Lateral Raises', 8, 25),
        set(1, 'Leg Extension', 0, 12), set(3, 'Leg Extension', 0, 20), set(3, 'Leg Extension', 0, 16),
      ],
    });
    const best = new Map(liftsIn(timeline, { from: 0, to: 60 }).map(({ lift, best: { weight, reps } }) => [lift.exercise, [weight, reps]]));
    expect(best.get('Lateral Raises')).toEqual([10, 18]);
    expect(best.get('Leg Extension')).toEqual([0, 20]);
  });

  it('went up or down only by more than a few percent, the largest change first', () => {
    const timeline = build(60, {
      sets: [
        ...steps('Barbell Row', [50, 50, 60, 60]), ...steps('Barbell Curl', [20, 20, 28, 28]), ...steps('Leg Press', [100, 100, 104, 104]),
        ...steps('Lat Pulldown', [50, 50, 45, 45]), ...steps('Barbell Shrugs', [50, 90]),
      ],
    });
    const { compared, up, down } = liftMoves(liftsIn(timeline, { from: 0, to: 60 }));
    expect(compared).toBe(4);
    expect(up.map(({ lift }) => lift.exercise)).toEqual(['Barbell Curl', 'Barbell Row']);
    expect(down.map(({ lift }) => lift.exercise)).toEqual(['Lat Pulldown']);
    expect(liftMoves([])).toEqual({ compared: 0, up: [], down: [] });
  });

  it('are listed under a muscle by what they gave it, not by their sets', () => {
    const timeline = build(60, { sets: [...[1, 2, 3, 4, 5].map(() => set(3, 'Barbell Row', 60, 8)), ...[1, 2, 3, 4].map(() => set(3, 'Lat Pulldown', 50, 10)), set(3, 'Leg Press', 90, 8)] });
    const lifts = liftsIn(timeline, { from: 0, to: 60 });
    expect(liftsFor('Lats', lifts).map(({ lift }) => lift.exercise)).toEqual(['Lat Pulldown', 'Barbell Row']);
  });
});

describe('the training calendar', () => {
  it('opens on a Monday, which may lie before the log, and counts a day once', () => {
    const timeline = build(14, { workouts: [workout(0, 'a'), workout(7, 'b'), workout(7, 'c'), workout(12, 'd')] });
    expect(trainingCalendar(timeline, { from: 0, to: 14 })).toEqual({ start: -1, weeks: 3, months: [{ key: '2030-01', weeks: 3 }], weekdays: [0, 2, 0, 0, 0, 0, 1], trained: 3 });
    expect(trainingCalendar(timeline, { from: 1, to: 11 })).toMatchObject({ start: -1, weeks: 2, trained: 1 });
  });

  it('puts a week into the month its last day lies in', () => {
    expect(trainingCalendar(build(40, {}), { from: 20, to: 40 }).months).toEqual([{ key: '2030-01', weeks: 1 }, { key: '2030-02', weeks: 2 }]);
    expect(trainingCalendar(build(29, {}), { from: 20, to: 29 }).months).toEqual([{ key: '2030-01', weeks: 2 }]);
  });

  it('holds a single day', () => {
    expect(trainingCalendar(build(0, { workouts: [workout(0, 'a')] }), { from: 0, to: 0 })).toMatchObject({ start: -1, weeks: 1, weekdays: [0, 1, 0, 0, 0, 0, 0], trained: 1 });
  });
});
