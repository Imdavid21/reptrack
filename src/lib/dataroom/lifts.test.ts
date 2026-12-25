import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { findLift, formatHold, formatSet, liftChange, liftSessions, SCORES } from './lifts';

const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const train = (sets: { day: number; exercise: string; weight: number; reps: number; workoutId?: string }[]) => buildBodyTimeline({
  today: date(90), metrics: [{ date: date(0), bodyweight: 80, sleepHours: null, extras: 0 }], checkins: [], workouts: [], activities: [], meals: [], water: [],
  sets: sets.map(({ day, ...set }) => ({ ...set, date: date(day) })),
}) as BodyTimeline;

describe('a set', () => {
  it('is written the way it was lifted', () => {
    expect(formatSet('weight', { weight: 62.5, reps: 8 })).toBe('62.5 kg × 8');
    expect(formatSet('added', { weight: 10, reps: 6 })).toBe('+10 kg × 6');
    expect(formatSet('reps', { weight: 0, reps: 12 })).toBe('12 reps');
    expect(formatSet('weight', { weight: 0, reps: 1 })).toBe('1 rep');
    expect(formatSet('assisted', { weight: 20, reps: 8 })).toBe('8 reps, 20 kg help');
    expect(formatSet('timed', { weight: 0, reps: 90 })).toBe('1 min 30 s');
    expect(formatHold(60)).toBe('1 min');
  });

  it('does not show a typed bodyweight as added load', () => {
    const lift = findLift(train([{ day: 0, exercise: 'Pull-ups', weight: 80, reps: 8 }]), 'Pull-ups');
    expect(lift && formatSet(lift.kind, lift.sets[0])).toBe('8 reps');
  });
});

describe('sessions', () => {
  it('are judged by load, reps or time, whichever the lift is about', () => {
    const timeline = train([
      { day: 0, exercise: 'Barbell Row', weight: 60, reps: 8, workoutId: 'a' }, { day: 0, exercise: 'Barbell Row', weight: 50, reps: 12, workoutId: 'a' },
      { day: 0, exercise: 'Pull-ups', weight: 0, reps: 7 }, { day: 0, exercise: 'Pull-ups', weight: 0, reps: 9 },
      { day: 0, exercise: 'Plank', weight: 0, reps: 45 }, { day: 0, exercise: 'Plank', weight: 0, reps: 70 },
      { day: 2, exercise: 'Barbell Row', weight: 0, reps: 10 },
    ]);
    const [row, unloaded] = liftSessions(findLift(timeline, 'barbell row')!);
    expect(row).toMatchObject({ day: 0, workoutId: 'a', best: { weight: 60, reps: 8 } });
    expect(row.sets).toHaveLength(2);
    expect(row.score).toBeCloseTo(76.6, 1);
    expect(unloaded).toMatchObject({ day: 2, score: null, best: { reps: 10 } });
    expect(liftSessions(findLift(timeline, 'Pull-ups')!)[0]).toMatchObject({ score: 9, best: { reps: 9 } });
    const plank = findLift(timeline, 'Plank')!;
    expect(SCORES[plank.kind].format(liftSessions(plank)[0].score!)).toBe('1 min 10 s');
  });

  it('are compared by the best of the first and last few, so one bad day does not decide', () => {
    const sessions = (loads: number[]) => liftSessions(findLift(train(loads.map((weight, i) => ({ day: i * 3, exercise: 'Barbell Row', weight, reps: 5 }))), 'Barbell Row')!);
    const all = { from: 0, to: 90 };
    expect(liftChange(sessions([50, 48, 50, 55, 60, 45]), all)).toBeCloseTo(0.2);
    expect(liftChange(sessions([50, 50, 60]), all)).toBeNull();
    expect(liftChange(sessions([20, 50, 50, 60, 60]), { from: 3, to: 90 })).toBeCloseTo(0.2);
  });
});
