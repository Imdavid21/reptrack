import { Chips } from '@/components/dataroom/Chips';
import { OpenRow } from '@/components/dataroom/Rows';
import { Segmented } from '@/components/dataroom/Segmented';
import { useKeptState } from '@/hooks/useReturn';
import { FOCUS_MUSCLES, MOST_FOCUS_MUSCLES, toggleFocus, volumeOf, VOLUMES, type PlanSettings as Settings } from '@/lib/dataroom/nextWorkout';

const VOLUME_EFFECT = {
  fewer: 'One less in every exercise with three or more',
  normal: 'As many as the programme has',
  more: 'One more in every exercise with three or more',
};
const EXTRA_SET = 'one more set in each of their exercises';

const inWords = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The two settings that shape a workout. Closed, each says what it does as it stands. */
export function PlanSettings({ settings: { specializationMuscles: focus, sessionVolumeModifier }, onChange }: { settings: Settings; onChange: (patch: Partial<Settings>) => void }) {
  const [open, setOpen] = useKeptState<'volume' | 'focus' | null>('open setting', null);
  const volume = VOLUMES.find(({ value }) => value === volumeOf(sessionVolumeModifier))!;
  const muscles = [...FOCUS_MUSCLES, ...focus.filter(muscle => !FOCUS_MUSCLES.includes(muscle))];
  return (
    <div className="surface-card divide-y divide-border overflow-hidden">
      <div>
        <OpenRow title="Sets in a workout" detail={VOLUME_EFFECT[volume.value]} value={volume.label} open={open === 'volume'} onToggle={() => setOpen(open === 'volume' ? null : 'volume')}>
          <div className="p-4">
            <Segmented label="Sets in a workout" options={VOLUMES} value={volume.value} onChange={value => onChange({ sessionVolumeModifier: VOLUMES.find(item => item.value === value)?.modifier })} />
          </div>
        </OpenRow>
      </div>
      <div>
        <OpenRow title="Focus muscles" detail={focus.length ? `${inWords(focus.map((muscle, i) => (i ? muscle.toLowerCase() : muscle)))} get ${EXTRA_SET}` : `None yet. They get ${EXTRA_SET}`} open={open === 'focus'} onToggle={() => setOpen(open === 'focus' ? null : 'focus')}>
          <div className="p-4">
            <Chips label="Focus muscles" wrap options={muscles.map(muscle => ({ value: muscle, label: muscle }))} isOn={muscle => focus.includes(muscle)} onToggle={muscle => onChange({ specializationMuscles: toggleFocus(focus, muscle) })} />
            <p aria-live="polite" className="type-caption mt-3">{focus.length < MOST_FOCUS_MUSCLES ? `Up to ${MOST_FOCUS_MUSCLES} muscles.` : `${MOST_FOCUS_MUSCLES} of ${MOST_FOCUS_MUSCLES} chosen. Another one replaces ${focus[0].toLowerCase()}.`}</p>
          </div>
        </OpenRow>
      </div>
    </div>
  );
}
