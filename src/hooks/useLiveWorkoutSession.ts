import { useCallback, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { WorkoutExercise } from '@/hooks/useWorkouts';

interface LivePublishInput {
  active: boolean;
  date: string;
  day: string;
  dayName: string;
  exercises: WorkoutExercise[];
  exerciseIndex: number;
  setIndex: number;
  elapsedSeconds: number;
  startedAt?: string | null;
}

const num = (value: unknown) => {
  const n = Number(String(value ?? '').match(/-?\d+(?:\.\d+)?/)?.[0]);
  return Number.isFinite(n) ? n : null;
};

function snapshotOf(input: LivePublishInput) {
  const sets = input.exercises.flatMap(ex => ex.sets.map(set => ({ ...set, exercise: ex.name })));
  const done = sets.filter(set => set.completed);
  const totalVolume = done.reduce((sum, set) => sum + (num(set.actualReps) ?? 0) * (num(set.actualWeight) ?? 0), 0);
  return {
    currentExercise: input.exercises[input.exerciseIndex]?.name ?? '',
    completedSets: done.length,
    totalSets: sets.length,
    totalVolume: Math.round(totalVolume),
  };
}

/**
 * Mirrors the in-progress session into `live_workout_sessions` so ChatGPT can
 * read it over MCP.
 */
export function useLiveWorkoutSession(input: LivePublishInput) {
  const { user } = useAuth();
  const lastPayload = useRef<string>('');
  // Once a session is ended, a late tick must not republish it as active.
  const endedRef = useRef(false);
  const publishChain = useRef<Promise<unknown>>(Promise.resolve());

  const { active } = input;

  // Publish the session snapshot (throttled by payload equality).
  useEffect(() => {
    if (!active) endedRef.current = false;
    if (!user || !active || endedRef.current) return;
    const snap = snapshotOf(input);
    const payload = {
      user_id: user.id,
      date: input.date,
      day: input.day,
      day_name: input.dayName,
      status: 'active',
      current_exercise: snap.currentExercise,
      current_exercise_index: input.exerciseIndex,
      current_set_index: input.setIndex,
      completed_sets: snap.completedSets,
      total_sets: snap.totalSets,
      total_volume: snap.totalVolume,
      elapsed_seconds: input.elapsedSeconds,
      exercises: input.exercises as unknown as never,
      started_at: input.startedAt ?? new Date().toISOString(),
      ended_at: null,
    };
    const fingerprint = JSON.stringify({ ...payload, started_at: null, elapsed_seconds: Math.floor(input.elapsedSeconds / 15) });
    if (fingerprint === lastPayload.current) return;
    lastPayload.current = fingerprint;
    // Serialised so a slow publish can never land after the 'ended' update.
    publishChain.current = publishChain.current.catch(() => {}).then(async () => {
      if (endedRef.current) return;
      const { error } = await supabase.from('live_workout_sessions').upsert(payload, { onConflict: 'user_id' });
      if (error) console.warn('[live-session] publish failed:', error.message);
    });
  }, [user, active, input]);

  const endSession = useCallback(async () => {
    if (!user) return;
    endedRef.current = true;
    await publishChain.current.catch(() => {});
    await supabase.from('live_workout_sessions').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('user_id', user.id);
    lastPayload.current = '';
  }, [user]);

  return { endSession };
}
