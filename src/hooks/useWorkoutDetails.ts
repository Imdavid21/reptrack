import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables, TablesInsert } from '@/integrations/supabase/types';
import { syncWorkoutEnergy, validWorkoutMinutes } from '@/lib/workoutEnergySync';
import { useAuth } from './useAuth';
import { useUserPreferences } from './useUserPreferences';

export type StoredSet = Tables<'exercises'>;
export type StoredWorkout = Tables<'workouts'> & { exercises: StoredSet[] };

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
      return workout.data && { ...workout.data, exercises: sets.data };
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

  const { mutateAsync: change } = useMutation({
    mutationFn: async (requests: PromiseLike<{ error: unknown }>[]) => {
      const failed = (await Promise.all(requests)).find(result => result.error);
      if (failed) throw failed.error;
    },
    onSuccess: async () => {
      await resyncEnergy();
      for (const key of DERIVED) void queryClient.invalidateQueries({ queryKey: [key] });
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
    addSet: (set: Omit<TablesInsert<'exercises'>, 'workout_id'>) => change([sets().insert({ ...set, workout_id: workoutId })]),
    /** A set that has numbers has been done. */
    saveSet: (id: string, text: Pick<StoredSet, 'actual_weight' | 'actual_reps'>) => change([sets().update({ ...text, completed: true }).eq('id', id).eq('workout_id', workoutId)]),
    deleteSets: (ids: string[]) => change([sets().delete().in('id', ids).eq('workout_id', workoutId)]),
    renameSets: (names: Pick<StoredSet, 'id' | 'name'>[]) => change(names.map(({ id, name }) => sets().update({ name }).eq('id', id).eq('workout_id', workoutId))),
  };
}
