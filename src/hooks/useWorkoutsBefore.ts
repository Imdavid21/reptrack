import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { workoutsBefore, type Start } from '@/lib/workoutComparison';
import { useAuth } from './useAuth';
import { metricRows, setRows, workoutRows } from './useBodyTimeline';
import { useUserPreferences } from './useUserPreferences';

/** Everything that was done before a workout, to compare it with. */
export function useWorkoutsBefore(workout: Start | null) {
  const { user } = useAuth();
  const { preferences } = useUserPreferences();
  const userId = user?.id ?? '', enabled = !!user && !!workout;
  const sessions = useQuery({ ...workoutRows(userId), enabled });
  const sets = useQuery({ ...setRows(userId), enabled });
  const metrics = useQuery({ ...metricRows(userId), enabled });

  const earlier = useMemo(
    () => (workout && sessions.data && sets.data ? workoutsBefore(workout, sessions.data.sessions, sets.data.current) : null),
    [workout, sessions.data, sets.data],
  );
  const lastWeighIn = metrics.data?.reduce((latest, day) => Number(day.bodyweight) || latest, 0);
  return {
    /** Latest first. Null until it is loaded. */
    earlier,
    /** Needed for lifts that move the body: pull-ups, dips. */
    bodyweight: lastWeighIn || Number(preferences?.initial_weight_kg) || 70,
    /** They could not be loaded, or the device is offline. */
    isMissing: !earlier && [sessions, sets].some(query => query.isError || query.fetchStatus === 'paused'),
    refetch: () => { void sessions.refetch(); void sets.refetch(); },
  };
}
