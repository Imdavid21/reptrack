import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { ChevronRight } from 'lucide-react';
import { LoadError, PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Figures, type Figure } from '@/components/dataroom/Figures';
import { Section } from '@/components/dataroom/Section';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { LiftCard } from '@/components/workout/LiftCard';
import { readCompletionSnapshot } from '@/components/workout/WorkoutCompletionWatcher';
import { WorkoutEditor } from '@/components/workout/WorkoutEditor';
import type { DraftWorkout } from '@/hooks/useDraftWorkout';
import { useKeptPlace, useWayBack } from '@/hooks/useReturn';
import { useWorkoutDetails, type StoredWorkout } from '@/hooks/useWorkoutDetails';
import { useWorkoutsBefore } from '@/hooks/useWorkoutsBefore';
import { formatDay, formatFullDay, formatMinutes, formatNumber } from '@/lib/dataroom/format';
import { workoutPath } from '@/lib/dataroom/lifts';
import { parseDateKey } from '@/lib/dateKey';
import { assistingMuscles, trainedMuscles } from '@/lib/sessionMuscles';
import { byExercise, closestWorkout, formatDifference, liftedKg, onlyIn, readSet, reviewLifts, summariseLifts, type DoneLift, type Start } from '@/lib/workoutComparison';

const SessionMuscles = lazy(() => import('@/components/avatar/SessionMuscles').then(file => ({ default: file.SessionMuscles })));

const HISTORY = '/app/dataroom/history';
/** "A", "A and B", "A, B and C" */
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** A workout as this page reads it, whether it is stored or still waiting on the device. */
interface Session extends Start { name: string; minutes: number; kcal: number | null; isSkipped: boolean; lifts: DoneLift[] }

const liftsIn = (sets: { name: string; actual_weight: string | null; actual_reps: string | null }[]): DoneLift[] =>
  byExercise(sets).map(({ name, rows }) => ({ name, sets: rows.map(readSet) }));

const fromAccount = (workout: StoredWorkout): Session => ({
  id: workout.id, date: workout.date, started_at: workout.started_at, name: workout.day_name || 'Workout', isSkipped: Boolean(workout.is_skipped),
  minutes: Number(workout.workout_duration_minutes) || 0, kcal: Number(workout.estimated_net_kcal) || null,
  lifts: liftsIn([...workout.exercises.filter(set => set.completed), ...workout.oldSets]),
});

const fromDevice = (id: string, draft: DraftWorkout): Session => ({
  id, date: draft.date.slice(0, 10), started_at: draft.workoutStartTime ?? draft.lastSavedAt, name: draft.dayName, isSkipped: false,
  minutes: draft.manualDuration || Math.max(1, Math.round((draft.elapsedSeconds ?? 0) / 60)), kcal: null,
  lifts: liftsIn(draft.exercises.flatMap(({ name, exerciseType, sets }) => sets.filter(set => set.completed).map(set => ({
    name, actual_weight: set.actualWeight, actual_reps: exerciseType === 'timed' && set.actualTime ? `${set.actualTime}s` : set.actualReps,
  })))),
});

/** One workout: what was done, next to the last time each exercise was done. Also the page a workout ends on. */
export default function WorkoutDetail() {
  const { workoutId = '' } = useParams();
  const [params] = useSearchParams();
  const isJustDone = params.get('completed') === '1', isWaiting = params.get('pending') === '1';
  const navigate = useNavigate();
  const back = useWayBack(HISTORY);
  const { workout, isPaused, isError, refetch } = useWorkoutDetails(workoutId);
  const [isEditing, setIsEditing] = useState(false);
  const session = useMemo(() => {
    if (workout) return fromAccount(workout);
    const draft = isWaiting ? readCompletionSnapshot(workoutId) : null;
    return draft && fromDevice(workoutId, draft);
  }, [workout, workoutId, isWaiting]);
  useKeptPlace(session !== null);

  const edit = (next: boolean) => { setIsEditing(next); document.body.scrollTop = 0; };
  const leave = () => (back ? navigate(back, { replace: true }) : navigate(-1));

  return (
    <MainLayout wide showBack={!isJustDone} backTo={back} hideNav={isJustDone}>
      <div className={isJustDone ? undefined : 'pb-12'}>
        {session && isEditing && workout ? <WorkoutEditor workout={workout} onDone={() => edit(false)} onDeleted={leave} />
          : session ? <SessionView session={session} isJustDone={isJustDone} kept={!workout ? 'on this device' : workout.oldSets.length ? 'in the old log' : undefined} onEdit={() => edit(true)} />
          : isError || isPaused ? <LoadError onRetry={() => void refetch()} />
          : workout === undefined ? <PageSkeleton />
          : <Gone isWaiting={isWaiting} />}
      </div>
    </MainLayout>
  );
}

const Gone = ({ isWaiting }: { isWaiting: boolean }) => (
  <div className="surface-card p-5">
    <h1 className="text-lg font-bold">{isWaiting ? 'This workout has not reached your account yet' : 'This workout is not in your log'}</h1>
    <p className="type-supporting mt-1">{isWaiting ? 'It is saved on this device and is added as soon as you are online again.' : 'It may have been deleted.'}</p>
    <Button asChild variant="outline" className="mt-4"><Link to={HISTORY}>Open history</Link></Button>
  </div>
);

interface SessionViewProps {
  session: Session;
  isJustDone: boolean;
  /** Where the workout is when that is not the place it can be edited in. */
  kept?: 'on this device' | 'in the old log';
  onEdit: () => void;
}

function SessionView({ session, isJustDone, kept, onEdit }: SessionViewProps) {
  const navigate = useNavigate();
  const { earlier, bodyweight, isMissing, refetch } = useWorkoutsBefore(session);
  const { lifts, note, against } = useMemo(() => {
    const reviewed = reviewLifts(session.lifts, earlier ?? [], bodyweight);
    return { lifts: reviewed, note: earlier ? summariseLifts(reviewed) : undefined, against: earlier && closestWorkout(session.lifts.map(lift => lift.name), earlier) };
  }, [session, earlier, bodyweight]);

  const muscles = useMemo(() => trainedMuscles(session.lifts), [session]);
  const assisting = useMemo(() => assistingMuscles(session.lifts, muscles), [session, muscles]);

  const year = session.date.slice(0, 4);
  const dayOf = (date: string) => (date.startsWith(year) ? formatDay(date) : formatFullDay(date));

  const setCount = (done: DoneLift[]) => done.reduce((sum, lift) => sum + lift.sets.length, 0);
  const sets = setCount(session.lifts), kg = liftedKg(lifts, bodyweight);
  const then = against ? dayOf(against.date) : '';
  const missing = against ? onlyIn(against, session.lifts.map(lift => lift.name)) : [];
  const figures: Figure[] = [
    ...(session.minutes ? [{ label: 'Time', value: formatMinutes(session.minutes), detail: against?.minutes ? formatDifference(session.minutes - against.minutes, then, 'min') : undefined }] : []),
    { label: sets === 1 ? 'Set' : 'Sets', value: formatNumber(sets), detail: against ? formatDifference(sets - setCount(against.lifts), then) : undefined },
    ...(kg ? [{ label: 'Lifted in total', value: `${formatNumber(kg)} kg`, detail: against ? formatDifference(kg - liftedKg(against.lifts, bodyweight), then, 'kg') : undefined }] : []),
    ...(session.kcal ? [{ label: 'Burned', value: `${formatNumber(session.kcal)} kcal`, detail: 'Estimate' }] : []),
  ];

  return (
    <>
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="type-page-title text-balance">{isJustDone ? 'Workout complete' : session.name}</h1>
          <p className="type-supporting mt-1">
            {[isJustDone && session.name, format(parseDateKey(session.date), 'EEEE, MMM d, yyyy'), kept !== 'on this device' && session.started_at && format(new Date(session.started_at), 'h:mm a')].filter(Boolean).join(' | ')}
          </p>
        </div>
        {!kept && <Button type="button" variant="outline" className="shrink-0" onClick={onEdit}>Edit</Button>}
      </header>

      {kept === 'in the old log' && <p className="surface-card mb-4 p-4 text-sm">This workout was logged with the first version of the app. It counts in your statistics, but it cannot be edited here.</p>}
      {kept === 'on this device' && <p role="status" className="surface-card mb-4 p-4 text-sm"><strong className="font-semibold">Saved on this device.</strong> It is added to your account as soon as you are online again. You can close the app.</p>}

      {sets === 0 ? (
        <div className="surface-card p-5">
          <h2 className="text-lg font-bold">{session.isSkipped ? 'You skipped this one' : 'No sets were logged'}</h2>
          <p className="type-supporting mt-1">Choose Edit to add what you did, or to delete the workout.</p>
        </div>
      ) : (
        <>
          <Figures items={figures} />
          {against && (
            <div className="mt-1">
              {missing.length > 0 && <p className="type-caption mt-2 text-pretty">{then} also had {listed(missing)}.</p>}
              <Link to={workoutPath(against.id)} className="inline-flex min-h-11 items-center gap-0.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                Open {against.name}, {then}<ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
            </div>
          )}
          {isMissing && (
            <div className="surface-card mt-4 flex items-center justify-between gap-3 p-4">
              <p className="text-sm">Earlier workouts could not be loaded, so nothing is compared.</p>
              <Button type="button" variant="outline" className="shrink-0" onClick={refetch}>Try again</Button>
            </div>
          )}
          {muscles.length > 0 && <Suspense fallback={<div className="h-[60svh]" />}><SessionMuscles muscles={muscles} assisting={assisting} date={session.date} /></Suspense>}
          <Section title="Exercises" note={note} className="mt-8">
            <ul className="space-y-3 lg:columns-2 lg:gap-4 lg:space-y-4">
              {lifts.map(lift => <LiftCard key={lift.name} lift={lift} dayOf={dayOf} isCompared={earlier !== null} />)}
            </ul>
            <p className="type-caption mt-3 text-pretty">The best set of each exercise counts, in bold. Percentages are estimated strength.</p>
          </Section>
        </>
      )}

      {isJustDone && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-6 bg-background/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md md:mx-0 md:px-0">
          <Button type="button" size="lg" className="w-full" onClick={() => navigate('/app', { replace: true })}>Done</Button>
        </div>
      )}
    </>
  );
}
