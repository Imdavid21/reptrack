import { useMemo } from 'react';
import { BarList } from '@/components/dataroom/Bars';
import { DataroomPage, type DataroomView } from '@/components/dataroom/DataroomPage';
import { MetricExplorer, type Metric } from '@/components/dataroom/MetricExplorer';
import { Row } from '@/components/dataroom/Rows';
import { Columns, Section } from '@/components/dataroom/Section';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { describeDifference } from '@/lib/dataroom/activity';
import { formatFixed, formatMinutes, formatNumber, plural } from '@/lib/dataroom/format';
import { dayLabel } from '@/lib/dataroom/records';
import { daysWith, domainPerDay, formatSpan, spanDays, sumIn } from '@/lib/dataroom/ranges';
import { activeMinutes, dayKinds, describeActiveGrowth, describeRestChange, lastRestDay, loggedNights, longestRun, nightsByLength, recentLoad, restPerWeek } from '@/lib/dataroom/recovery';

/** With fewer nights their lengths say nothing about a usual night. */
const ENOUGH_NIGHTS = 7;

const hours = (minutes: number) => formatFixed(minutes / 60, 1);

function RecoverySections({ timeline, goals, span, bars, byWeek, before, period }: DataroomView) {
  const { days, domains, workoutCounts, trainingMinutes } = timeline;
  const nights = useMemo(() => loggedNights(timeline, span), [timeline, span]);
  const rest = restPerWeek(timeline, span);

  const metrics = useMemo<Metric[]>(() => {
    const goal = goals.sleepHours;
    const sleep = nights.length ? nights.reduce((total, night) => total + night, 0) / nights.length : null;
    const active = activeMinutes(timeline, span), activeTotal = active.lifting + active.other;
    return [
      {
        label: 'Sleep a night', chart: `Hours of sleep a night, by ${byWeek ? 'week' : 'day'}`, unit: 'h', format: value => formatFixed(value, 1),
        value: sleep, goal, context: goal ? `goal ${formatNumber(goal, 1)} h` : undefined,
        marks: bars.map(bar => {
          const logged = daysWith(domains.sleep.counts, bar);
          return { ...bar, value: domainPerDay(timeline, 'sleep', bar), note: logged ? (byWeek ? `${plural(logged, 'night')} logged` : 'the night before') : undefined };
        }),
        summary: sleep === null ? 'Log sleep on Today and it appears here.' : `${nights.length} of ${spanDays(span)} nights logged${goal ? `, ${describeGap(sleep, goal)}` : ''}`,
      },
      {
        label: 'Rest days a week', chart: byWeek ? 'Rest days from lifting, by week' : 'Rest days from lifting in the 7 days up to each date', format: value => formatNumber(value, 1),
        value: rest, context: 'from lifting',
        marks: bars.map(bar => {
          const kinds = dayKinds(timeline, { from: Math.max(0, bar.to - 6), to: bar.to });
          return { ...bar, value: rest !== null && kinds ? kinds.active + kinds.rest : null, note: kinds?.active ? `${kinds.active} with other activity` : undefined };
        }),
        summary: rest === null ? 'Counted once lifting has been logged for a week.' : !byWeek ? 'Each bar counts the 7 days up to that date' : describeRestChange(timeline, span, before, period) ?? 'Days without a workout',
      },
      {
        label: 'Active time a week', chart: `Hours of lifting and other activity, by ${byWeek ? 'week' : 'day'}`, unit: 'h', format: value => formatFixed(value, 1),
        value: activeTotal ? activeTotal / 60 : null, context: active.lifting && active.other ? `${hours(active.lifting)} h lifting` : undefined,
        marks: bars.map(bar => {
          const lifting = sumIn(trainingMinutes, bar), other = sumIn(domains.activity.amounts, bar), untimed = !lifting && sumIn(workoutCounts, bar);
          const note = untimed ? plural(untimed, 'untimed workout') : lifting && other ? `${hours(lifting)} h lifting` : lifting ? 'all lifting' : other ? 'no lifting' : undefined;
          return { ...bar, value: lifting + other ? (lifting + other) / 60 : null, note };
        }),
        summary: describeActiveGrowth(timeline, span, before, period) ?? 'Lifting, walks, rides and other activity',
      },
    ];
  }, [timeline, goals, nights, rest, span, bars, byWeek, before, period, domains, workoutCounts, trainingMinutes]);

  return (
    <>
      <MetricExplorer days={days} span={span} metrics={metrics} />
      <Columns>
        {nights.length >= ENOUGH_NIGHTS && <NightLengths nights={nights} goal={goals.sleepHours} possible={spanDays(span)} />}
        {rest !== null && <Rest timeline={timeline} span={span} />}
        <LastWeek timeline={timeline} />
      </Columns>
    </>
  );
}

/** "48 min under the goal" */
function describeGap(sleep: number, goal: number): string {
  const minutes = Math.round((sleep - goal) * 60);
  return Math.abs(minutes) < 5 ? 'right at the goal' : `${formatMinutes(Math.abs(minutes))} ${minutes < 0 ? 'under' : 'over'} the goal`;
}

function NightLengths({ nights, goal, possible }: { nights: number[]; goal: number | null; possible: number }) {
  const reached = goal && nights.filter(night => night >= goal).length;
  return (
    <Section title="How long you slept" link={{ to: '/app/dataroom/history?show=sleep', label: 'Edit in History' }} note={reached === null ? undefined : `${reached} of ${nights.length} nights reached ${formatNumber(goal, 1)} h.`}>
      <div className="surface-card px-4 py-3">
        <BarList label="Nights by length" bars={nightsByLength(nights).map(({ label, nights: count }) => ({ label, value: count, text: String(count) }))} />
      </div>
      {nights.length < possible / 2 && <p className="type-caption mt-3 text-pretty">Most nights are not logged, so this may not be your usual sleep. Add them on Today, or later in History.</p>}
    </Section>
  );
}

function Rest({ timeline, span }: Pick<DataroomView, 'timeline' | 'span'>) {
  const { days, workoutCounts } = timeline;
  const today = days.length - 1;
  const kinds = dayKinds(timeline, span), run = longestRun(workoutCounts, span), last = lastRestDay(timeline);
  // Without a workout or an activity there is nothing to tell apart.
  if (!kinds || !(kinds.lifting + kinds.active)) return null;
  return (
    <Section title="Rest" className="lg:row-span-2" link={{ to: '/app/dataroom/activity', label: 'Activity' }} note={`${kinds.active + kinds.rest} of ${plural(kinds.lifting + kinds.active + kinds.rest, 'day')} without lifting.${workoutCounts[today] ? '' : ' Today is not counted yet.'}`}>
      <div className="surface-card divide-y divide-border">
        <div className="px-4 py-3">
          <BarList label="Days by what was logged" bars={[['Lifting', kinds.lifting], ['Only other activity', kinds.active], ['Neither', kinds.rest]].map(([label, count]) => ({ label: String(label), value: Number(count), text: String(count) }))} />
        </div>
        {run && spanDays(run) > 1 && <Row title="Most days of lifting in a row" detail={formatSpan(days, run)} value={plural(spanDays(run), 'day')} />}
        {run && last !== null && <Row title="Last day without lifting" detail={last === today - 1 ? 'yesterday' : `${today - last} days ago`} value={dayLabel(days, last)} />}
      </div>
    </Section>
  );
}

function LastWeek({ timeline }: { timeline: BodyTimeline }) {
  const load = recentLoad(timeline);
  if (!load) return null;
  const { week, usual } = load;
  return (
    <Section title="Last 7 days" note="Usually means an average week of the 4 weeks before." link={{ to: '/app/dataroom/training', label: 'Training' }}>
      <div className="surface-card divide-y divide-border">
        <Row title="Sets" detail={`usually ${formatNumber(usual.sets)}`} value={formatNumber(week.sets)} valueDetail={describeDifference(week.sets, usual.sets)} />
        <Row title="Active time" detail={`usually ${formatMinutes(usual.minutes)}`} value={formatMinutes(week.minutes)} valueDetail={describeDifference(week.minutes, usual.minutes)} />
        <Row title="Rest days from lifting" detail={`usually ${formatNumber(usual.restDays, 1)}`} value={formatNumber(week.restDays)} />
      </div>
    </Section>
  );
}

export default function DataroomRecovery() {
  return <DataroomPage title="Recovery" empty="Log sleep on Today or finish a workout and it appears here.">{view => <RecoverySections {...view} />}</DataroomPage>;
}
