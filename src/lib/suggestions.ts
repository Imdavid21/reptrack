import { metForPace, netActivityKcal, GENERIC_PACE_MIN_PER_KM } from './energyEngineV3';

export const MIN_DAILY_KCAL = 1000;
export const ON_TRACK_BAND_KCAL = 100;
export const MAX_ACTIVITY_MINUTES = 60;
/** Size of the optional activity ideas shown when you are not over target. */
export const DEFAULT_ACTIVITY_KCAL = 150;

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface FoodOption {
  label: string;
  calories: number;
  protein: number;
  carbs?: number;
  fat?: number;
  count: number;
  /** Present for multi-item bundles. */
  items?: string[];
}

export interface ActivitySuggestion {
  kind: 'walking' | 'running' | 'cycling';
  label: string;
  minutes: number;
  kcal: number;
  paceMinPerKm: number;
  personalPace: boolean;
}

export interface PlanSuggestions {
  status: 'unavailable' | 'on_track' | 'eat' | 'over';
  kcalLeft: number;
  proteinLeft: number;
  /** Positive when above target. */
  kcalOver: number;
  foods: FoodOption[];
  activities: ActivitySuggestion[];
  /** Caption for the activity section; differs when you are over target. */
  activityNote: string;
  headline: string;
  note: string;
}

export interface SuggestionInput {
  hasProfileInputs: boolean;
  calorieTarget: number;
  proteinTarget: number;
  foodIntake: number;
  proteinEaten: number;
  weightKg: number;
  confidence: 'low' | 'medium' | 'high';
  foods: FoodOption[];
  paces?: Partial<Record<'walking' | 'running' | 'cycling', { minPerKm: number; personal: boolean }>>;
  /** Today's logged exercise burn. When set with deficitTarget, calorieTarget already includes it. */
  activityKcal?: number;
  /** Daily deficit the user wants to match or beat (kcal, positive). */
  deficitTarget?: number;
}

export function mealSlotForHour(hour: number): MealSlot {
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snack';
}

/** Rank food options that fit the remaining budget; protein-dense first while protein is short. */
export function rankFoods(foods: FoodOption[], kcalLeft: number, proteinLeft: number, limit = 5): FoodOption[] {
  if (kcalLeft <= 0) return [];
  const seen = new Set<string>();
  return foods
    .filter(food => Number.isFinite(food.calories) && food.calories >= 40 && food.calories <= kcalLeft + 50)
    .filter(food => { const key = food.label.trim().toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; })
    .map(food => {
      const density = food.protein / Math.max(1, food.calories) * 100; // g per 100 kcal
      const fit = 1 - Math.abs(kcalLeft - food.calories) / Math.max(kcalLeft, 1) * 0.5;
      const proteinWeight = proteinLeft > 10 ? 1 : 0.2;
      return { food, score: density * proteinWeight + Math.min(food.count, 10) * 0.3 + fit };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(item => item.food);
}

export function activityOptions(kcalNeeded: number, weightKg: number, paces: SuggestionInput['paces'] = {}): ActivitySuggestion[] {
  if (kcalNeeded <= 0 || !(weightKg > 0)) return [];
  const labels = { walking: 'Walk', running: 'Run', cycling: 'Ride' } as const;
  return (['walking', 'running', 'cycling'] as const).map((kind): ActivitySuggestion | null => {
    const pace = paces[kind]?.minPerKm ?? GENERIC_PACE_MIN_PER_KM[kind];
    const perMinute = netActivityKcal(metForPace(kind, pace), weightKg, 1);
    if (perMinute <= 0) return null;
    const minutes = Math.min(MAX_ACTIVITY_MINUTES, Math.max(5, Math.ceil(kcalNeeded / perMinute / 5) * 5));
    return { kind, label: labels[kind], minutes, kcal: Math.round(perMinute * minutes), paceMinPerKm: Math.round(pace * 10) / 10, personalPace: !!paces[kind]?.personal };
  }).filter((item): item is ActivitySuggestion => !!item);
}

export function buildSuggestions(input: SuggestionInput): PlanSuggestions {
  const empty = { foods: [], activities: [], activityNote: '', kcalLeft: 0, proteinLeft: 0, kcalOver: 0 };
  if (!input.hasProfileInputs || !(input.calorieTarget > 0)) {
    return { status: 'unavailable', ...empty, headline: 'Finish your profile for ideas', note: 'Add height, sex and age in Settings so targets and suggestions are based on you.' };
  }
  const target = Math.max(MIN_DAILY_KCAL, input.calorieTarget);
  const kcalLeft = Math.round(target - input.foodIntake);
  const proteinLeft = Math.max(0, Math.round(input.proteinTarget - input.proteinEaten));
  // Early in the day the budget is large, so movement is offered in every state, sized as a light session.
  const moveOptions = activityOptions(DEFAULT_ACTIVITY_KCAL, input.weightKg, input.paces);
  const lightNote = 'Optional: a light session adds to today\'s burn. Estimates only. Log the real activity from Today and the totals update.';
  const basis = input.deficitTarget && input.deficitTarget > 0 ? ` Counts ${Math.round(input.activityKcal ?? 0)} kcal of exercise toward your ${Math.round(input.deficitTarget)} kcal deficit target.` : '';
  const lowConfidence = input.confidence === 'low' ? ' Estimates are rough while the app learns from your logs, so treat these as guides.' : '';

  if (Math.abs(kcalLeft) <= ON_TRACK_BAND_KCAL && proteinLeft <= 15) {
    return { status: 'on_track', ...empty, activities: moveOptions, activityNote: lightNote, kcalLeft, proteinLeft, headline: "You're right on target", note: `Nothing more needed today.${basis}${lowConfidence}` };
  }
  if (kcalLeft < -ON_TRACK_BAND_KCAL) {
    const over = -kcalLeft;
    return {
      status: 'over', ...empty, kcalLeft, proteinLeft, kcalOver: over,
      activities: activityOptions(over, input.weightKg, input.paces),
      activityNote: 'Estimates only. Log the real activity from Today and the totals update.',
      headline: `${over} kcal over today`,
      note: `One day barely moves your trend. Movement is optional, and tomorrow starts fresh.${basis}${lowConfidence}`,
    };
  }
  const foods = rankFoods(input.foods, Math.max(kcalLeft, 0), proteinLeft);
  return {
    status: 'eat', ...empty, activities: moveOptions, activityNote: lightNote, kcalLeft, proteinLeft, foods,
    headline: `${Math.max(kcalLeft, 0)} kcal${proteinLeft ? ` and ${proteinLeft} g protein` : ''} left`,
    note: foods.length ? `Picked from foods you already log.${basis}${lowConfidence}` : `Log a few more meals and ideas from your own history will appear here.${basis}${lowConfidence}`,
  };
}
