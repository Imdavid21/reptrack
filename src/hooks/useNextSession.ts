import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { isActiveSessionKey, resolveNextSession, sessionKeyFromWorkout, type SessionKey } from '@/lib/adaptivePpl';
import { useAuth } from './useAuth';

/** What Today showed last on this device. */
function rememberedSession(userId: string): SessionKey | undefined {
  const key = localStorage.getItem(`reptrack-next-session:${userId}`);
  return isActiveSessionKey(key) ? key : undefined;
}

/**
 * The session Today offers next: the one that was picked, or the one after the last workout in the rotation. Until the
 * account has answered, or when it cannot, it is the one Today showed last, so a workout can start without a connection.
 */
export function useNextSession() {
  const { user } = useAuth();
  const { refetch, data, ...query } = useQuery({
    queryKey: ['workouts', user?.id, 'next-session'],
    enabled: !!user,
    queryFn: async (): Promise<SessionKey> => {
      const [picked, latest] = await Promise.all([
        supabase.from('training_state').select('next_session,updated_at').eq('user_id', user!.id).maybeSingle(),
        supabase.from('workouts').select('session_key,day_name,completed_at').eq('user_id', user!.id).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (picked.error) throw picked.error;
      if (latest.error) throw latest.error;
      return resolveNextSession({
        persistedNextSession: picked.data?.next_session,
        persistedUpdatedAt: picked.data?.updated_at,
        latestCompletedSession: sessionKeyFromWorkout(latest.data?.session_key, latest.data?.day_name),
        latestCompletedAt: latest.data?.completed_at,
        localFallback: rememberedSession(user!.id),
      });
    },
  });
  useEffect(() => {
    const reload = () => { void refetch(); };
    window.addEventListener('reptrack-training-state', reload);
    return () => window.removeEventListener('reptrack-training-state', reload);
  }, [refetch]);
  return { ...query, data: data ?? (user ? rememberedSession(user.id) : undefined), refetch };
}
