import { Fragment, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DataroomPage, type DataroomView } from '@/components/dataroom/DataroomPage';
import { Figures } from '@/components/dataroom/Figures';
import { MetricExplorer, type Metric } from '@/components/dataroom/MetricExplorer';
import { Row, RowList } from '@/components/dataroom/Rows';
import { Section } from '@/components/dataroom/Section';
import type { ChartMark } from '@/components/dataroom/TimeChart';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import type { BodyTimeline, LiftTrack } from '@/lib/avatar/timeline';
import { formatChange, formatNumber, joinNames, plural } from '@/lib/dataroom/format';
import { exercisePath, findLift, formatHold, formatSet, liftChange, liftSessions, SCORES, workoutPath, type LiftSession } from '@/lib/dataroom/lifts';
import { comparedWith, type Span } from '@/lib/dataroom/ranges';
import { averageTotal, closestVariation, dayLabel, describeBefore, formatSets, judged, recordSteps, sessionTotal, topSet, unbroken } from '@/lib/dataroom/records';
import { getCanonicalName } from '@/lib/exerciseMatching';

function LiftSections({ lift, ...view }: DataroomView & { lift: LiftTrack }) {
  const { timeline, span, period } = view;
  const { days } = timeline;
  const sessions = useMemo(() => liftSessions(lift), [lift]);
  const inRange = sessions.filter(inside(span));
  const once = sessions.length === 1;
  return (
    <>
      {inRange.length > 1 && <Course {...view} lift={lift} />}
      {inRange.length < 2 && !once && <p className="surface-card p-4 text-sm font-medium">{inRange.length ? `Done once in the last ${period}, on ${dayLabel(days, inRange[0].day)}.` : `Nothing in the last ${period}. Last done ${dayLabel(days, sessions[sessions.length - 1].day)}.`}</p>}
      {/* The second row takes the height the long list leaves over, so the left column stays together. */}
      <div className="grid gap-10 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start">
        {!once && <Progress {...view} lift={lift} sessions={sessions} />}
        <Section title="Sessions" note={once && 'Done once so far.'} className="lg:row-span-2">
          <SessionList days={days} lift={lift} sessions={sessions} />
        </Section>
        <Trains timeline={timeline} lift={lift} />
      </div>
    </>
  );
}

const inside = ({ from, to }: Span) => ({ day }: { day: number }) => day >= from && day <= to;
const opening = (sentence: string | null) => sentence && sentence[0].toUpperCase() + sentence.slice(1);

/** How the lift went over the range. Takes at least two sessions. */
function Course({ timeline: { days }, span, bars, byWeek, before, period, lift }: DataroomView & { lift: LiftTrack }) {
  const metrics = useMemo<Metric[]>(() => {
    // A lift with a load can have a range without one, which is then judged by its reps.
    const shown = judged({ ...lift, sets: lift.sets.filter(inside(span)) });
    const { kind } = shown;
    const sessions = liftSessions(shown), earlier = before ? liftSessions({ ...shown, sets: lift.sets.filter(inside(before)) }) : [];
    const point = ({ day }: LiftSession, value: number, note: string): ChartMark => ({ from: day, to: day, value, note });
    const count = (list: LiftSession[]) => list.reduce((sum, session) => sum + session.sets.length, 0);
    const compared = (value: number | null, earlierValue: number | null | undefined) => opening(comparedWith(value, earlierValue ?? null, period)) ?? `${plural(sessions.length, 'session')} in the last ${period}`;

    const scored = sessions.flatMap(session => (session.score ? [{ ...session, score: session.score }] : []));
    const best = scored.reduce((top, session) => (session.score > top.score ? session : top), scored[0]);
    const byLoad = kind !== 'reps' && kind !== 'timed';
    const score: Metric = {
      ...SCORES[kind], kind: 'line', chart: `${SCORES[kind].label} at each session`,
      value: best?.score ?? null, context: best && `best, ${unbroken(dayLabel(days, best.day))}`,
      marks: scored.map(session => point(session, session.score, byLoad ? `from ${formatSet(kind, session.best)}` : plural(session.sets.length, 'set'))),
      summary: byLoad ? `The most you could lift once, ${kind === 'weight' ? 'from your sets' : 'body included'}` : `The ${kind === 'timed' ? 'longest hold' : 'best set'} of each session`,
    };
    const sets: Metric = {
      label: 'Sets', chart: `Sets, by ${byWeek ? 'week' : 'day'}`,
      value: count(sessions), context: `in ${plural(sessions.length, 'session')}`,
      marks: bars.map(bar => { const list = sessions.filter(inside(bar)); return { ...bar, value: count(list) || null, note: list.length > 1 ? plural(list.length, 'session') : undefined }; }),
      summary: compared(count(sessions), count(earlier)),
    };
    if (!byLoad) {
      const format = kind === 'timed' ? formatHold : formatNumber;
      const totals: Metric = {
        label: kind === 'timed' ? 'Time a session' : 'Reps a session', kind: 'line', chart: `${kind === 'timed' ? 'Time' : 'Reps'} at each session`, format,
        value: averageTotal(sessions), context: `in ${plural(scored.length, 'session')}`,
        marks: scored.map(session => point(session, sessionTotal(session), plural(session.sets.length, 'set'))),
        summary: compared(averageTotal(sessions), averageTotal(earlier)),
      };
      return kind === 'timed' ? [score, totals] : [score, totals, sets];
    }
    const heaviest = topSet(kind, sessions.flatMap(session => session.sets)), heaviestEarlier = topSet(kind, earlier.flatMap(session => session.sets));
    const label = kind === 'assisted' ? 'Least help' : 'Heaviest set';
    return [score, {
      label, kind: 'line', chart: `${label} at each session`, unit: 'kg', format: value => `${kind === 'added' && value ? '+' : ''}${formatNumber(value, 2)}`,
      value: heaviest?.weight ?? null, context: heaviest ? `${plural(heaviest.reps, 'rep')}, ${unbroken(dayLabel(days, heaviest.day))}` : undefined,
      marks: sessions.flatMap(session => { const top = topSet(kind, session.sets); return top ? [point(session, top.weight, plural(top.reps, 'rep'))] : []; }),
      summary: compared(heaviest?.weight ?? null, heaviestEarlier?.weight),
    }, sets];
  }, [days, span, bars, byWeek, before, period, lift]);
  return <MetricExplorer days={days} span={span} metrics={metrics} />;
}

function Progress({ timeline: { days }, span, period, lift, sessions }: DataroomView & { lift: LiftTrack; sessions: LiftSession[] }) {
  const step = recordSteps(lift).at(-1);
  const change = liftChange(sessions, span);
  if (!step) return null;
  return (
    <Section title="Progress">
      <Figures items={[
        { value: formatSet(lift.kind, step.set), label: 'Record', detail: [dayLabel(days, step.set.day), step.before && describeBefore(lift.kind, days, step.before)].filter(Boolean).join(', ') },
        change === null
          ? { value: formatNumber(sessions.length), label: 'Sessions', detail: `since ${dayLabel(days, sessions[0].day)}` }
          : { value: formatChange(change), label: `Change in ${period === 'year' ? 'a year' : period}`, detail: `${SCORES[lift.kind].label}, first sessions to last` },
      ]} />
    </Section>
  );
}

function SessionList({ days, lift, sessions }: { days: string[]; lift: LiftTrack; sessions: LiftSession[] }) {
  const raised = new Set(recordSteps(lift).flatMap(({ set, before }) => (before ? [set.day] : [])));
  return (
    <RowList name="sessions" items={[...sessions].reverse()} keyOf={session => String(session.day)}>
      {session => {
        const top = topSet(lift.kind, session.sets) ?? session.best;
        return (
          <Row
            to={session.workoutId && workoutPath(session.workoutId)}
            title={dayLabel(days, session.day)}
            detail={session.sets.length > 1 ? <InGroups groups={formatSets(lift.kind, session.sets)} /> : '1 set'}
            value={top.reps > 0 ? formatSet(lift.kind, top) : undefined}
            valueDetail={raised.has(session.day) && 'record'}
          />
        );
      }}
    </RowList>
  );
}

/** Facts on one line that breaks between them, not inside one. */
const InGroups = ({ groups }: { groups: string[] }) => <>{groups.map((group, i) => <Fragment key={i}>{i > 0 && ' | '}<span className="inline-block">{group}</span></Fragment>)}</>;

function Trains({ timeline, lift }: { timeline: BodyTimeline; lift: LiftTrack }) {
  const variation = useMemo(() => { const found = closestVariation(timeline, lift); return found && judged(found); }, [timeline, lift]);
  if (!lift.regions.length && !variation) return null;
  const record = variation && recordSteps(variation).at(-1)?.set;
  return (
    <Section title="What it trains" note={describeMuscles(lift)}>
      {variation && (
        <div className="surface-card overflow-hidden">
          <Row to={exercisePath(variation.exercise)} title={<span className="whitespace-normal">{variation.exercise}</span>} detail="Closest variation" value={record && formatSet(variation.kind, record)} valueDetail={record && dayLabel(timeline.days, record.day)} />
        </div>
      )}
    </Section>
  );
}

function describeMuscles({ regions }: LiftTrack): string | undefined {
  if (!regions.length) return undefined;
  const share = (fraction: number) => (fraction === 1 ? 'in full' : `${Math.round(fraction * 100)}%`);
  return `Each set counts ${joinNames(regions.map(({ region, fraction }) => `${share(fraction)} for the ${region.toLowerCase()}`))}.`;
}

function NeverLogged() {
  return (
    <div className="surface-card p-5">
      <h2 className="text-lg font-bold">You have not logged this exercise yet</h2>
      <p className="type-supporting mt-1">Its sets and records appear here once you do.</p>
      <Link to="/app/dataroom/records" className="btn-brutalist mt-4 inline-flex items-center">See all records</Link>
    </div>
  );
}

function ExerciseSections({ exercise, ...view }: DataroomView & { exercise: string }) {
  const { timeline } = view;
  const lift = useMemo(() => { const found = findLift(timeline, exercise); return found && judged(found); }, [timeline, exercise]);
  return lift ? <LiftSections {...view} lift={lift} /> : <NeverLogged />;
}

export default function DataroomExercise() {
  const { exercise = '' } = useParams();
  const { timeline } = useBodyTimeline();
  const lift = timeline && findLift(timeline, exercise);
  /** A lift done on a single day looks the same in every range. */
  const hasRange = !timeline || Boolean(lift?.sets.some(set => set.day !== lift.sets[0].day));
  return (
    <DataroomPage title={lift?.exercise ?? getCanonicalName(exercise)} range={hasRange} empty="Log a workout with this exercise and its sets and records appear here.">
      {view => <ExerciseSections {...view} exercise={exercise} />}
    </DataroomPage>
  );
}
