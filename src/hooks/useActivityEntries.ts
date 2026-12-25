import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { EntryRow } from '@/lib/dataroom/activity';
import { fetchAllRows } from '@/lib/supabasePaging';
import { useAuth } from './useAuth';

/** How each activity was entered: whether its time is known, and how hard a boxing session was. Undefined until loaded. */
export function useActivityEntries() {
  const { user } = useAuth();
  return useQuery({
    enabled: !!user, staleTime: 2 * 60_000,
    queryKey: ['manual-burns', user?.id, 'entries'],
    queryFn: () => fetchAllRows<EntryRow>((from, to) => supabase.from('calorie_burns')
      .select('id,intensity_band,intensity_source,calculation_inputs').eq('user_id', user!.id).eq('source', 'manual').order('id').range(from, to)),
  }).data;
}
