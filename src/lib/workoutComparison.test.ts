import { describe, expect, it } from 'vitest';
import type { TimelineRows } from './avatar/timelineRows';
import { byExercise, closestWorkout, describeSet, formatDifference, lastTimes, liftedKg, readSet, reviewLifts, summariseLifts, workoutsBefore, type DoneSet, type DoneWorkout } from './workoutComparison';

const set = (weight: number, reps: number, setting?: string): DoneSet => ({ weight, reps, ...(setting && { setting }) });
/** Workouts from the latest to the earliest, each a list of lifts. */
const history = (...workouts: Record<string, DoneSet[]>[]): DoneWorkout[] => workouts.map((lifts, i) => ({
  id: `w${i}`, name: 'Session', date: `2030-03-${String(28 - i).padStart(2, '0')}`, minutes: 60, lifts: Object.entries(lifts).map(([name, sets]) => ({ name, sets })),
}));
const review = (name: string, sets: DoneSet[], ...before: Record<string, DoneSet[]>[]) => reviewLifts([{ name, sets }], history(...before), 80)[0];
const some = [set(50, 10)];

describe('reading rows', () => {
  it('puts every spelling of an exercise together, in the order they were started', () => {
    const lifts = byExercise(['OHP (Set 1)', 'Plank (Set 1)', 'Overhead Press (Set 2)'].map(name => ({ name })));
    expect(lifts.map(lift => [lift.name, lift.rows.length])).toEqual([['OHP', 2], ['Plank', 1]]);
  });

  it('keeps the setting of a machine that has no kilos on it', () => {
    expect(describeSet('weight', readSet({ actual_weight: 'Level 6', actual_reps: '12' }))).toBe('Level 6 × 12');
    expect(describeSet('weight', readSet({ actual_weight: '42.5kg', actual_reps: '8' }))).toBe('42.5 kg × 8');
    expect(describeSet('timed', readSet({ actual_weight: null, actual_reps: '70s' }))).toBe('1 min 10 s');
  });

  it('does not make up repetitions that were not logged', () => {
    expect(describeSet('weight', readSet({ actual_weight: '12.5kg', actual_reps: 'partial' }))).toBe('12.5 kg');
    expect(describeSet('reps', readSet({ actual_weight: null, actual_reps: null }))).toBe('Not logged');
  });

  it('finds what was done before a workout, the latest first', () => {
    const session = (id: string, started_at: string | null, extra = {}) => ({ id, started_at, date: '2030-03-10', day_name: 'Push', is_skipped: false, workout_duration_minutes: 50, post_difficulty: null, post_satisfaction: null, ...extra });
    const sessions: TimelineRows['workouts'] = [
      session('this', '2030-03-10T18:00:00Z'), session('morning', '2030-03-10T07:00:00Z'), session('night', '2030-03-10T21:00:00Z'), session('older', null, { date: '2030-03-02' }),
      session('skipped', '2030-03-09T07:00:00Z', { is_skipped: true }), session('empty', '2030-03-08T07:00:00Z'),
    ];
    const row = (workout_id: string, reps: number, sort_order: number) => ({ workout_id, name: `Dips (Set ${sort_order})`, actual_weight: null, actual_reps: String(reps), sort_order });
    const before = workoutsBefore(sessions[0], sessions, [row('morning', 9, 2), row('morning', 12, 1), row('older', 5, 1), row('night', 1, 1), row('this', 1, 1), row('skipped', 1, 1)]);
    expect(before.map(workout => workout.id)).toEqual(['morning', 'older']);
    expect(before[0]).toMatchObject({ minutes: 50, lifts: [{ name: 'Dips', sets: [{ reps: 12 }, { reps: 9 }] }] });
  });
});

describe('the workout to hold the totals against', () => {
  const lifts = ['Bench Press', 'Lateral Raises', 'Dips'];
  it('is the latest one made of mostly the same lifts, whatever it was called', () => {
    const before = history({ 'Leg Press': some }, { 'Bench Press': some, 'Lateral Raises': some, 'Leg Press': some }, { 'Bench Press': some, 'Lateral Raises': some, Dips: some });
    expect(closestWorkout(lifts, before)?.id).toBe('w1');
  });
  it('is the nearest one when none is mostly the same, and nothing when no lift is shared', () => {
    const long = { 'Leg Press': some, 'Leg Extension': some, 'Barbell Row': some, 'Hammer Curl': some, Plank: some };
    expect(closestWorkout(lifts, history({ ...long, Dips: some }, { ...long, Dips: some, 'Bench Press': some }))?.id).toBe('w1');
    expect(closestWorkout(lifts, history(long))).toBeNull();
    expect(closestWorkout(lifts, [])).toBeNull();
  });
});

describe('the last time a lift was done', () => {
  it('is looked up for each lift on its own, across all earlier workouts', () => {
    const found = lastTimes(['Overhead Press (Set 1)', 'Leg Press'], history({ 'Leg Press': some }, { OHP: some, 'Leg Press': some }));
    expect(found.map(baseline => [baseline?.workoutId, baseline?.kind])).toEqual([['w1', 'same'], ['w0', 'same']]);
  });
  it('takes exact matches before swaps, and a swap only once', () => {
    const [cable, row] = lastTimes(['Seated Cable Row', 'Barbell Row'], history({ 'Barbell Row': some }));
    expect(cable).toBeNull();
    expect(row?.kind).toBe('same');
    expect(lastTimes(['Incline Dumbbell Press', 'Dumbbell Bench Press'], history({ 'Barbell Bench Press': some })).filter(Boolean)).toHaveLength(1);
  });
  it('tells a comparable lift from one that only trains the same thing', () => {
    const kind = (name: string, other: string) => lastTimes([name], history({ [other]: some }))[0]?.kind;
    expect(kind('Close Grip Lat Pulldown', 'Lat Pulldown')).toBe('comparable');
    expect(kind('Weighted Dips', 'Dips')).toBe('comparable');
    expect(kind('Dumbbell Bench Press', 'Barbell Bench Press')).toBe('related');
    expect(kind('Cable Crunch', 'Barbell Row')).toBeUndefined();
  });
});

describe('progress since last time', () => {
  it('is said in what changed between the best sets', () => {
    expect(review('Leg Press', [set(100, 8), set(90, 12)], { 'Leg Press': [set(100, 6)] }).progress).toEqual({ direction: 'up', text: '+2 reps' });
    expect(review('Leg Press', [set(95, 8)], { 'Leg Press': [set(100, 8)] }).progress).toEqual({ direction: 'down', text: '−5 kg' });
    expect(review('Leg Press', [set(120, 6)], { 'Leg Press': [set(100, 9)] }).progress).toEqual({ direction: 'up', text: '+10%' });
    expect(review('Leg Press', [set(100, 8)], { 'Leg Press': [set(100, 8)] }).progress).toEqual({ direction: 'same', text: 'Same' });
    expect(review('Plank', [set(0, 80)], { Plank: [set(0, 60)] }).progress).toEqual({ direction: 'up', text: '+20 s' });
    expect(review('Pull-ups', [set(0, 18)], { 'Pull-ups': [set(0, 25)] }).progress).toEqual({ direction: 'down', text: '−7 reps' });
  });
  it('goes on counting repetitions in long sets', () => {
    expect(review('Leg Press', [set(60, 25)], { 'Leg Press': [set(60, 18)] }).progress?.text).toBe('+7 reps');
  });
  it('reads added load together with the body, and a typed bodyweight as no load', () => {
    expect(review('Weighted Pull-ups', [set(20, 5)], { 'Pull-ups': [set(0, 5)] }).progress?.text).toBe('+20 kg');
    expect(review('Pull-ups', [set(80, 9)], { 'Pull-ups': [set(0, 8)] }).progress?.text).toBe('+1 rep');
  });
  it('is not claimed without a common measure', () => {
    expect(review('Standing Calf Raise', [set(0, 45)], { 'Standing Calf Raise': [set(90, 12)] }).progress).toBeNull();
    expect(review('Lat Pulldown', [set(0, 12, 'Level 7')], { 'Lat Pulldown': [set(0, 15, 'Level 5')] }).progress).toBeNull();
    expect(review('Dumbbell Bench Press', [set(30, 8)], { 'Barbell Bench Press': [set(60, 8)] })).toMatchObject({ progress: null, last: { kind: 'related' } });
    expect(review('Leg Press', [set(100, 8)])).toMatchObject({ progress: null, last: null, isRecord: false, best: 0 });
    expect(review('Leg Press', [set(100, 0)], { 'Leg Press': some })).toMatchObject({ progress: null, best: -1 });
  });
  it('calls it a record only when it beats every one of at least three sessions', () => {
    const at = (weight: number) => ({ 'Leg Press': [set(weight, 8)] });
    expect(review('Leg Press', [set(110, 8)], at(100), at(105), at(90)).isRecord).toBe(true);
    expect(review('Leg Press', [set(110, 8)], at(100), at(110), at(90)).isRecord).toBe(false);
    expect(review('Leg Press', [set(110, 8)], at(100), at(105)).isRecord).toBe(false);
  });
});

it('adds up the load that was moved, without holds', () => {
  expect(liftedKg([{ name: 'Leg Press', sets: [set(100, 10), set(120, 5)] }, { name: 'Plank', sets: [set(10, 60)] }, { name: 'Dips', sets: [set(0, 20)] }], 70)).toBe(1600);
});

describe('the sum of it', () => {
  const lift = (name: string, now: number) => ({ name, sets: [set(now, 8)] });
  const before = history({ 'Leg Press': [set(100, 8)], 'Leg Extension': [set(40, 8)], 'Barbell Row': [set(60, 8)] }, { 'Leg Press': [set(90, 8)] }, { 'Leg Press': [set(95, 8)] });
  it('counts what went up, stayed and went down', () => {
    expect(summariseLifts(reviewLifts([lift('Leg Press', 110), lift('Leg Extension', 40), lift('Barbell Row', 55), lift('Cable Crunch', 30)], before, 80))).toBe('Since last time: 1 up, 1 the same, 1 down. 1 new best.');
    expect(summariseLifts(reviewLifts([lift('Leg Extension', 45)], before, 80))).toBe('Since last time: 1 up.');
  });
  it('says why there is nothing to count', () => {
    expect(summariseLifts(reviewLifts([lift('Leg Press', 100)], [], 80))).toMatch(/nothing to compare them with yet/);
    expect(summariseLifts(reviewLifts([lift('Leg Press', 0)], before, 80))).toMatch(/Nothing here can be measured/);
  });
  it('writes differences with their unit', () => {
    expect([formatDifference(33, 'Dec 4', 'min'), formatDifference(-425.4, 'Dec 4', 'kg'), formatDifference(0.2, 'Dec 4'), formatDifference(2, 'Dec 4'), formatDifference(-5, 'Dec 4')])
      .toEqual(['33 min more than Dec 4', '425 kg less than Dec 4', 'Same as Dec 4', '2 more than Dec 4', '5 fewer than Dec 4']);
  });
});
