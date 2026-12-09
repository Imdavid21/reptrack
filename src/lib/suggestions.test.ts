import { describe, expect, it } from 'vitest';
import { activityOptions, buildSuggestions, mealSlotForHour, rankFoods, type FoodOption, type SuggestionInput } from './suggestions';

const foods: FoodOption[] = [
  { label: 'Greek yogurt', calories: 150, protein: 20, count: 8 },
  { label: 'Rice bowl', calories: 700, protein: 25, count: 20 },
  { label: 'Chicken breast', calories: 280, protein: 52, count: 5 },
  { label: 'Tiny', calories: 10, protein: 0, count: 50 },
];
const base: SuggestionInput = { hasProfileInputs: true, calorieTarget: 2200, proteinTarget: 150, foodIntake: 1700, proteinEaten: 90, weightKg: 75, confidence: 'high', foods };

describe('suggestions', () => {
  it('hides when profile is incomplete', () => {
    expect(buildSuggestions({ ...base, hasProfileInputs: false }).status).toBe('unavailable');
  });
  it('suggests foods that fit and favours protein density', () => {
    const result = buildSuggestions(base);
    expect(result.status).toBe('eat');
    expect(result.kcalLeft).toBe(500);
    expect(result.proteinLeft).toBe(60);
    expect(result.foods.map(f => f.label)).not.toContain('Rice bowl');
    expect(result.foods.map(f => f.label)).not.toContain('Tiny');
    expect(result.foods[0].label).toBe('Chicken breast');
  });
  it('is on track within the band', () => {
    expect(buildSuggestions({ ...base, foodIntake: 2150, proteinEaten: 145 }).status).toBe('on_track');
  });
  it('offers optional capped activity when over, without earn-back framing', () => {
    const result = buildSuggestions({ ...base, foodIntake: 3400 });
    expect(result.status).toBe('over');
    expect(result.kcalOver).toBe(1200);
    expect(result.activities.every(a => a.minutes <= 60)).toBe(true);
    expect(result.note).toMatch(/optional/i);
    expect(result.note).not.toMatch(/earn/i);
  });
  it('offers a light optional activity even when there is plenty left to eat', () => {
    const result = buildSuggestions({ ...base, foodIntake: 0, proteinEaten: 0 });
    expect(result.status).toBe('eat');
    expect(result.activities.length).toBeGreaterThan(0);
    expect(result.activities.every(a => a.minutes <= 60 && a.kcal > 0)).toBe(true);
    expect(result.activityNote).toMatch(/optional/i);
  });
  it('never targets below the floor', () => {
    const result = buildSuggestions({ ...base, calorieTarget: 600, foodIntake: 0 });
    expect(result.kcalLeft).toBe(1000);
  });
  it('uses personal pace when given', () => {
    const slow = activityOptions(200, 75, { walking: { minPerKm: 15, personal: true } }).find(a => a.kind === 'walking')!;
    const fast = activityOptions(200, 75, { walking: { minPerKm: 10, personal: true } }).find(a => a.kind === 'walking')!;
    expect(slow.personalPace).toBe(true);
    expect(slow.minutes).toBeGreaterThanOrEqual(fast.minutes);
  });
  it('returns nothing when no kcal needed or weight invalid', () => {
    expect(activityOptions(0, 75)).toEqual([]);
    expect(activityOptions(100, 0)).toEqual([]);
    expect(rankFoods(foods, 0, 10)).toEqual([]);
  });
  it('maps hour to meal slot', () => {
    expect([8, 12, 18, 22].map(mealSlotForHour)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
  });
});

describe('exercise-aware budget', () => {
  it('explains that exercise counts toward the deficit target', () => {
    const result = buildSuggestions({ ...base, calorieTarget: 1884, foodIntake: 1351, proteinEaten: 140, activityKcal: 933, deficitTarget: 1000 });
    expect(result.kcalLeft).toBe(533);
    expect(result.note).toMatch(/933 kcal of exercise/);
    expect(result.note).toMatch(/1000 kcal deficit/);
  });
});
