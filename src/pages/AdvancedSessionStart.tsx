import { useMemo } from 'react';
import { Play } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Row, RowList } from '@/components/dataroom/Rows';
import { Segmented } from '@/components/dataroom/Segmented';
import { Button } from '@/components/ui/button';
import { useAdvancedMode, type AdvancedSettings } from '@/hooks/useAdvancedMode';
import { useAuth } from '@/hooks/useAuth';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import { useDraftWorkout } from '@/hooks/useDraftWorkout';
import { useLastUsedWeights } from '@/hooks/useLastUsedWeights';
import { useNextSession } from '@/hooks/useNextSession';
import { useKeptPlace, useKeptState } from '@/hooks/useReturn';
import type { WorkoutExercise } from '@/hooks/useWorkouts';
import { PPL_PROGRAM, type SessionKey } from '@/lib/adaptivePpl';
import { warmupAutopilot } from '@/lib/advanced/engine';
import { liftKind } from '@/lib/avatar/timeline';
import { formatMinutes, plural, together } from '@/lib/dataroom/format';
import { exercisePath, formatSet } from '@/lib/dataroom/lifts';
import { countSets, describePlanned, LENGTHS, minutesPerSet, nextLift, planOfLength, planSession, workingExercises, type Length } from '@/lib/dataroom/nextWorkout';
import { localDateKey } from '@/lib/dateKey';
import { sessionExerciseType } from '@/lib/exerciseLibrary';
import { haptic } from '@/lib/haptics';
import { toast } from '@/lib/toast';
import { LabError, LabPage } from './GymProfiles';

/** The next workout before it starts: how long it should be, and what to go for in each lift. */
export default function AdvancedSessionStart() {
  const next = useNextSession();
  // The plan depends on them. Today has loaded them already, and without a connection the usual plan is shown.
  const { settings, isLoading } = useAdvancedMode();
  if (next.data === 'recovery') return <Navigate to="/app/train" replace />;
  return (
    <LabPage title={next.data ? PPL_PROGRAM[next.data].name : 'Next workout'} note="Choose how long it should be. You can still change sets and weights while you train." backTo="/app">
      {next.data && !isLoading ? <Plan session={next.data} settings={settings} /> : next.error ? <LabError /> : <PageSkeleton />}
    </LabPage>
  );
}

/** The log only adds goals and a better estimate of the time, so a workout can start without it. */
function Plan({ session, settings }: { session: SessionKey; settings: AdvancedSettings }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { timeline, error, isLoading: isPending } = useBodyTimeline();
  const isLoading = isPending && !error;
  const { saveDraft, resumable, conflict } = useDraftWorkout();
  const { getLastUsed } = useLastUsedWeights();
  const [length, setLength] = useKeptState<Length>('length', 'full');
  useKeptPlace(!isLoading);

  const full = useMemo(() => planSession(session, settings), [session, settings]);
  const pace = useMemo(() => (timeline && minutesPerSet(timeline)) ?? PPL_PROGRAM[session].duration / countSets(workingExercises(session)), [timeline, session]);
  const plan = useMemo(() => planOfLength(full, length, pace), [full, length, pace]);
  const lifts = useMemo(() => plan.map(item => (timeline ? nextLift(timeline, item) : { name: item.exercise.name, goal: null, load: 0, sets: describePlanned(item), reason: '' })), [plan, timeline]);
  const sets = countSets(plan), left = full.length - plan.length;

  /** Lighter sets on the way to the goal, for the first two main lifts. */
  const warmups = new Map(timeline ? plan.flatMap(({ exercise: { name, phase, reps } }, i): [string, string][] => {
    if (phase !== 'primary' && phase !== 'compound') return [];
    const steps = warmupAutopilot(lifts[i].load, Number.parseInt(reps));
    return steps.length ? [[name, steps.map(set => together(set.weight ? formatSet(liftKind(name), set) : `${set.reps} easy reps`)).join(', ')]] : [];
  }).slice(0, 2) : []);

  const start = () => {
    if (!user) return;
    // Never replace a workout that already has logged sets; send the person back into it.
    if (resumable || conflict) { toast.error('Finish or discard your unfinished workout first.'); navigate('/app/train'); return; }
    const startedAt = new Date();
    const exercises: WorkoutExercise[] = plan.map(({ exercise: item, sets: count }, exerciseIndex) => {
      const last = getLastUsed(item.name);
      const fallbackReps = item.reps.match(/\d+/)?.[0] || '8';
      return {
        name: item.name,
        category: item.phase,
        sort_order: exerciseIndex,
        exerciseType: item.timed ? 'timed' : sessionExerciseType(item.name),
        restSeconds: item.rest,
        rir: item.rir,
        progression: item.progression,
        sets: Array.from({ length: count }, (_, setIndex) => {
          const previous = last?.perSet?.[setIndex] ?? (last ? { weight: last.weight, reps: last.reps } : undefined);
          return { setNumber: setIndex + 1, targetWeight: '', targetReps: item.reps, actualWeight: previous?.weight ? String(previous.weight) : '', actualReps: previous?.reps ? String(previous.reps) : fallbackReps, targetTime: item.timed ? Number(fallbackReps) : undefined, completed: false };
        }),
      };
    });
    saveDraft({ day: session, dayName: PPL_PROGRAM[session].name, date: localDateKey(startedAt), weekNumber: 1, exercises, habits: { pullups: 0, water_intake: 0, sleep_hours: 0 }, currentExerciseIndex: 0, currentSetIndex: 0, step: 'exercises', resumePath: '/app/train', saveId: crypto.randomUUID(), workoutStartTime: startedAt.toISOString(), elapsedSeconds: 0, pausedSeconds: 0, pauseIntervals: [] });
    haptic('medium');
    navigate('/app/train');
  };

  return (
    <>
      <div>
        <Segmented label="Length of the workout" options={LENGTHS} value={length} onChange={setLength} />
        <p aria-live="polite" className="type-supporting mt-3 text-pretty tabular-nums">
          <span className="font-semibold text-foreground">{plural(sets, 'set')}</span>
          {!isLoading && ` | about ${formatMinutes(Math.round((sets * pace) / 5) * 5)}`}
          {left > 0 && ` | leaves out the last ${left === 1 ? 'exercise' : `${left} exercises`}`}
          {length === 'extra' && ' | one more in each exercise'}
        </p>
        <div className="mt-4">
          <RowList name="plan" items={lifts} keyOf={lift => lift.name} initial={20}>
            {({ name, goal, sets: planned, reason }) => (
              <Row
                to={goal ? exercisePath(name) : undefined}
                title={name}
                detail={reason ? <>{reason}{warmups.has(name) && <span className="block">Warm-up: {warmups.get(name)}</span>}</> : isLoading && '\u00a0'}
                value={goal ?? planned}
                valueDetail={goal && planned}
              />
            )}
          </RowList>
        </div>
        {lifts.some(({ goal }) => goal) && <p className="type-caption mt-3 text-pretty">In bold what to go for. The workout starts with last time's weights filled in, so change them to these.</p>}
      </div>
      <div className="sticky bottom-0 z-10 -mx-4 !mt-6 bg-background/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md md:mx-0 md:px-0">
        <Button type="button" size="lg" className="w-full" onClick={start}><Play fill="currentColor" aria-hidden />Start workout</Button>
      </div>
    </>
  );
}
