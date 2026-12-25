import type { Nutrient } from '@/lib/avatar/timeline';
import { normalizeWaterGoalLiters } from '@/lib/bodyScore';

/** Daily targets from the account's settings. Null when a target has not been set. */
export interface Goals {
  calories: number | null;
  nutrients: Record<Nutrient, number | null>;
  waterLitres: number | null;
  sleepHours: number | null;
  workoutsPerWeek: number | null;
}

/** Nutrients whose goal is an upper limit; the others are amounts to reach. */
export const LIMITS: ReadonlySet<Nutrient> = new Set<Nutrient>(['sugar', 'sodium', 'caffeine']);

export function readGoals(preferences: object | null | undefined): Goals {
  const stored = (preferences ?? {}) as Record<string, unknown>;
  const goal = (key: string) => (Number(stored[key]) > 0 ? Number(stored[key]) : null);
  const water = goal('daily_water_goal');
  return {
    calories: goal('daily_calorie_goal'),
    nutrients: {
      protein: goal('daily_protein_goal'), carbs: goal('daily_carbs_goal'), fat: goal('daily_fat_goal'), fibre: goal('daily_fiber_goal'),
      sugar: goal('daily_sugar_goal'), sodium: goal('daily_sodium_goal'), potassium: goal('daily_potassium_goal'), caffeine: goal('daily_caffeine_goal'),
    },
    waterLitres: water && normalizeWaterGoalLiters(water),
    sleepHours: goal('sleep_goal'),
    workoutsPerWeek: goal('weekly_workout_goal'),
  };
}
