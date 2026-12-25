import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';

/** The foods logged on one day, in the order they were entered. */
export function useDayMeals(date: string) {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  return useQuery({
    queryKey: ['meals', user?.id, date, 'foods'],
    queryFn: async () => {
      const { data, error } = await supabase.from('meals').select('id,meal_type,food_name,ai_detected_food,calories,protein')
        .eq('user_id', userId).eq('date', date).order('created_at').order('id');
      if (error) throw error;
      return data;
    },
    enabled: !!user,
    staleTime: 2 * 60_000,
    gcTime: 30 * 60_000,
  });
}
