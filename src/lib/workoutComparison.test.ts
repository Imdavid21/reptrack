import { describe, expect, it } from 'vitest';
import { matchWorkoutExercises } from './workoutComparison';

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