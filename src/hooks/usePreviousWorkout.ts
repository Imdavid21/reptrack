import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from '@/lib/supabasePaging';
import { closestEarlierWorkout, type EarlierWorkout } from '@/lib/workoutComparison';
import { useAuth } from './useAuth';
import { useWorkoutDetails, type WorkoutWithDetails } from './useWorkoutDetails';

type Row = { name: string; workout_id: string; workouts: { day_name: string; completed_at: string | null; is_skipped: boolean | null } };

/** The earlier workout that this one is best compared with, with its sets. */
export function usePreviousWorkout(workout: (WorkoutWithDetails & { completed_at?: string | null }) | null | undefined) {
  const { user } = useAuth();
  const completedAt = workout?.completed_at || workout?.created_at;
  const lifts = [...new Set(workout?.exercises.map(set => set.name))].sort();

  const closest = useQuery({
    queryKey: ['previous-workout', user?.id, workout?.id, completedAt, lifts],
    enabled: !!user && !!workout && !!completedAt,
    queryFn: async () => {
      const rows = await fetchAllRows<Row>((from, to) => supabase.from('exercises')
        .select('name,workout_id,workouts!inner(user_id,day_name,completed_at,is_skipped)')
        .eq('workouts.user_id', user!.id).lt('workouts.completed_at', completedAt!)
        .order('id').range(from, to));
      const earlier = new Map<string, EarlierWorkout>();
      for (const row of rows) {
        const { day_name: dayName, completed_at, is_skipped } = row.workouts;
        if (!completed_at || is_skipped) continue;
        const known = earlier.get(row.workout_id) ?? { id: row.workout_id, dayName, completedAt: completed_at, exercises: [] };
        known.exercises.push(row.name);
        earlier.set(row.workout_id, known);
      }
      return closestEarlierWorkout({ id: workout!.id, dayName: workout!.day_name, completedAt: completedAt!, exercises: lifts }, [...earlier.values()]);
    },
  });
  const details = useWorkoutDetails(closest.data ?? null);
  return {
    previousWorkout: details.workout ?? null,
    /** True once it is certain that no earlier workout shares an exercise. */
    hasNoPrevious: closest.isSuccess && !closest.data,
    previousFailed: closest.isError,
  };
}
