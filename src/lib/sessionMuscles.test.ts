import { describe, expect, it } from 'vitest';
import { BODY_REGIONS } from './avatar/bodyMesh';
import { sessionInk, trainedMuscles } from './sessionMuscles';

const lift = (name: string, sets: number) => ({ name, sets: Array(sets).fill(null) });

describe('muscles of a workout', () => {
  it('count every set once, over all the muscles it is split between', () => {
    const muscles = trainedMuscles([lift('Lat Pulldown', 4), lift('Dumbbell Curl', 3), lift('Leg Extension', 2)]);
    expect(muscles.reduce((sum, muscle) => sum + muscle.sets, 0)).toBeCloseTo(9);
    expect(muscles.map(muscle => muscle.sets)).toEqual(muscles.map(muscle => muscle.sets).sort((a, b) => b - a));
  });

  it('name the exercise that gave a muscle the most first', () => {
    const quads = trainedMuscles([lift('Leg Extension', 1), lift('Sissy Squat', 0), lift('Leg Press', 5)]).find(muscle => muscle.region === 'Quads');
    expect(quads?.exercises).toEqual(['Leg Press', 'Leg Extension']);
  });

  it('are none without sets', () => {
    expect(trainedMuscles([lift('Leg Press', 0)])).toEqual([]);
    expect(sessionInk([])).toEqual(BODY_REGIONS.map(() => 0));
  });

  it('are drawn against the one with the most sets', () => {
    const ink = sessionInk([{ region: 'Lats', sets: 6, exercises: [] }, { region: 'Biceps', sets: 3, exercises: [] }]);
    expect([ink[BODY_REGIONS.indexOf('Lats')], ink[BODY_REGIONS.indexOf('Biceps')], ink[BODY_REGIONS.indexOf('Quads')]]).toEqual([1, 0.5, 0]);
  });
});
