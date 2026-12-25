import { useQuery } from '@tanstack/react-query';
import { subDays } from 'date-fns';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NothingLogged, PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Disclosure } from '@/components/dataroom/Disclosure';
import { Figures } from '@/components/dataroom/Figures';
import { OpenRow, Row, RowList } from '@/components/dataroom/Rows';
import { Section } from '@/components/dataroom/Section';
import { useAuth } from '@/hooks/useAuth';
import { useCoachEvents } from '@/hooks/useCoachEvents';
import { useKeptPlace, useKeptState } from '@/hooks/useReturn';
import { supabase } from '@/integrations/supabase/client';
import { loadState } from '@/lib/connection';
import { formatDay, formatNumber, plural } from '@/lib/dataroom/format';
import { workoutPath } from '@/lib/dataroom/lifts';
import { compareWorkouts, planTotals, type ComparedLift, type ComparedSet, type ComparedWorkout, type WorkoutRow } from '@/lib/dataroom/plannedSets';
import { localDateKey } from '@/lib/dateKey';
import { fetchAllRows } from '@/lib/supabasePaging';
import { cn } from '@/lib/utils';
import { describeSet } from '@/lib/workoutComparison';
import { LabError, LabPage } from './GymProfiles';

const DAYS = 90;

export default function FlightRecorder() {
  return <LabPage title="Planned against done" note="What each workout of the last 90 days had planned, and what you did."><PlannedAgainstDone /></LabPage>;
}

function usePlannedWorkouts() {
  const { user } = useAuth();
  const from = localDateKey(subDays(new Date(), DAYS - 1));
  return useQuery({
    queryKey: ['workouts', user?.id, 'planned', from],
    enabled: !!user,
    queryFn: () => fetchAllRows<WorkoutRow>((start, end) => supabase.from('workouts')
      .select('id,date,day_name,is_skipped,workout_duration_minutes,completion_percent,energy_inputs,exercises(name,target_reps,actual_weight,actual_reps,completed,sort_order)')
      .eq('user_id', user!.id).gte('date', from).order('date', { ascending: false }).order('started_at', { ascending: false }).order('id').range(start, end)),
    select: compareWorkouts,
  });
}

function PlannedAgainstDone() {
  const query = usePlannedWorkouts(), workouts = query.data;
  const [open, setOpen] = useKeptState<string | null>('open workout', null);
  useKeptPlace(!!workouts);
  if (!workouts) return loadState(query).error ? <LabError /> : <PageSkeleton />;
  if (!workouts.length) return <NothingLogged>Finish a workout on Train and it appears here next to its plan.</NothingLogged>;
  return (
    <>
      <Totals workouts={workouts} />
      <Section title="Workouts" note={describeLength(workouts)}>
        <RowList name="workouts" items={workouts} keyOf={workout => workout.id}>
          {workout => {
            const { id, date, name, minutes } = workout;
            return (
              <OpenRow title={name} detail={[formatDay(date), minutes && plural(minutes, 'min', 'min')].filter(Boolean).join(' | ')} {...setsDone(workout)} open={open === id} onToggle={() => setOpen(open === id ? null : id)}>
                <Comparison workout={workout} />
              </OpenRow>
            );
          }}
        </RowList>
      </Section>
      <AssistantNotes />
    </>
  );
}

const percent = (part: number, whole: number) => `${Math.round(part / whole * 100)}%`;

function Totals({ workouts }: { workouts: ComparedWorkout[] }) {
  const totals = planTotals(workouts);
  const unplanned = workouts.length - totals.workouts;
  const figures = [
    totals.workouts > 0 && { label: 'workouts done in full', value: `${totals.inFull} of ${totals.workouts}`, detail: unplanned > 0 && `${unplanned} more without a stored plan` },
    totals.planned > 0 && { label: 'of the planned sets', value: percent(totals.done, totals.planned), detail: `${formatNumber(totals.done)} of ${formatNumber(totals.planned)}` },
    totals.ranged > 0 && { label: 'of sets in the planned reps', value: percent(totals.inRange, totals.ranged), detail: `${totals.over}\u00a0above, ${totals.under}\u00a0below` },
  ].filter(Boolean);
  return figures.length > 0 && <Figures items={figures} />;
}

/** Up to this many planned sets a workout counts as short. */
const SHORT = 20;
const ENOUGH_WORKOUTS = 5;

/** How often short and long plans are done in full, once there are enough of both to compare. */
function describeLength(workouts: ComparedWorkout[]): string | undefined {
  const short = planTotals(workouts.filter(({ planned }) => planned !== null && planned <= SHORT));
  const long = planTotals(workouts.filter(({ planned }) => planned !== null && planned > SHORT));
  if (short.workouts < ENOUGH_WORKOUTS || long.workouts < ENOUGH_WORKOUTS) return undefined;
  return `Plans of up to ${SHORT} sets were done in full ${short.inFull} of ${short.workouts} times, longer ones ${long.inFull} of ${long.workouts}.`;
}

function setsDone({ sets, planned, share }: ComparedWorkout) {
  if (planned !== null) return { value: `${sets} of ${plural(planned, 'set')}` };
  return { value: plural(sets, 'set'), valueDetail: share === null ? undefined : share >= 1 ? 'the whole plan' : `${Math.round(share * 100)}% of the plan` };
}

function Comparison({ workout: { id, lifts, sets, planned } }: { workout: ComparedWorkout }) {
  const missing = planned === null ? 0 : planned - sets;
  return (
    <div className="px-4 pb-1 pt-3">
      <ul className="space-y-3">{lifts.map(lift => <li key={lift.exercise}><Lift lift={lift} /></li>)}</ul>
      {missing > 0 && <p className="mt-3 text-sm font-semibold">{plural(missing, 'planned set')} {missing === 1 ? 'was' : 'were'} not done.</p>}
      <Link to={workoutPath(id)} className="mt-1 inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">Open the workout<ChevronRight className="h-4 w-4" aria-hidden /></Link>
    </div>
  );
}

function describeDifference({ off, added }: ComparedSet): string {
  if (added) return ' (added)';
  return off ? ` (${Math.abs(off)} ${off > 0 ? 'above' : 'below'})` : '';
}

function Lift({ lift: { exercise, kind, planned, sets } }: { lift: ComparedLift }) {
  const unit = kind === 'timed' ? 's' : 'reps';
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold">{exercise}</p>
        {planned && <p className="type-caption shrink-0 tabular-nums">planned {planned.from}–{planned.to} {unit}</p>}
      </div>
      <p className="type-supporting mt-0.5 tabular-nums">
        {sets.map((set, i) => (
          <span key={i}>
            {i > 0 && ' | '}
            <span className={cn('whitespace-nowrap', set.off && 'font-semibold text-foreground')}>{describeSet(kind, set)}{describeDifference(set)}</span>
          </span>
        ))}
      </p>
    </>
  );
}

function AssistantNotes() {
  const { events } = useCoachEvents(8);
  if (!events.length) return null;
  return (
    <Disclosure title="Notes for your assistant">
      <div className="box-border">
        <p className="type-supporting px-4 pb-3 text-pretty">After a workout the app leaves a note for a connected assistant. It holds what was logged at that moment, so later corrections are missing.</p>
        <ul className="divide-y divide-border border-y border-border">
          {events.map(({ id, event_date, payload }) => {
            const { session, completed_sets, planned_sets, duration_minutes, review } = (payload ?? {}) as { session?: string; completed_sets?: number; planned_sets?: number; duration_minutes?: number; review?: boolean };
            const facts = [formatDay(event_date), completed_sets && planned_sets && `${completed_sets} of ${plural(planned_sets, 'set')}`, duration_minutes && `${duration_minutes} min`];
            return <li key={id}><Row title={session ?? 'Workout'} detail={facts.filter(Boolean).join(' | ')} value={review ? 'Asks for a review' : undefined} /></li>;
          })}
        </ul>
        <Row to="/app/settings/mcp" title="Assistant settings" />
      </div>
    </Disclosure>
  );
}
