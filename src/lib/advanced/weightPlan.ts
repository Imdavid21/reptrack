/** Where a daily deficit leads. */
import { KCAL_PER_KG_BODY_MASS } from '@/lib/energyEngineV3';
import { MIN_DAILY_KCAL } from '@/lib/suggestions';
import { simulateCut } from './engine';

export interface WeightPlan {
  /** Kilocalories to eat on a day without exercise. */
  calories: number;
  /** Kilocalories a day that can be saved while eating no less than the app ever plans. At most the deficit asked for. */
  deficit: number;
  kgPerWeek: number;
  /** Null when there is nothing to lose, or no deficit to lose it with. */
  weeks: number | null;
}

/** `burned` is what the body uses on a day without exercise. */
export function weightPlan({ current, goal, deficit, burned }: { current: number; goal: number; deficit: number; burned: number }): WeightPlan {
  const possible = Math.max(0, Math.min(deficit, burned - MIN_DAILY_KCAL));
  const cut = simulateCut({ currentWeight: current, targetWeight: goal, dailyDeficit: possible, maintenance: burned });
  return { calories: cut.calories, deficit: possible, kgPerWeek: Math.abs(cut.weeklyRate), weeks: goal < current ? cut.weeks : null };
}

/** The daily deficit behind a change in weight. Negative for a gain. */
export const deficitBehind = (kgPerWeek: number) => -kgPerWeek * KCAL_PER_KG_BODY_MASS / 7;

/** The lightest weight that does not count as underweight for a height: a body mass index of 18.5. */
export const lightestHealthy = (heightCm: number) => 18.5 * (heightCm / 100) ** 2;

/** Losing more than this part of the body weight a week tends to cost muscle. */
export const FASTEST_LOSS = 0.01;
