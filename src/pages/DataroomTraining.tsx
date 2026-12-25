import { useMemo } from 'react';
import { Sparkline } from '@/components/dataroom/Bars';
import { DataroomPage, type DataroomView } from '@/components/dataroom/DataroomPage';
import { NothingLogged } from '@/components/dataroom/DataroomStates';
import { MetricExplorer, type Metric } from '@/components/dataroom/MetricExplorer';
import { MuscleDetail, MuscleGrid } from '@/components/dataroom/MuscleGrid';
import { Row, RowList } from '@/components/dataroom/Rows';
import { Columns, Section } from '@/components/dataroom/Section';
import { Segmented } from '@/components/dataroom/Segmented';
import type { ChartMark } from '@/components/dataroom/TimeChart';
import { TrainingDays } from '@/components/dataroom/TrainingDays';
import { useKeptState } from '@/hooks/useReturn';
import type { BodyRegion } from '@/lib/avatar/bodyMesh';
import { liftsAt, middleGain, setsInWindow } from '@/lib/avatar/timeline';
import { formatChange, formatFixed, formatMinutes, formatNumber, formatSigned, joinNames, plural, sentenceCase } from '@/lib/dataroom/format';
import { dayLabel } from '@/lib/dataroom/records';
import { exercisePath, formatSet, workoutPath } from '@/lib/dataroom/lifts';
import { comparedWith, formatSpan, spanDays, type Span } from '@/lib/dataroom/ranges';
import { liftMoves, liftsFor, liftsIn, muscleWork, reachesTarget, setsOf, timeOf, weeksIn, weeksOf, within, workoutsIn, type MuscleWork, type TrainedLift, type TrainedWorkout } from '@/lib/dataroom/training';

const EMPTY = 'Log a workout and it appears here.';

function TrainingSections(view: DataroomView) {
  const { timeline, span, period } = view;
  const workouts = useMemo(() => workoutsIn(timeline, span), [timeline, span]);
  const lifts = useMemo(() => liftsIn(timeline, span), [timeline, span]);
  const latest = workouts.at(-1) ?? workoutsIn(timeline, { from: 0, to: span.to }).at(-1);
  if (!latest) return <NothingLogged>{EMPTY}</NothingLogged>;
  const calendar = spanDays(span) > 7;
  const row = (workout: TrainedWorkout) => (
    <Row
      to={workout.id && workoutPath(workout.id)}
      title={workout.name || 'Workout'}
      detail={formatSpan(timeline.days, { from: workout.day, to: workout.day })}
      value={workout.sets ? plural(workout.sets, 'set') : formatMinutes(workout.minutes)}
      valueDetail={workout.sets > 0 && workout.minutes > 0 && formatMinutes(workout.minutes)}
    />
  );
  return (
    <>
      <Headline {...view} workouts={workouts} />
      {workouts.length ? (
        <Columns>
          {lifts.length > 0 && <Muscles {...view} lifts={lifts} />}
          {lifts.length > 0 && <Lifts days={timeline.days} lifts={lifts} rows={calendar ? 6 : 10} />}
          {calendar && <TrainingDays timeline={timeline} span={span} workouts={workouts} />}
          <Section title="Workouts" link={{ to: '/app/dataroom/history', label: 'Edit in History' }}>
            <RowList name="workouts" items={[...workouts].reverse()} keyOf={workout => workout.id ?? String(workout.day)} initial={5}>{row}</RowList>
          </Section>
        </Columns>
      ) : (
        <Section title="Last workout" note={`None in the last ${period}.`}><div className="surface-card overflow-hidden">{row(latest)}</div></Section>
      )}
    </>
  );
}

function Headline({ timeline, goals, span, bars, byWeek, before, period, workouts }: DataroomView & { workouts: TrainedWorkout[] }) {
  const metrics = useMemo<Metric[]>(() => {
    const { days } = timeline, goal = goals.workoutsPerWeek;
    const earlier = before && workoutsIn(timeline, before);
    // Over a month, four weeks against the goal say more than thirty days with or without a workout.
    const inWeeks = byWeek || spanDays(span) > 7, steps = inWeeks ? weeksOf(span) : bars, step = inWeeks ? 'week' : 'day';
    const marksOf = (spans: Span[], value: (list: TrainedWorkout[]) => number | null, note: (list: TrainedWorkout[]) => string) => spans.map((mark): ChartMark => {
      const list = workouts.filter(within(mark));
      return list.length ? { ...mark, value: value(list), note: note(list) } : { ...mark, value: null };
    });
    const counts = marksOf(steps, list => list.length, list => (inWeeks && setsOf(list) ? plural(setsOf(list), 'set') : named(list)));
    const whole = counts.filter(mark => inWeeks && spanDays(mark) === 7);
    const total = setsOf(workouts), sets = marksOf(steps, list => setsOf(list) || null, named);
    const most = (marks: ChartMark[], word: string) => {
      const top = marks.reduce((best, mark) => ((mark.value ?? 0) > (best.value ?? 0) ? mark : best));
      if (!top.value) return '';
      return marks.length > 1 ? `Most in a ${step}: ${formatNumber(top.value)}, ${formatSpan(days, top)}` : plural(top.value, word);
    };
    const time = timeOf(workouts), longest = [...workouts].sort((a, b) => b.minutes - a.minutes)[0];
    const strength = bars.flatMap(({ to }) => { const gain = middleGain(liftsAt(timeline, to)); return gain === null ? [] : [{ from: to, to, value: gain * 100 }]; });
    const percent = (value: number) => formatSigned(value, 0), first = strength[0], last = strength.at(-1);
    return [
      {
        label: 'Workouts a week', chart: `Workouts, by ${step}`, format: value => formatNumber(value, 1),
        value: workouts.length ? workouts.length / weeksIn(span) : null,
        context: goal ? `goal ${formatNumber(goal)}` : `${formatNumber(workouts.length)} in all`,
        goal: inWeeks ? goal : null,
        marks: counts,
        summary: goal && workouts.length && whole.length
          ? `Goal reached in ${whole.filter(({ value }) => (value ?? 0) >= goal).length} of ${plural(whole.length, 'week')}`
          : earlier ? `${workouts.length ? plural(workouts.length, 'workout') : 'No workout'}, ${earlier.length ? formatNumber(earlier.length) : 'none'} in the ${period} before`
            : most(counts, 'workout'),
      },
      {
        label: 'Sets a week', chart: `Sets, by ${step}`, format: value => formatNumber(value, value < 10 ? 1 : 0),
        value: total ? total / weeksIn(span) : null,
        context: total ? `${formatNumber(total)} in ${plural(workouts.length, 'workout')}` : undefined,
        marks: sets,
        summary: opening(comparedWith(total || null, earlier && setsOf(earlier), period)) ?? most(sets, 'set'),
      },
      {
        label: 'Average workout', chart: `Minutes a workout, by ${byWeek ? 'week' : 'day'}`, unit: 'min',
        value: time.average,
        context: untimed(workouts) ?? (time.total ? `${formatMinutes(time.total)} in all` : undefined),
        marks: marksOf(bars, list => timeOf(list).average, list => untimed(list) ?? named(list)),
        summary: opening(comparedWith(time.average, earlier && timeOf(earlier).average, period)) ?? (longest?.minutes ? `Longest: ${formatMinutes(longest.minutes)}, ${dayLabel(days, longest.day)}` : ''),
      },
      {
        label: 'Strength', chart: 'Strength against the first 4 weeks of each lift', kind: 'line', unit: '%', format: percent,
        value: last?.value ?? null,
        context: "since each lift's start",
        marks: strength,
        summary: last ? `Middle lift: ${first === last ? '' : `${percent(first.value)}% on ${dayLabel(days, first.to)}, `}${percent(last.value)}% today` : 'Appears once a lift was trained for 4 weeks',
      },
    ];
  }, [timeline, goals, span, bars, byWeek, before, period, workouts]);
  return <MetricExplorer days={timeline.days} span={span} metrics={metrics} />;
}

const named = (workouts: TrainedWorkout[]) => (workouts.length === 1 && workouts[0].name) || plural(workouts.length, 'workout');

/** How many of the workouts have a time, or null when all do. */
function untimed(workouts: TrainedWorkout[]): string | null {
  const { timed } = timeOf(workouts);
  if (timed === workouts.length) return null;
  return timed ? `${formatNumber(timed)} of ${formatNumber(workouts.length)} have a time` : 'no time logged';
}

const opening = (sentence: string | null) => sentence && sentence[0].toUpperCase() + sentence.slice(1);

function Muscles({ lifts, ...view }: DataroomView & { lifts: TrainedLift[] }) {
  const { timeline, span } = view;
  const [selected, setSelected] = useKeptState<BodyRegion | null>('muscle', null);
  const work = useMemo(() => muscleWork(timeline, span), [timeline, span]);
  const readings = new Map(work.map(({ region, perWeek, target }) => [region, { value: `${formatNumber(perWeek, 1)} / ${target}`, share: perWeek / target }]));
  const chosen = work.find(({ region }) => region === selected);
  return (
    <Section title="Muscles" note={describeMuscles(work)}>
      <MuscleGrid readings={readings} selected={selected} onSelect={setSelected}>
        {chosen && (
          <MuscleDetail
            region={chosen.region}
            figures={muscleFigures(chosen, view)}
            lifts={liftsFor(chosen.region, lifts).slice(0, 5).map(({ lift, sets, change }) => ({ exercise: lift.exercise, sets, change }))}
            onClose={() => setSelected(null)}
          />
        )}
      </MuscleGrid>
      <p className="type-caption mt-3 text-pretty">Sets a week / target. A set counts once, for the muscles the lift mainly trains: a bench press for the chest, not the triceps. Walks and rides count for the legs.</p>
    </Section>
  );
}

function describeMuscles(work: MuscleWork[]): string {
  const share = ({ perWeek, target }: MuscleWork) => perWeek / target;
  const behind = work.filter(muscle => !reachesTarget(muscle)).sort((a, b) => share(a) - share(b));
  const reached = work.length - behind.length, untrained = work.filter(({ perWeek }) => perWeek === 0).length;
  const count = !behind.length ? `All ${work.length} muscles reach their weekly target.`
    : reached > 1 ? `${reached} of ${work.length} muscles reach their weekly target.`
      : `${reached ? '1' : 'None'} of the ${work.length} muscles reaches its weekly target.`;
  if (untrained > 3) return `${count} ${untrained} got no sets.`;
  return behind.length < 3 ? count : `${count} ${sentenceCase(joinNames(behind.slice(0, 3).map(({ region }) => region)))} are furthest behind.`;
}

function muscleFigures({ region, perWeek, fromLifts, days: trained, lastDay }: MuscleWork, { timeline, span, before, period }: DataroomView) {
  const last = { value: lastDay === null ? 'None yet' : dayLabel(timeline.days, lastDay), context: 'last lift' };
  // Walks and rides make up most of what the legs get, which the total alone would hide.
  if (fromLifts < perWeek * 0.9) return [{ value: formatFixed(fromLifts, 1), context: 'a week from lifts' }, { value: formatFixed(perWeek - fromLifts, 1), context: 'a week from activities' }, last];
  return [
    before
      ? { value: formatFixed(setsInWindow(timeline, region, before.to, spanDays(before)) / weeksIn(before), 1), context: `a week in the ${period} before` }
      : { value: formatNumber(perWeek * weeksIn(span)), context: 'sets in all' },
    { value: formatNumber(trained), context: trained === 1 ? 'day trained' : 'days trained' },
    last,
  ];
}

function Lifts({ days, lifts, rows }: { days: string[]; lifts: TrainedLift[]; rows: number }) {
  const [chosen, setChosen] = useKeptState('lifts shown', 'all');
  const { compared, up, down } = useMemo(() => liftMoves(lifts), [lifts]);
  // A short list shows every change at once and needs no filter.
  const views = [{ value: 'all', label: 'All', items: lifts }, { value: 'up', label: 'Went up', items: up }, { value: 'down', label: 'Went down', items: down }]
    .filter(({ value, items }) => value === 'all' || (items.length && lifts.length > 8));
  const shown = views.find(({ value }) => value === chosen) ?? views[0], list = `lifts ${shown.value} ${rows}`;
  const note = compared
    ? `${up.length || 'None'} of ${plural(compared, 'lift')} trained 4 times or more went up${down.length ? `, ${down.length} went down` : ''}.`
    : 'Best set of each lift. A change shows for lifts trained 4 times in the range.';
  return (
    <Section title="Lifts" note={note} className="lg:row-span-2">
      {views.length > 1 && <Segmented label="Which lifts" options={views} value={shown.value} onChange={setChosen} className="mb-3" />}
      <RowList key={list} name={list} items={shown.items} keyOf={({ lift }) => lift.exercise} initial={rows}>
        {({ lift, sessions, sets, best, change }) => (
          <Row
            to={exercisePath(lift.exercise)}
            title={<span className="whitespace-normal">{lift.exercise}</span>}
            detail={`${plural(sets, 'set')} | last ${dayLabel(days, sessions[sessions.length - 1].day)}`}
            graphic={change !== null && <span className="hidden w-16 shrink-0 sm:block"><Sparkline points={sessions.flatMap(({ day, score }) => (score ? [{ x: day, y: score }] : []))} /></span>}
            value={best.reps > 0 ? <span className="block sm:min-w-20">{formatSet(lift.kind, best)}</span> : undefined}
            valueDetail={change !== null && formatChange(change)}
          />
        )}
      </RowList>
      {compared > 0 && <p className="type-caption mt-3 text-pretty">Best set in the range, and the change from its first sessions to its last.</p>}
    </Section>
  );
}

export default function DataroomTraining() {
  return <DataroomPage title="Training" empty={EMPTY}>{view => <TrainingSections {...view} />}</DataroomPage>;
}
