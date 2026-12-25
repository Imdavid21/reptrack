import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FormSheet, SubmitButton, TextField } from '@/components/advanced/FormSheet';
import { Button } from '@/components/ui/button';
import { useActivityEntries } from '@/hooks/useActivityEntries';
import { useManualBurns } from '@/hooks/useCalorieBurn';
import type { BodyTimeline, LoggedActivity } from '@/lib/avatar/timeline';
import { activityName, readTimings } from '@/lib/dataroom/activity';
import { ACTIVITY_KINDS, describeEstimate, estimateEntry, INTENSITIES, readActivity, type ActivityEntry, type ActivityKind, type Intensity } from '@/lib/dataroom/activityEntry';
import { capitalise } from '@/lib/dataroom/format';
import { onDay } from '@/lib/dataroom/history';
import { ENERGY_MODEL_VERSION, type ActivityEstimate } from '@/lib/energyEngineV3';
import { toast } from '@/lib/toast';
import { Segmented } from './Segmented';

interface ActivityEditorProps {
  activity: LoggedActivity;
  timeline: BodyTimeline;
  open: boolean;
  onClose: () => void;
}

/** Corrects or removes a walk, run, ride or boxing session. */
export function ActivityEditor({ open, onClose, ...entry }: ActivityEditorProps) {
  const { activity, timeline } = entry;
  return (
    <FormSheet open={open} onOpenChange={next => { if (!next) onClose(); }} title={`${activityName(activity.type)} ${onDay(timeline.days[activity.day])}`} description="The energy is worked out from what you enter here.">
      <ActivityForm key={activity.id} {...entry} open={open} onClose={onClose} />
    </FormSheet>
  );
}

const KINDS = ACTIVITY_KINDS.map(value => ({ value, label: activityName(value) }));
const LEVELS = INTENSITIES.map(value => ({ value, label: activityName(value) }));

function ActivityForm({ activity, timeline, open, onClose }: ActivityEditorProps) {
  const queryClient = useQueryClient();
  const { updateBurn, deleteBurn } = useManualBurns(1);
  const isSaving = updateBurn.isPending || deleteBurn.isPending;
  const row = useActivityEntries()?.find(({ id }) => id === activity.id);
  /** The entry as it was saved. A time the app filled in itself is left out, so that saving does not make it a known one. */
  const saved = {
    kind: ACTIVITY_KINDS.find(kind => kind === activity.type) ?? null,
    km: activity.km ? String(activity.km) : '',
    minutes: activity.minutes && !(row && readTimings([row]).get(row.id) === 'assumed') ? String(activity.minutes) : '',
    intensity: INTENSITIES.find(level => level === row?.intensity_band) ?? 'normal',
  };
  const [changes, setChanges] = useState<Partial<{ kind: ActivityKind; km: string; minutes: string; intensity: Intensity }>>({});
  const [problem, setProblem] = useState('');
  const isOpen = useRef(open);
  useEffect(() => { isOpen.current = open; }, [open]);

  const typed = { ...saved, ...changes }, { kind, km, minutes, intensity } = typed;
  const change = (next: typeof changes) => { setChanges(current => ({ ...current, ...next })); setProblem(''); };
  const others = useMemo(() => timeline.activities.filter(other => other.day === activity.day && other.id !== activity.id).map(other => other.type), [timeline, activity]);
  const entry = readActivity(typed, others);
  const isSame = (Object.keys(saved) as (keyof typeof saved)[]).every(key => typed[key] === saved[key]);
  /** The saved numbers until something changes. */
  const estimate = 'problem' in entry ? null : { ...estimateEntry(entry, timeline, activity), ...(isSame && { durationMinutes: activity.minutes, netKcal: activity.calories }) };

  const store = async (write: () => Promise<unknown>, failure: string) => {
    setProblem('');
    try {
      // Without a connection the request would wait and say nothing.
      if (!navigator.onLine) throw new Error('offline');
      await write();
      // The sheet closes on the corrected list, not on the one from before.
      await queryClient.invalidateQueries({ queryKey: ['manual-burns'] }, { cancelRefetch: false });
      onClose();
    } catch {
      if (isOpen.current) setProblem(failure);
      else toast.error(failure);
    }
  };
  const save = (next: ActivityEntry, { durationMinutes, netKcal, paceSource, paceMinutesPerKm, warnings, met, effectiveWeightKg, confidence }: ActivityEstimate) => updateBurn.mutateAsync({
    id: activity.id, activity_type: next.kind, distance_km: next.km,
    duration_minutes: Math.max(1, Math.round(durationMinutes)), calories: Math.round(netKcal),
    intensity_band: next.kind === 'boxing' ? next.intensity : 'pace_based', intensity_source: paceSource,
    met_estimate: met, effective_weight_kg: effectiveWeightKg, confidence, energy_model_version: ENERGY_MODEL_VERSION,
    calculation_inputs: { paceMinutesPerKm, paceSource, warnings, editedAt: new Date().toISOString() },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isSame) onClose();
    else if ('problem' in entry) setProblem(entry.problem);
    else void store(() => save(entry, estimate), 'The activity was not saved. Check your connection and try again.');
  };

  const time = <TextField label="Time (min)" value={minutes} onChange={next => change({ minutes: next })} inputMode="numeric" placeholder={kind === 'boxing' ? undefined : 'If known'} />;
  return (
    <form onSubmit={submit} noValidate className="space-y-5 tabular-nums">
      <Segmented label="Type of activity" options={KINDS} value={kind} onChange={next => change({ kind: next })} />
      {kind === 'boxing' ? (
        <>
          {time}
          <Segmented label="How hard it was" options={LEVELS} value={intensity} onChange={next => change({ intensity: next })} className="auto-cols-auto" />
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Distance (km)" value={km} onChange={next => change({ km: next })} inputMode="decimal" placeholder="If known" />
          {time}
        </div>
      )}
      {problem
        ? <p role="alert" className="text-sm text-destructive">{problem}</p>
        : <p aria-live="polite" className="type-supporting">{'problem' in entry ? '\u00a0' : capitalise(describeEstimate(entry, estimate)) || '\u00a0'}</p>}
      <div className="flex gap-3">
        <Button type="button" variant="outline" size="lg" disabled={isSaving} onClick={() => store(() => deleteBurn.mutateAsync(activity.id), 'The activity was not removed. Check your connection and try again.')}>Remove activity</Button>
        <SubmitButton isSaving={isSaving}>Save activity</SubmitButton>
      </div>
    </form>
  );
}
