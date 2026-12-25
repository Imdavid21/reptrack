import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables, TablesInsert } from '@/integrations/supabase/types';
import { syncWorkoutEnergy, validWorkoutMinutes } from '@/lib/workoutEnergySync';
import { useAuth } from './useAuth';
import { useUserPreferences } from './useUserPreferences';

export type StoredSet = Tables<'exercises'>;
export type StoredWorkout = Tables<'workouts'> & {
  exercises: StoredSet[];
  /** Sets of a workout from the first weeks, which are still in the table that was used then. Read only where `exercises` has none. */
  oldSets: Pick<StoredSet, 'name' | 'actual_weight' | 'actual_reps'>[];
};

/** Everything that is worked out from the sets of a workout. */
const DERIVED = ['workout-details', 'workouts', 'exerciseSets', 'personalRecords', 'lastUsedWeights', 'muscleBalance', 'workoutHistory', 'workout-with-exercises', 'calorie-burns', 'calorie-history', 'dailyBurns', 'energy-model-v3-inputs'];

/** One workout with its sets, and the ways to change them. */
export function useWorkoutDetails(workoutId: string) {
  const { user } = useAuth();
  const { preferences } = useUserPreferences();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['workout-details', user?.id, workoutId],
    enabled: !!workoutId && !!user,
    queryFn: async (): Promise<StoredWorkout | null> => {
      const [workout, sets] = await Promise.all([
        supabase.from('workouts').select('*').eq('id', workoutId).eq('user_id', user!.id).maybeSingle(),
        supabase.from('exercises').select('*').eq('workout_id', workoutId).order('sort_order').order('id'),
      ]);
      if (workout.error) throw workout.error;
      if (sets.error) throw sets.error;
      if (!workout.data) return null;
      if (sets.data.length) return { ...workout.data, exercises: sets.data, oldSets: [] };
      const old = await supabase.from('exercise_sets').select('exercise_name,actual_weight,actual_reps').eq('workout_id', workoutId).eq('completed', true).order('set_number').order('id');
      if (old.error) throw old.error;
      const asText = (value: number | null) => (value === null ? null : String(value));
      return { ...workout.data, exercises: [], oldSets: old.data.map(set => ({ name: set.exercise_name, actual_weight: asText(set.actual_weight), actual_reps: asText(set.actual_reps) })) };
    },
  });

  const resyncEnergy = async () => {
    if (!user || !validWorkoutMinutes(query.data?.workout_duration_minutes)) return;
    try {
      await syncWorkoutEnergy(supabase, { userId: user.id, workoutId, initialWeightKg: preferences?.initial_weight_kg });
    } catch (error) {
      console.error('[useWorkoutDetails] failed to resync workout energy', error);
    }
  };

  const changes = useRef(0), energy = useRef(Promise.resolve());
  /** Works the energy out again after the last of several quick changes, one at a time, so an older result never replaces a newer one. */
  const followWithEnergy = () => {
    const change = ++changes.current;
    energy.current = energy.current.then(async () => {
      if (change !== changes.current) return;
      await resyncEnergy();
      for (const key of DERIVED) void queryClient.invalidateQueries({ queryKey: [key] });
    });
  };

  const { mutateAsync: change } = useMutation({
    mutationFn: async (requests: PromiseLike<{ error: unknown }>[]) => {
      const failed = (await Promise.all(requests)).find(result => result.error);
      if (failed) throw failed.error;
    },
    // A change is done when the list shows it. The energy takes several requests more.
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workout-details'] });
      followWithEnergy();
    },
  });
  const sets = () => supabase.from('exercises');

  return {
    /** Null when there is no such workout, undefined while that is not known. */
    workout: query.data,
    /** The device is offline and has no copy of the workout. */
    isPaused: query.isPending && query.fetchStatus === 'paused',
    isError: query.isError,
    refetch: query.refetch,
    /** Resolves when the energy agrees with the sets. */
    settled: () => energy.current,
    addSet: (set: Omit<TablesInsert<'exercises'>, 'workout_id'>) => change([sets().insert({ ...set, workout_id: workoutId })]),
    /** A set that has numbers has been done. */
    saveSet: (id: string, text: Pick<StoredSet, 'actual_weight' | 'actual_reps'>) => change([sets().update({ ...text, completed: true }).eq('id', id).eq('workout_id', workoutId)]),
    deleteSets: (ids: string[]) => change([sets().delete().in('id', ids).eq('workout_id', workoutId)]),
    renameSets: (names: Pick<StoredSet, 'id' | 'name'>[]) => change(names.map(({ id, name }) => sets().update({ name }).eq('id', id).eq('workout_id', workoutId))),
  };
}
