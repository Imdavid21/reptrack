import { describe, expect, it } from 'vitest';
import { PPL_PROGRAM, PPL_SEQUENCE } from '@/lib/adaptivePpl';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { getBodyPart } from '@/lib/exerciseClassification';
import { countSets, FOCUS_MUSCLES, minutesPerSet, nextWorkout, planOfLength, planSession, setsFor, shortenPlan, toggleFocus, volumeOf, VOLUMES, workingExercises } from './nextWorkout';

const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
type Sets = [day: number, exercise: string, ...sets: [weight: number, reps: number][]][];
const train = (sessions: Sets) => buildBodyTimeline({
  today: date(60), metrics: [{ date: date(0), bodyweight: 80, sleepHours: null, extras: 0 }], checkins: [], workouts: [], activities: [], meals: [], water: [],
  sets: sessions.flatMap(([day, exercise, ...sets]) => sets.map(([weight, reps]) => ({ date: date(day), exercise, weight, reps }))),
}) as BodyTimeline;

const NORMAL = { specializationMuscles: [], sessionVolumeModifier: 1 };
const lift = (key: keyof typeof PPL_PROGRAM, name: string, sessions: Sets) => {
  const found = nextWorkout(train(sessions), key, NORMAL).lifts.find(item => item.name === name);
  return found && { goal: found.goal, sets: found.sets, reason: found.reason };
};

describe('what to go for next', () => {
  it('adds weight after the top of the rep range and keeps it until then', () => {
    expect(lift('boxer_upper', 'T-Bar Row', [[50, 'T-Bar Row', [44, 15], [64, 12]]])).toEqual({ goal: '66.5 kg', sets: '2 × 8–12', reason: '12 reps on Feb 20, add 2.5 kg' });
    expect(lift('boxer_upper', 'T-Bar Row', [[50, 'T-Bar Row', [44, 15], [64, 11]]])).toMatchObject({ goal: '64 kg', reason: '11 reps on Feb 20, aim for 12' });
    expect(lift('boxer_legs', 'Romanian Deadlift', [[50, 'Romanian Deadlift', [84, 10]]])).toMatchObject({ goal: '89 kg', reason: '10 reps on Feb 20, add 5 kg' });
  });

  it('goes by the last session only, and by its heaviest set within the range', () => {
    expect(lift('boxer_upper', 'T-Bar Row', [[40, 'T-Bar Row', [94, 12]], [50, 'T-Bar Row', [74, 5], [64, 9], [54, 14]]])).toMatchObject({ goal: '64 kg', reason: '9 reps on Feb 20, aim for 12' });
  });

  it('asks for the bottom of the range first when no set reached it', () => {
    expect(lift('boxer_upper', 'T-Bar Row', [[50, 'T-Bar Row', [74, 5], [74, 6]]])).toMatchObject({ goal: '74 kg', reason: '6 reps on Feb 20, aim for at least 8' });
  });

  it('skips a session that was logged without its weight', () => {
    expect(lift('boxer_upper', 'Standing Calf Raise', [[40, 'Standing Calf Raise', [84, 12]], [50, 'Standing Calf Raise', [0, 41]]])).toMatchObject({ goal: '84 kg', reason: '12 reps on Feb 10, aim for 15' });
  });

  it('adds the first weight to a bodyweight lift once every set is past the range', () => {
    expect(lift('boxer_pull', 'Weighted Pull-ups', [[50, 'Weighted Pull-ups', [0, 13], [0, 9]]])).toEqual({ goal: '+2.5 kg', sets: '4 × 5–8', reason: '13 reps without weight on Feb 20' });
    expect(lift('boxer_pull', 'Weighted Pull-ups', [[50, 'Weighted Pull-ups', [0, 9], [0, 7]]])).toMatchObject({ goal: '10 reps', sets: '4 sets', reason: '9 reps on Feb 20, one more' });
    expect(lift('boxer_pull', 'Weighted Pull-ups', [[50, 'Weighted Pull-ups', [10, 8]]])).toMatchObject({ goal: '+12.5 kg' });
  });

  it('counts reps and seconds where there is no weight', () => {
    expect(lift('boxer_legs', 'Hanging Leg Raise', [[50, 'Hanging Leg Raise', [0, 14], [0, 11]]])).toEqual({ goal: '15 reps', sets: '3 sets', reason: '14 reps on Feb 20, one more' });
    expect(lift('boxer_legs', 'Hanging Leg Raise', [[50, 'Hanging Leg Raise', [0, 4]]])).toMatchObject({ goal: '10 reps', reason: '4 reps on Feb 20, aim for 10' });
    expect(lift('boxer_legs', 'Side Plank', [[50, 'Side Plank', [0, 31], [0, 41]]])).toEqual({ goal: '46 s', sets: '2 sets a side', reason: '41 s on Feb 20, hold 5 s longer' });
  });

  it('promises no weight for a lift that was never done', () => {
    expect(lift('boxer_legs', 'Side Plank', [[50, 'Leg Press', [100, 10]]])).toEqual({ goal: null, sets: '2 × 30–45 s a side', reason: 'First time, start easy' });
  });

  it('gives the weight to warm up for, and none where the goal is something else', () => {
    const loadOf = (key: keyof typeof PPL_PROGRAM, name: string, sessions: Sets) => nextWorkout(train(sessions), key, NORMAL).lifts.find(item => item.name === name)?.load;
    expect(loadOf('boxer_upper', 'T-Bar Row', [[50, 'T-Bar Row', [64, 12]]])).toBe(66.5);
    expect(loadOf('boxer_pull', 'Weighted Pull-ups', [[50, 'Weighted Pull-ups', [10, 8]]])).toBe(12.5);
    expect(loadOf('boxer_legs', 'Side Plank', [[50, 'Side Plank', [0, 41]]])).toBe(0);
    expect(loadOf('boxer_legs', 'Leg Press', [])).toBe(0);
  });

  it('looks past a day without lifting', () => {
    expect(nextWorkout(train([]), 'recovery', NORMAL)).toMatchObject({ name: PPL_PROGRAM.boxer_push.name, after: PPL_PROGRAM.recovery.name });
    expect(nextWorkout(train([]), 'boxer_push', NORMAL).after).toBeNull();
  });
});

describe('the settings', () => {
  const rotation = PPL_SEQUENCE.filter(key => key !== 'recovery').flatMap(workingExercises);

  it('change what the page says they change, for every exercise of the rotation', () => {
    const [fewer, , more] = VOLUMES;
    for (const exercise of rotation) {
      const step = exercise.sets >= 3 ? 1 : 0;
      expect(setsFor(exercise, { ...NORMAL, sessionVolumeModifier: fewer.modifier }), exercise.name).toBe(exercise.sets - step);
      expect(setsFor(exercise, { ...NORMAL, sessionVolumeModifier: more.modifier }), exercise.name).toBe(exercise.sets + step);
      expect(setsFor(exercise, { ...NORMAL, specializationMuscles: [getBodyPart(exercise.name).toLowerCase()] }), exercise.name).toBe(exercise.sets + 1);
    }
  });

  it('offer exactly the muscles the rotation trains', () => {
    expect([...new Set(rotation.map(exercise => getBodyPart(exercise.name)))].sort()).toEqual([...FOCUS_MUSCLES].sort());
  });

  it('add up to the sets of the workout', () => {
    const plan = nextWorkout(train([]), 'boxer_upper', { specializationMuscles: ['Chest'], sessionVolumeModifier: 1 });
    expect(plan.sets - plan.programmeSets).toBe(workingExercises('boxer_upper').filter(exercise => getBodyPart(exercise.name) === 'Chest').length);
  });

  it('show a saved change that is too small to take effect as no change', () => {
    expect([0.5, 0.8, 0.9, 1, 1.1, 1.2, 1.5].map(volumeOf)).toEqual(['fewer', 'fewer', 'normal', 'normal', 'normal', 'more', 'more']);
  });

  it('replace the first focus muscle when a fifth is chosen', () => {
    expect(toggleFocus(['Chest', 'Back', 'Core', 'Quads'], 'Biceps')).toEqual(['Back', 'Core', 'Quads', 'Biceps']);
    expect(toggleFocus(['Chest', 'Back'], 'Chest')).toEqual(['Back']);
  });
});

describe('the length of a workout', () => {
  const sessions = PPL_SEQUENCE.filter(key => key !== 'recovery');
  const setsOf = (plan: { sets: number }[]) => plan.map(item => item.sets);

  it('fits the time at the pace of the person, main lifts first', () => {
    const plan = planSession('boxer_upper', NORMAL);
    expect(setsOf(plan)).toEqual([3, 3, 2, 2, 2, 4, 3]);
    expect(setsOf(planOfLength(plan, '60', 5))).toEqual([3, 3, 2, 1, 1, 1, 1]);
    expect(setsOf(planOfLength(plan, '45', 5))).toEqual([2, 2, 2, 1, 1, 1]);
    expect(setsOf(planOfLength(plan, '30', 5))).toEqual([2, 2, 2]);
    expect(planOfLength(plan, 'full', 5)).toBe(plan);
    expect(setsOf(planOfLength(plan, 'extra', 5))).toEqual([4, 4, 3, 3, 3, 5, 4]);
  });

  it('never goes over the time, and always leaves something to do', () => {
    for (const key of sessions) {
      const plan = planSession(key, NORMAL);
      for (let most = 0; most <= countSets(plan) + 1; most++) {
        const short = shortenPlan(plan, most);
        expect(short.length).toBeGreaterThan(0);
        expect(short.map(item => item.exercise)).toEqual(plan.slice(0, short.length).map(item => item.exercise));
        if (short.length > 1) expect(countSets(short)).toBeLessThanOrEqual(most);
        if (most >= countSets(plan)) expect(short).toEqual(plan);
      }
    }
  });

  it('takes the pace from workouts that have a time', () => {
    const log = (minutes: number[]) => buildBodyTimeline({
      today: date(60), metrics: [], checkins: [], activities: [], meals: [], water: [],
      workouts: minutes.map((value, i) => ({ date: date(i), minutes: value, rated: false })),
      sets: minutes.flatMap((_, i) => Array.from({ length: 10 }, () => ({ date: date(i), exercise: 'Leg Press', weight: 100, reps: 10 }))),
    }) as BodyTimeline;
    expect(minutesPerSet(log([40, 50, 90]))).toBe(5);
    expect(minutesPerSet(log([40, 0, 50, 0, 90, 0]))).toBe(5);
    expect(minutesPerSet(log([40, 0, 50]))).toBeNull();
  });
});
