import { describe, expect, it } from 'vitest';
import { goalRunway, mealSuggestions, plateLoad, progressionAutopilot, sessionQuality, simulateCut, decidingSet, warmupAutopilot } from './engine';

describe('advanced engine', () => {
  it('calculates plates for any historical or live load', () => {
    expect(plateLoad(100, 20).perSide).toEqual([25, 15]);
    expect(plateLoad(103, 20).loadedKg).toBe(102.5);
    expect(plateLoad(103, 20).deltaKg).toBe(0.5);
  });

  it('returns a warm-up ramp below the working load', () => {
    const ramp = warmupAutopilot(100, 8);
    expect(ramp.map(item => item.weight)).toEqual([40, 60, 80]);
    expect(ramp.every(item => item.weight < 100)).toBe(true);
  });

  describe('progression', () => {
    /** One session a week, one set each. */
    const read = (exercise: string, sets: [weight: number, reps: number][]) => progressionAutopilot(sets.map(([weight, reps], week) => ({ exercise, date: `2030-01-${String(1 + week * 7).padStart(2, '0')}`, weight, reps })))[0];

    it('compares the last sessions with the ones before them', () => {
      expect(read('Test Press', [[100, 8], [100, 10], [110, 8], [110, 10]])).toMatchObject({ state: 'progressing', changePct: 10, sessions: 4, latestWeight: 110, latestReps: 10 });
      expect(read('Test Press', [[110, 10], [110, 8], [100, 8], [100, 8]]).state).toBe('regressed');
    });

    it('does not call one tired day a step back', () => {
      expect(read('Test Press', [[100, 8], [100, 9], [100, 9], [100, 6]]).state).toBe('stable');
    });

    it('says nothing after three sessions', () => {
      expect(read('Test Press', [[100, 8], [110, 8], [120, 8]])).toMatchObject({ state: 'learning', changePct: null });
    });

    it('takes the next weight from the rule of the app and the rep range of the rotation', () => {
      expect(read('Overhead Press', [[36, 8]]).nextWeight).toBe(38.5);
      expect(read('Dumbbell Bench Press', [[24, 9]]).nextWeight).toBe(24);
      expect(read('Romanian Deadlift', [[84, 10]]).nextWeight).toBe(89);
    });

    it('lists the lifts trained most first', () => {
      const day = (exercise: string, date: string) => ({ exercise, date, weight: 50, reps: 8 });
      const order = progressionAutopilot([day('Test Row', '2030-01-01'), day('Test Press', '2030-01-01'), day('Test Press', '2030-01-08')]).map(item => item.exercise);
      expect(order).toEqual(['Test Press', 'Test Row']);
    });
  });

  it('bases the next weight on the heaviest set within the rep range', () => {
    const warmUp = { weight: 44, reps: 15 }, working = { weight: 64, reps: 9 }, tooHeavy = { weight: 74, reps: 4 };
    expect(decidingSet([warmUp, working, { weight: 64, reps: 8 }, tooHeavy], 8)).toBe(working);
    expect(decidingSet([tooHeavy, { weight: 69, reps: 6 }], 8)).toEqual({ weight: 69, reps: 6 });
    expect(decidingSet([], 8)).toBeUndefined();
  });

  it('does not invent an ETA without enough directional evidence', () => {
    expect(goalRunway([{ date: '2026-08-20', bodyweight: 72 }], 68).weeks).toBeNull();
  });

  it('derives frequent foods from logs', () => {
    const suggestions = mealSuggestions([
      { food_name: 'Greek yogurt', meal_type: 'breakfast', calories: 100, protein: 11, date: '2026-08-01' },
      { food_name: 'Greek yogurt', meal_type: 'breakfast', calories: 110, protein: 11, date: '2026-08-02' },
      { food_name: 'Banana', meal_type: 'breakfast', calories: 90, protein: 1, date: '2026-08-02' },
    ], 'breakfast');
    expect(suggestions[0]).toMatchObject({ label: 'Greek yogurt', count: 2, calories: 105, protein: 11 });
  });

  it('describes session quality with facts rather than a score', () => {
    expect(sessionQuality({ completedSets: 18, plannedSets: 20, progressionWins: 2, regressions: 0 })).toMatchObject({ completion: 90, flags: ['plan hit', '2 progression'], review: false });
  });

  it('simulates a cut from explicit assumptions', () => {
    const result = simulateCut({ currentWeight: 72, targetWeight: 68, dailyDeficit: 500, maintenance: 2200 });
    expect(result.calories).toBe(1700);
    expect(result.weeklyRate).toBeLessThan(0);
    expect(result.weeks).toBeGreaterThan(0);
  });
});
