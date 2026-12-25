import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { subDays } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { localDateKey, parseDateKey } from '@/lib/dateKey';
import { TAPE_FIELDS, toCentimetres, type TapeField } from '@/lib/physique';
import { useAuth } from './useAuth';

export type MeasurementField = TapeField | 'body_fat_percentage' | 'knee_to_wall_left_cm' | 'knee_to_wall_right_cm';
/** Sizes in centimetres and body fat in percent. Null when it was not measured. */
export type Measurements = Record<MeasurementField, number | null>;

const BODY = [...TAPE_FIELDS, 'body_fat_percentage'] as const;
const KNEE = ['knee_to_wall_left_cm', 'knee_to_wall_right_cm'] as const;
const positive = (value: unknown) => (Number(value) > 0 ? Number(value) : null);

/** The body measurements of one day, with the last earlier value of each to compare with. */
export function useMeasurements(date: string, enabled: boolean) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['dataroom-physique', user?.id, 'entry', date],
    enabled: enabled && !!user,
    queryFn: async () => {
      const [body, mobility] = await Promise.all([
        supabase.from('physique_checkins').select(`id,checkin_date,created_at,${BODY.join(',')}` as '*').eq('user_id', user!.id)
          .lte('checkin_date', date).order('checkin_date', { ascending: false }).order('created_at', { ascending: false }).limit(60),
        supabase.from('mobility_assessments').select('id,knee_to_wall_left_cm,knee_to_wall_right_cm').eq('user_id', user!.id)
          .eq('assessment_date', date).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (body.error) throw body.error;
      if (mobility.error) throw mobility.error;

      const checkins = (body.data ?? []).map(toCentimetres);
      const entry = checkins.find(checkin => checkin.checkin_date === date);
      const earlier = checkins.filter(checkin => checkin.checkin_date < date);
      return {
        checkinId: entry?.id ?? null,
        mobilityId: mobility.data?.id ?? null,
        convertedFromInches: entry?.convertedFromInches ?? false,
        values: Object.fromEntries([
          ...BODY.map(field => [field, positive(entry?.[field])]),
          ...KNEE.map(field => [field, positive(mobility.data?.[field])]),
        ]) as Measurements,
        before: Object.fromEntries(BODY.flatMap(field => {
          const last = earlier.find(checkin => positive(checkin[field]));
          return last ? [[field, { value: Number(last[field]), date: last.checkin_date }]] : [];
        })) as Partial<Record<MeasurementField, { value: number; date: string }>>,
      };
    },
  });

  const save = useMutation({
    mutationFn: async (values: Measurements) => {
      if (!user || !query.data) throw new Error('Measurements are not loaded');
      const { checkinId, mobilityId } = query.data;
      const pick = (fields: readonly MeasurementField[]) => Object.fromEntries(fields.map(field => [field, values[field]]));
      const measuredBody = BODY.some(field => values[field] !== null), measuredKnee = KNEE.some(field => values[field] !== null);

      if (checkinId) {
        const { error } = await supabase.from('physique_checkins').update(pick(BODY)).eq('id', checkinId).eq('user_id', user.id);
        if (error) throw error;
      } else if (measuredBody) {
        // Kept with the check-in: the average of the last weigh-ins says more than the weight of one morning.
        const { data: weighIns, error: weightError } = await supabase.from('daily_metrics').select('bodyweight').eq('user_id', user.id)
          .gte('date', localDateKey(subDays(parseDateKey(date), 13))).lte('date', date).not('bodyweight', 'is', null)
          .order('date', { ascending: false }).limit(7);
        if (weightError) throw weightError;
        const weights = weighIns.map(row => Number(row.bodyweight)).filter(weight => weight > 0);
        const bodyweight = weights.length ? Math.round(weights.reduce((sum, weight) => sum + weight, 0) / weights.length * 100) / 100 : null;
        const { error } = await supabase.from('physique_checkins').insert({ user_id: user.id, checkin_date: date, bodyweight, ...pick(BODY) });
        if (error) throw error;
      }

      if (mobilityId) {
        const { error } = await supabase.from('mobility_assessments').update(pick(KNEE)).eq('id', mobilityId).eq('user_id', user.id);
        if (error) throw error;
      } else if (measuredKnee) {
        const { error } = await supabase.from('mobility_assessments').insert({ user_id: user.id, assessment_date: date, ...pick(KNEE) });
        if (error) throw error;
      }
    },
    // Also after a failure: the first of two entries may have been saved, and saving again has to find it.
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['dataroom-physique'] }),
      queryClient.invalidateQueries({ queryKey: ['dataroom-mobility'] }),
    ]),
  });

  return { ...query, save: save.mutateAsync, isSaving: save.isPending };
}
