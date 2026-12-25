import { describe, expect, it } from 'vitest';
import { BODY_REGIONS } from './avatar/bodyMesh';
import { assistingMuscles, sessionFill, trainedMuscles } from './sessionMuscles';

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
    expect(assistingMuscles([lift('Leg Press', 0)], [])).toEqual([]);
    expect(sessionFill([], [])).toEqual(BODY_REGIONS.map(() => 0));
  });

  it('are coloured by their sets, and faintly where they only assisted', () => {
    const fill = sessionFill([{ region: 'Lats', sets: 6, exercises: [] }, { region: 'Biceps', sets: 3, exercises: [] }], ['Forearms']);
    const of = (region: (typeof BODY_REGIONS)[number]) => fill[BODY_REGIONS.indexOf(region)];
    expect(of('Lats')).toBe(1);
    expect(of('Biceps')).toBeLessThan(of('Lats'));
    expect(of('Forearms')).toBeLessThan(of('Biceps'));
    expect(of('Forearms')).toBeGreaterThan(0);
    expect(of('Quads')).toBe(0);
  });

  it('list a muscle as assisting only when it got no sets', () => {
    const lifts = [lift('Barbell Bench Press', 3), lift('Tricep Pushdown', 3)];
    const assisting = assistingMuscles(lifts, trainedMuscles(lifts));
    expect(assisting).toContain('Front Delts');
    expect(assisting).not.toContain('Triceps');
  });
});
