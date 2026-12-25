import { describe, expect, it } from 'vitest';
import { compareWorkouts, planTotals, readRepRange, type WorkoutRow } from './plannedSets';

const set = (name: string, target: string | null, weight: string | null, reps: string | null, order = 0, completed = true): WorkoutRow['exercises'][number] =>
  ({ name, target_reps: target, actual_weight: weight, actual_reps: reps, completed, sort_order: order });
const workout = (row: Partial<WorkoutRow>): WorkoutRow =>
  ({ id: 'a', date: '2030-01-01', day_name: 'Legs', is_skipped: false, workout_duration_minutes: 50, completion_percent: null, energy_inputs: null, exercises: [set('Leg Press (Set 1)', '8-12', '100', '10')], ...row });
const sets = (count: number) => Array.from({ length: count }, (_, i) => set(`Leg Press (Set ${i + 1})`, '8-12', '100', '10', i));

describe('planned reps', () => {
  it('are a range; a single number is only the last set repeated', () => {
    expect(readRepRange('8-12')).toEqual({ from: 8, to: 12 });
    expect(readRepRange('8–12/side')).toEqual({ from: 8, to: 12 });
    for (const text of ['12', '60s', 'AMRAP', '', null]) expect(readRepRange(text)).toBeNull();
  });

  it('are compared set by set, under one name for every spelling', () => {
    const [{ lifts, sets: done }] = compareWorkouts([workout({
      exercises: [
        set('Plank (Set 1)', '60s', '', '75s', 4), set('Leg Press (Set 3)', '8-12', '120kg', '6', 2), set('Leg Press (Set 1)', '8-12', '100', '15', 0),
        set('Leg Press (Set 2)', '8-12', '110', '12', 1), set('Leg Press (Set 4)', '6', '90', '9', 3), set('Pull-ups (Set 1)', '6-10', 'BW', '7', 5), set('Hack Squat (Set 1)', '8-12', '', '', 6, false),
      ],
    })]);
    expect(done).toBe(6);
    expect(lifts).toMatchObject([
      { exercise: 'Leg Press', kind: 'weight', planned: { from: 8, to: 12 }, sets: [{ weight: 100, reps: 15, off: 3 }, { weight: 110, reps: 12, off: 0 }, { weight: 120, reps: 6, off: -2 }, { weight: 90, reps: 9, off: null }] },
      { exercise: 'Plank', kind: 'timed', planned: null, sets: [{ weight: 0, reps: 75, off: null }] },
      { exercise: 'Pull-ups', kind: 'reps', planned: { from: 6, to: 10 }, sets: [{ weight: 0, reps: 7, off: 0 }] },
    ]);
  });

  it('tell a set that was added from the planned ones', () => {
    const added = (...targets: (string | null)[]) => compareWorkouts([workout({ exercises: targets.map((target, i) => set(`Leg Press (Set ${i + 1})`, target, '100', '10', i)) })])[0].lifts[0].sets.map(done => done.added);
    expect(added('8-12', '8-12', '10')).toEqual([false, false, true]);
    expect(added('8-12', 'AMRAP', null)).toEqual([false, false, false]);
    expect(added('10', '10')).toEqual([false, false]);
  });
});

describe('planned sets', () => {
  it('count while the two stored figures agree', () => {
    const [kept, corrected, percentOnly, none] = compareWorkouts([
      workout({ exercises: sets(9), completion_percent: 75, energy_inputs: { plannedSets: 12, completedSets: 9 } }),
      workout({ exercises: sets(9), completion_percent: 40, energy_inputs: { plannedSets: 9, completedSets: 9 } }),
      workout({ exercises: sets(9), completion_percent: 100, energy_inputs: { completedSets: 9 } }),
      workout({ exercises: sets(9) }),
    ]);
    expect(kept).toMatchObject({ sets: 9, planned: 12, share: 0.75 });
    expect(corrected).toMatchObject({ sets: 9, planned: null, share: null });
    expect(percentOnly).toMatchObject({ planned: null, share: 1 });
    expect(none).toMatchObject({ planned: null, share: null });
  });

  it('are added up without the workouts that have no plan', () => {
    const totals = planTotals(compareWorkouts([
      workout({ exercises: sets(9), energy_inputs: { plannedSets: 12, completedSets: 9 } }),
      workout({ exercises: sets(4), energy_inputs: { plannedSets: 4, completedSets: 4 } }),
      workout({ exercises: sets(5), completion_percent: 100 }),
      workout({ exercises: [set('Leg Press (Set 1)', null, '100', '20'), set('Hack Squat (Set 1)', '8-12', '90', '15'), set('Hack Squat (Set 2)', '8-12', '90', '7'), set('Hack Squat (Set 3)', '8-12', '90', '5')] }),
      workout({ is_skipped: true, completion_percent: 0 }),
      workout({ exercises: [] }),
    ]));
    expect(totals).toEqual({ workouts: 3, inFull: 2, planned: 16, done: 13, ranged: 21, inRange: 18, over: 1, under: 2 });
    expect(planTotals([])).toEqual({ workouts: 0, inFull: 0, planned: 0, done: 0, ranged: 0, inRange: 0, over: 0, under: 0 });
  });
});
