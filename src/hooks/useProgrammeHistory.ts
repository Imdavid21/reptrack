import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from '@/lib/supabasePaging';
import type { HistorySet } from '@/lib/programmeDetail';
import { useAuth } from './useAuth';

/** Every completed logged set plus the latest bodyweight, used to size the programme's starting loads. */
export function useProgrammeHistory() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['programme-history', user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows = await fetchAllRows<any>((from, to) =>
        supabase
          .from('exercises')
          .select('name, actual_weight, actual_reps, workouts!inner (user_id, date)')
          .eq('workouts.user_id', user!.id)
          .eq('completed', true)
          .order('id', { ascending: true })
          .range(from, to),
      );
      const sets: HistorySet[] = rows.map(row => ({
        name: String(row.name || ''),
        weight: parseFloat(row.actual_weight || '0') || 0,
        reps: parseFloat(row.actual_reps || '0') || 0,
        date: String((row.workouts as { date: string }).date),
      })).filter(item => item.name && item.date);
      const { data: metric } = await supabase
        .from('daily_metrics')
        .select('bodyweight')
        .eq('user_id', user!.id)
        .not('bodyweight', 'is', null)
        .order('date', { ascending: false })
        .limit(1)
        .maybeSingle();
      const bodyweight = metric?.bodyweight != null ? Number(metric.bodyweight) : null;
      return { sets, bodyweight };
    },
  });
  return { sets: query.data?.sets ?? [], bodyweight: query.data?.bodyweight ?? null, isLoading: query.isLoading };
}
