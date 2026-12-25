import { describe, expect, it } from 'vitest';
import { closestEarlierWorkout, matchWorkoutExercises, type EarlierWorkout } from './workoutComparison';

describe('workout exercise mapping', () => {
  it('connects aliases and set suffixes to the same previous lift', () => {
    const [match] = matchWorkoutExercises({ 'OHP (Set 1)': [1] }, { 'Overhead Press': [2] });
    expect(match?.kind).toBe('same');
    expect(match?.previous).toEqual([2]);
  });
  it('reserves exact lifts before pairing related swaps', () => {
    const matches = matchWorkoutExercises({ 'Seated Cable Row': [1], 'Barbell Row': [2] }, { 'Barbell Row': [3] });
    expect(matches[0]?.previousName).toBeNull();
    expect(matches[1]?.previousName).toBe('Barbell Row');
  });
  it('maps comparable pulldown variations', () => {
    const [match] = matchWorkoutExercises({ 'Close Grip Lat Pulldown': [1] }, { 'Lat Pulldown': [2] });
    expect(match?.kind).toBe('comparable');
  });
  it('marks different loading systems as context rather than direct progression', () => {
    const [match] = matchWorkoutExercises({ 'Dumbbell Bench Press': [1] }, { 'Barbell Bench Press': [2] });
    expect(match?.kind).toBe('related');
  });
  it('leaves unrelated exercises unmatched', () => {
    const [match] = matchWorkoutExercises({ 'Cable Crunch': [1] }, { 'Barbell Row': [2] });
    expect(match?.kind).toBe('new');
  });
});

describe('the earlier workout to compare with', () => {
  const workout = (id: string, day: number, dayName: string, exercises: string[]): EarlierWorkout =>
    ({ id, dayName, exercises, completedAt: `2024-03-${String(day).padStart(2, '0')}T10:00:00Z` });
  const today = workout('today', 20, 'Evening session', ['Bench Press (Set 1)', 'Bench Press (Set 2)', 'Lateral Raises (Set 1)']);

  it('finds one with the same lifts under another name', () => {
    expect(closestEarlierWorkout(today, [today, workout('a', 3, 'Push', ['Lateral Raises (Set 1)', 'Bench Press (Set 1)']), workout('b', 18, 'Legs', ['Leg Press (Set 1)'])])).toBe('a');
  });
  it('prefers more lifts in common, then the same name, then the most recent', () => {
    const one = workout('one', 18, 'Push', ['Bench Press']);
    const both = workout('both', 2, 'Push', ['Bench Press', 'Lateral Raises']);
    const named = workout('named', 1, 'evening session ', ['Bench Press', 'Lateral Raises']);
    const later = workout('later', 4, 'Push', ['Bench Press', 'Lateral Raises']);
    expect(closestEarlierWorkout(today, [one, both])).toBe('both');
    expect(closestEarlierWorkout(today, [one, both, later])).toBe('later');
    expect(closestEarlierWorkout(today, [later, both, named])).toBe('named');
  });
  it('ignores later workouts and has no answer when nothing is shared', () => {
    expect(closestEarlierWorkout(today, [workout('next', 21, 'Push', ['Bench Press'])])).toBeNull();
    expect(closestEarlierWorkout(today, [workout('legs', 5, 'Legs', ['Leg Press'])])).toBeNull();
    expect(closestEarlierWorkout(today, [])).toBeNull();
  });
});
