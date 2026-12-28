import { useMemo } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useUserPreferences } from './useUserPreferences';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { toTimelineInput, type TimelineRows } from '@/lib/avatar/timelineRows';
import { localDateKey } from '@/lib/dateKey';
import { readGoals } from '@/lib/dataroom/goals';
import { fetchAllRows } from '@/lib/supabasePaging';

let latest: { inputs: readonly unknown[]; timeline: BodyTimeline | null } | null = null;
/** Every Dataroom page reads the same timeline, so moving between pages does not build it again. */
function reuse(inputs: readonly unknown[], build: () => BodyTimeline | null): BodyTimeline | null {
  if (!latest || latest.inputs.some((input, i) => input !== inputs[i])) latest = { inputs, timeline: build() };
  return latest.timeline;
}

const kept = { staleTime: 2 * 60_000, gcTime: 30 * 60_000 };

/** Three of the timeline's queries, which the page of a single workout reads as well. */
export const metricRows = (userId: string) => queryOptions({
  ...kept,
  queryKey: ['dailyMetrics', userId, 'timeline'],
  queryFn: () => fetchAllRows<TimelineRows['metrics'][number]>((from, to) => supabase.from('daily_metrics')
    .select('date,bodyweight,sleep_hours,energy_level,pullups,supplements').eq('user_id', userId).order('date').range(from, to)),
});
export const workoutRows = (userId: string) => queryOptions({
  ...kept,
  queryKey: ['workouts', userId, 'timeline'],
  queryFn: async () => {
    const [sessions, habits] = await Promise.all([
      fetchAllRows<TimelineRows['workouts'][number]>((from, to) => supabase.from('workouts')
        .select('id,date,started_at,day_name,is_skipped,workout_duration_minutes,post_difficulty,post_satisfaction').eq('user_id', userId).order('id').range(from, to)),
      fetchAllRows<TimelineRows['habits'][number]>((from, to) => supabase.from('habits')
        .select('workout_id,energy_level,pullups,supplements,water_intake,workouts!inner(user_id)').eq('workouts.user_id', userId).order('id').range(from, to)),
    ]);
    return { sessions, habits };
  },
});
export const setRows = (userId: string) => queryOptions({
  ...kept,
  queryKey: ['exerciseSets', userId, 'timeline'],
  queryFn: async () => {
    const [current, legacy] = await Promise.all([
      fetchAllRows<TimelineRows['exercises'][number]>((from, to) => supabase.from('exercises')
        .select('workout_id,name,actual_weight,actual_reps,sort_order,workouts!inner(user_id)').eq('workouts.user_id', userId).eq('completed', true).order('id').range(from, to)),
      fetchAllRows<TimelineRows['legacySets'][number]>((from, to) => supabase.from('exercise_sets')
        .select('workout_id,exercise_name,actual_weight,actual_reps,set_number,workouts!inner(user_id)').eq('workouts.user_id', userId).eq('completed', true).order('id').range(from, to)),
    ]);
    return { current, legacy };
  },
});

/**
 * Loads everything the account has ever logged and lays it out per day.
 *
 * Each query starts with the key the rest of the app already invalidates after a write, so a new meal, set or weigh-in
 * reaches the avatar without extra wiring.
 */
export function useBodyTimeline() {
  const { user } = useAuth();
  const { preferences, error: preferencesError, refetch: refetchPreferences } = useUserPreferences();
  const userId = user?.id ?? '';
  const options = { ...kept, enabled: !!user };

  const metrics = useQuery({ ...metricRows(userId), enabled: !!user });
  const workouts = useQuery({ ...workoutRows(userId), enabled: !!user });
  const sets = useQuery({ ...setRows(userId), enabled: !!user });
  const activities = useQuery({
    ...options,
    queryKey: ['manual-burns', user?.id, 'timeline'],
    queryFn: () => fetchAllRows<TimelineRows['activities'][number]>((from, to) => supabase.from('calorie_burns')
      .select('id,date,activity_type,duration_minutes,distance_km,calories').eq('user_id', userId).eq('source', 'manual').order('id').range(from, to)),
  });
  const meals = useQuery({
    ...options,
    queryKey: ['meals', user?.id, 'timeline'],
    queryFn: () => fetchAllRows<TimelineRows['meals'][number]>((from, to) => supabase.from('meals')
      .select('date,calories,protein,carbs,fat,fiber,sugar,sodium,potassium,caffeine').eq('user_id', userId).order('id').range(from, to)),
  });
  const water = useQuery({
    ...options,
    queryKey: ['waterLogs', user?.id, 'timeline'],
    queryFn: () => fetchAllRows<TimelineRows['water'][number]>((from, to) => supabase.from('water_logs')
      .select('timestamp,amount').eq('user_id', userId).not('timestamp', 'is', null).order('id').range(from, to)),
  });
  const checkins = useQuery({
    ...options,
    queryKey: ['dataroom-physique', user?.id, 'timeline'],
    queryFn: () => fetchAllRows<TimelineRows['checkins'][number]>((from, to) => supabase.from('physique_checkins')
      .select('checkin_date,body_fat_percentage,waist_cm,chest_cm,upper_arm_left_cm,upper_arm_right_cm,forearm_left_cm,forearm_right_cm,thigh_left_cm,thigh_right_cm,calf_left_cm,calf_right_cm,neck_cm,wrist_cm')
      .eq('user_id', userId).order('checkin_date').range(from, to)),
  });

  const queries = [metrics, workouts, sets, activities, meals, water, checkins];
  const today = localDateKey();
  const timeline = useMemo(() => {
    if (!metrics.data || !workouts.data || !sets.data || !activities.data || !meals.data || !water.data || !checkins.data || !preferences) return null;
    const inputs = [today, preferences, metrics.data, workouts.data, sets.data, activities.data, meals.data, water.data, checkins.data];
    return reuse(inputs, () => buildBodyTimeline({
      today,
      heightCm: preferences.height_cm,
      startWeightKg: preferences.initial_weight_kg,
      goalWeightKg: preferences.weight_goal,
      age: preferences.age,
      gender: preferences.gender,
      ...toTimelineInput({
        metrics: metrics.data, habits: workouts.data.habits, checkins: checkins.data, workouts: workouts.data.sessions,
        exercises: sets.data.current, legacySets: sets.data.legacy, activities: activities.data, meals: meals.data, water: water.data,
      }),
    }));
  }, [today, preferences, metrics.data, workouts.data, sets.data, activities.data, meals.data, water.data, checkins.data]);

  const goals = useMemo(() => readGoals(preferences), [preferences]);
  const pending = queries.filter(query => query.isPending);
  const isOffline = pending.some(query => query.fetchStatus === 'paused');
  return {
    /** Null while loading, and also when nothing has been logged yet. */
    timeline,
    goals,
    /** True from the first moment on. A query that has not started yet must not pass for an empty log. */
    isLoading: (!preferences && !preferencesError) || pending.length > 0,
    /** A log that was loaded once stays on screen when loading it again fails. */
    error: timeline ? null : preferencesError ?? queries.find(query => query.error)?.error ?? (isOffline ? new Error('Offline') : null),
    refetch: () => Promise.all([refetchPreferences(), ...queries.map(query => query.refetch())]),
  };
}
