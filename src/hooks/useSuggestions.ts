/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { subDays } from 'date-fns';
import { useAuth } from './useAuth';
import { useEnergyModel } from './useEnergyModel';
import { useMealAutopilot } from './useMealAutopilot';
import { useMeals } from './useMeals';
import { useUserPreferences } from './useUserPreferences';
import { supabase } from '@/integrations/supabase/client';
import { localDateKey } from '@/lib/dateKey';
import { resolvePersonalPace, type ActivityObservation } from '@/lib/energyEngineV3';
import { buildSuggestions, type FoodOption, type SuggestionInput } from '@/lib/suggestions';

/** Suggestions are always for the real "today"; past days have nothing left to plan. */
export function useSuggestions() {
  const { user } = useAuth();
  const today = useMemo(() => new Date(), []);
  const energy = useEnergyModel(today);
  const { meals, isLoading: mealsLoading } = useMeals(today) as any;
  const autopilot = useMealAutopilot();
  const { preferences } = useUserPreferences();

  const history = useQuery({
    queryKey: ['suggestion-pace-history', user?.id, localDateKey(today)],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.from('calorie_burns') as any)
        .select('date,activity_type,distance_km,duration_minutes')
        .eq('user_id', user!.id).eq('source', 'manual')
        .gte('date', localDateKey(subDays(today, 365))).order('date');
      if (error) throw error;
      return ((data || []) as any[]).map(row => ({ date: row.date, activityType: row.activity_type, distanceKm: row.distance_km, durationMinutes: row.duration_minutes })) as ActivityObservation[];
    },
  });

  const suggestions = useMemo(() => {
    const model = energy.model;
    if (!model) return null;
    const paces: SuggestionInput['paces'] = {};
    for (const kind of ['walking', 'running', 'cycling'] as const) {
      const pace = resolvePersonalPace(kind, history.data || [], today);
      paces[kind] = { minPerKm: pace.paceMinutesPerKm, personal: pace.source !== 'generic_fallback' };
    }
    const foods: FoodOption[] = [
      ...(autopilot.data?.bundles || []).map(bundle => ({ label: bundle.label, calories: bundle.calories, protein: bundle.protein, carbs: bundle.carbs, fat: bundle.fat, count: bundle.count, items: bundle.items })),
      ...(autopilot.data?.foods || []).map(food => ({ label: food.label, calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat, count: food.count })),
    ];
    const proteinEaten = ((meals || []) as any[]).reduce((sum, meal) => sum + Math.max(0, Number(meal.protein) || 0), 0);
    // Budget = total burn (baseline + today's exercise) minus the deficit the user wants to match or beat,
    // the same rule the Calorie Balance card uses for "Target reached".
    const deficitTarget = Math.abs(Number(preferences?.daily_deficit_target) || 0) || Math.max(0, -model.targetAdjustment);
    const budget = deficitTarget > 0 ? Math.round(model.calibratedTdee - deficitTarget) : model.calorieTarget;
    return buildSuggestions({
      hasProfileInputs: energy.hasProfileInputs,
      calorieTarget: budget,
      activityKcal: model.deliberateActivity,
      deficitTarget,
      proteinTarget: model.proteinTarget,
      foodIntake: model.foodIntake,
      proteinEaten,
      weightKg: model.effectiveWeight.kg,
      confidence: model.confidence,
      foods,
      paces,
    });
  }, [energy.model, energy.hasProfileInputs, autopilot.data, history.data, meals, today, preferences?.daily_deficit_target]);

  return { suggestions, isLoading: energy.isLoading || mealsLoading || autopilot.isLoading };
}
