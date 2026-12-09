import { describe, expect, it } from 'vitest';
import { baselineFor, epley, floorLoad, loadForReps, milestoneTarget, parseRepRange, rirNumber, weeklySets, type HistorySet } from './programmeDetail';
import { PPL_PROGRAM } from './adaptivePpl';

const find = (session: 'boxer_push' | 'boxer_pull' | 'boxer_legs', name: string) => PPL_PROGRAM[session].exercises.find(x => x.name === name)!;
const set = (name: string, weight: number, reps: number, date = '2026-12-01'): HistorySet => ({ name, weight, reps, date });
const today = '2026-12-07';

describe('programme detail', () => {
  it('parses rep ranges and ignores timed work', () => {
    expect(parseRepRange('5-8')).toEqual({ min: 5, max: 8 });
    expect(parseRepRange('8-12/side')).toEqual({ min: 8, max: 12 });
    expect(parseRepRange('30-45 sec/side')).toBeNull();
    expect(rirNumber('1-2')).toBe(2);
    expect(rirNumber(undefined)).toBe(2);
  });
  it('sizes a barbell load from recent history without overreaching', () => {
    const result = baselineFor(find('boxer_pull', 'Barbell Row'), [set('Barbell Row (Set 1)', 70, 8), set('Barbell Row (Set 2)', 60, 10)], 70, today);
    expect(result.basis).toBe('history');
    expect(result.startKg).toBe(62.5);
    expect(result.last).toEqual({ weight: 70, reps: 8, date: '2026-12-01' });
  });
  it('sizes dumbbells in 1 kg steps', () => {
    const result = baselineFor(find('boxer_push', 'Incline Dumbbell Press'), [set('Incline Dumbbell Press', 30, 12)], 70, today);
    expect(result.startKg).toBe(31);
  });
  it('moves bodyweight pull-up reps onto a conservative belt load', () => {
    const result = baselineFor(find('boxer_pull', 'Weighted Pull-ups'), [set('Pull-ups (Set 1)', 0, 15), set('Pull-ups (Set 2)', 0, 12)], 70, today);
    expect(result.basis).toBe('bodyweight');
    expect(result.startKg).toBeGreaterThan(0);
    expect(result.startKg).toBeLessThanOrEqual(10);
  });
  it('needs a bodyweight to size belt load and says so', () => {
    const result = baselineFor(find('boxer_pull', 'Weighted Pull-ups'), [set('Pull-ups', 0, 12)], null, today);
    expect(result.startKg).toBeNull();
    expect(result.note).toMatch(/bodyweight/i);
  });
  it('flags exercises with no history instead of inventing a load', () => {
    const result = baselineFor(find('boxer_legs', 'Side Plank' as never) ?? { name: 'Cable Pullover', phase: 'accessory', sets: 2, reps: '10-12' }, [], 70, today);
    expect(result.startKg).toBeNull();
    expect(result.basis).toBe('none');
  });
  it('treats old history as stale but still usable', () => {
    const result = baselineFor(find('boxer_push', 'Overhead Press'), [set('Barbell Overhead Press', 30, 12, '2026-07-16')], 70, today);
    expect(result.startKg).not.toBeNull();
    expect(result.note).toMatch(/older data/i);
  });
  it('rounds down and keeps math consistent', () => {
    expect(floorLoad(63.9, 'Barbell Row')).toBe(62.5);
    expect(floorLoad(31.9, 'Incline Dumbbell Press')).toBe(31);
    expect(loadForReps(epley(100, 5), 5, 0)).toBeCloseTo(100, 5);
  });
  it('makes the upper body the priority across the week', () => {
    const sets = weeklySets();
    const upper = (sets['Chest'] ?? 0) + (sets['Back'] ?? 0) + (sets['Shoulders'] ?? 0) + (sets['Biceps'] ?? 0) + (sets['Triceps'] ?? 0);
    const lower = (sets['Quads'] ?? 0) + (sets['Hamstrings & glutes'] ?? 0) + (sets['Calves'] ?? 0);
    expect(upper).toBeGreaterThanOrEqual(lower * 3);
    expect(sets['Shoulders']).toBeGreaterThanOrEqual(sets['Chest'] ?? 0);
    expect(sets['Core & obliques']).toBeGreaterThanOrEqual(8);
  });
  it('sets modest, whole-step milestone targets', () => {
    expect(milestoneTarget(null, 'Barbell Row')).toBeNull();
    expect(milestoneTarget(62.5, 'Barbell Row')).toBe(70);
    expect(milestoneTarget(0, 'Weighted Dips')).toBe(2.5);
  });
});

describe('programme data quality', () => {
  it('has no Other bucket in weekly sets', () => {
    expect(Object.keys(weeklySets())).not.toContain('Other');
  });
  it('repeats the latest heavy-enough load for high-rep isolation work', () => {
    const ex = { name: 'Lateral Raises', phase: 'specialization', sets: 2, reps: '15-25', rir: '1-2' } as never;
    const history: HistorySet[] = [
      { name: 'Lateral Raises', date: '2026-11-20', weight: 8, reps: 20 },
      { name: 'Lateral Raises', date: '2026-12-01', weight: 7, reps: 18 },
      { name: 'Lateral Raises', date: '2026-12-01', weight: 4, reps: 8 },
    ];
    expect(baselineFor(ex, history, 70, '2026-12-07').startKg).toBe(7);
  });
  it('uses a 1 kg step for lateral raises', () => {
    expect(floorLoad(7.4, 'Lateral Raises')).toBe(7);
  });
});

import { sessionExerciseType } from './exerciseLibrary';
describe('logger input type for programmed exercises', () => {
  it('gives added-load moves a +kg field', () => {
    expect(sessionExerciseType('Weighted Pull-ups')).toBe('weighted_bw');
    expect(sessionExerciseType('Weighted Dips')).toBe('weighted_bw');
  });
  it('keeps plain bodyweight and assisted moves correct', () => {
    expect(sessionExerciseType('Pull-ups')).toBe('bodyweight');
    expect(sessionExerciseType('Dips')).toBe('bodyweight');
    expect(sessionExerciseType('Hanging Leg Raise')).toBe('bodyweight');
    expect(sessionExerciseType('Assisted Pull-ups')).toBe('weighted');
    expect(sessionExerciseType('Machine Dip')).toBe('weighted');
  });
  it('leaves loaded lifts weighted', () => {
    expect(sessionExerciseType('Barbell Row')).toBe('weighted');
    expect(sessionExerciseType('Leg Press')).toBe('weighted');
  });
});

import { getExerciseType } from './exerciseLibrary';
describe('holds are logged in seconds', () => {
  it('treats planks, hangs and sits as timed, including spelling variants', () => {
    for (const name of ['Plank', 'Side Plank', 'Plank (reps are seconds)', 'Dead Hangs', 'Dead Hang', 'Wall Sit', 'L-Sit', 'Hollow Body Hold']) {
      expect(getExerciseType(name)).toBe('timed');
      expect(sessionExerciseType(name)).toBe('timed');
    }
  });
  it('does not turn rep-based lifts into timed ones', () => {
    for (const name of ['Hanging Leg Raise', 'Hanging Knee Raises', 'Pull-ups', 'Weighted Pull-ups', 'Barbell Row', 'Farmer Carries']) {
      expect(getExerciseType(name)).not.toBe('timed');
    }
  });
});
