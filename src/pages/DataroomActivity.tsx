import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MiniBars } from '@/components/dataroom/Bars';
import { DataroomPage, type DataroomView } from '@/components/dataroom/DataroomPage';
import { NothingLogged } from '@/components/dataroom/DataroomStates';
import { MetricExplorer, type Metric } from '@/components/dataroom/MetricExplorer';
import { Row, RowList } from '@/components/dataroom/Rows';
import { Columns, Section } from '@/components/dataroom/Section';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import type { LoggedActivity } from '@/lib/avatar/timeline';
import { activityEnergy, activityName, byType, describeDistances, describeGrowth, describeSessions, describeSpeed, readTimings, weekly, type Timing, type TimingRow, type Weekly } from '@/lib/dataroom/activity';
import { formatDay, formatMinutes, formatNumber, formatSigned, plural } from '@/lib/dataroom/format';
import { daysWith, formatSpan, spanDays, sumIn, type Span } from '@/lib/dataroom/ranges';
import { fetchAllRows } from '@/lib/supabasePaging';

const within = (activities: LoggedActivity[], { from, to }: Span) => activities.filter(({ day }) => day >= from && day <= to);
const kilometres = (km: number) => `${formatNumber(km, 1)} km`;

/** Which activities have an entered time. The page does not wait for it, because only speeds and the word "about" depend on it. */
function useTimings() {
  const { user } = useAuth();
  const { data } = useQuery({
    enabled: !!user, staleTime: 2 * 60_000,
    queryKey: ['manual-burns', user?.id, 'timings'],
    queryFn: () => fetchAllRows<TimingRow>((from, to) => supabase.from('calorie_burns')
      .select('id,intensity_source,calculation_inputs').eq('user_id', user!.id).eq('source', 'manual').order('id').range(from, to)),
  });
  return useMemo(() => readTimings(data ?? []), [data]);
}

function ActivitySections({ timeline, span, bars, byWeek, before, period }: DataroomView) {
  const { days, activities, distanceKm, domains: { activity } } = timeline;
  const timings = useTimings();
  const first = activities[0].day, last = activities[activities.length - 1].day;

  /** The chart starts with the first activity: the time before it was not logged, so an empty stretch would look like sitting still. */
  const shown = useMemo<Span>(() => ({ from: Math.max(span.from, first), to: span.to }), [span, first]);
  const steps = useMemo(() => bars.filter(bar => bar.to >= shown.from).map(bar => ({ from: Math.max(bar.from, shown.from), to: bar.to })), [bars, shown]);

  const metrics = useMemo<Metric[]>(() => {
    const inSteps = steps.map(step => within(activities, step));
    const active = daysWith(activity.counts, shown);
    /** `size` is how much of the logged unit makes one of the shown unit. */
    const metric = (values: ArrayLike<number>, size: number, context: (average: Weekly) => string, describe = describeSessions) => {
      const average = weekly(values, span);
      return {
        value: average && average.perWeek / size, context: average ? context(average) : undefined,
        marks: steps.map((step, i) => ({ ...step, value: sumIn(values, step) / size || null, note: describe(inSteps[i]) || undefined })),
        summary: average ? describeGrowth(values, span, before, period) ?? `Active on ${active} of ${plural(spanDays(shown), 'day')}` : `Last activity ${formatDay(days[last])}`,
      };
    };
    const total = (show: (value: number) => string) => ({ total, counted }: Weekly) => {
      if (spanDays(counted) < 7) return `since ${formatDay(days[counted.from])}`;
      if (spanDays(span) === 7) return `${show(total / 7)} a day`;
      return `${show(total)} ${counted.from > span.from ? `since ${formatDay(days[counted.from])}` : period === 'year' ? 'in a year' : `in ${period}`}`;
    };
    const chart = byWeek ? 'by week' : 'by day';
    return [
      { label: 'Time a week', chart: `Hours of activity, ${chart}`, format: value => formatMinutes(value * 60), tick: value => `${formatNumber(value, 1)} h`, ...metric(activity.amounts, 60, total(formatMinutes)) },
      { label: 'Distance a week', chart: `Kilometres, ${chart}`, unit: 'km', format: value => formatNumber(value, 1), ...metric(distanceKm, 1, total(value => `${formatNumber(value, value < 10 ? 1 : 0)} km`), describeDistances) },
      { label: 'Sessions a week', chart: `Sessions, ${chart}`, format: value => formatNumber(value, 1), ...metric(activity.counts, 1, ({ counted }) => `on ${active} of ${plural(spanDays(counted), 'day')}`) },
      { label: 'Energy a week', chart: `Estimated energy, ${chart}`, unit: 'kcal', ...metric(activityEnergy(timeline), 1, () => 'estimate') },
    ];
  }, [timeline, days, activities, activity, distanceKm, last, span, shown, steps, byWeek, before, period]);

  const inRange = within(activities, shown);
  return (
    <>
      <MetricExplorer days={days} span={shown} metrics={metrics} />
      <Columns>
        {inRange.length > 0 && <Types activities={inRange} steps={steps} days={days} timings={timings} />}
        {inRange.length > 0 && <Sessions activities={inRange} days={days} timings={timings} />}
        <AnkleMobility />
      </Columns>
    </>
  );
}

interface ListProps { activities: LoggedActivity[]; days: string[]; timings: Map<string, Timing> }
const isAssumed = (activity: LoggedActivity, timings: Map<string, Timing>) => activity.id !== undefined && timings.get(activity.id) === 'assumed';

function Types({ activities, steps, days, timings }: ListProps & { steps: Span[] }) {
  const types = useMemo(() => byType(activities, timings), [activities, timings]);
  const assumed = activities.filter(activity => isAssumed(activity, timings)).length;
  return (
    <Section title="By type">
      <ul className="surface-card divide-y divide-border">
        {types.map(({ type, sessions, minutes, km, longest, speed }) => {
          const course = steps.map(step => within(activities, step).reduce((total, activity) => total + (activity.type === type ? activity.minutes : 0), 0) || null);
          return (
            <li key={type}>
              <Row title={activityName(type)} detail={plural(sessions, 'session')} value={formatMinutes(minutes)} valueDetail={km ? kilometres(km) : undefined} />
              <div className="space-y-2 px-4 pb-3">
                {steps.length > 7 && course.filter(Boolean).length > 2 && <MiniBars className="h-8" values={course} />}
                <p className="type-caption tabular-nums">
                  {[`${km ? `Farthest ${kilometres(longest.km)}` : `Longest ${formatMinutes(longest.minutes)}`}, ${formatDay(days[longest.day])}`, speed !== null && `${describeSpeed(type, speed)} on average`].filter(Boolean).join(' | ')}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {assumed > 0 && <p className="type-caption mt-3 text-pretty">{assumed === activities.length ? 'Times are worked out from the distance.' : `The time of ${assumed} of ${plural(activities.length, 'session')} is worked out from the distance.`}{types.some(({ speed }) => speed !== null) && ' Average speeds leave these out.'}</p>}
    </Section>
  );
}

function Sessions({ activities, days, timings }: ListProps) {
  const items = useMemo(() => [...activities].reverse(), [activities]);
  return (
    <Section title="Sessions" link={{ to: '/app/dataroom/history?show=activity', label: 'Edit in History' }}>
      <RowList name="sessions" items={items} keyOf={item => item.id ?? `${item.day} ${item.type}`} initial={6}>
        {item => (
          <Row
            title={activityName(item.type)}
            detail={formatSpan(days, { from: item.day, to: item.day })}
            value={`${isAssumed(item, timings) ? 'about ' : ''}${formatMinutes(item.minutes)}`}
            valueDetail={[item.km > 0 && kilometres(item.km), item.calories > 0 && `about ${formatNumber(item.calories)} kcal`].filter(Boolean).join(' | ')}
          />
        )}
      </RowList>
    </Section>
  );
}

const KNEES = [['knee_to_wall_left_cm', 'Left'], ['knee_to_wall_right_cm', 'Right']] as const;

/** Entered with the body measurements, and by most people never. */
function AnkleMobility() {
  const { user } = useAuth();
  const { data = [] } = useQuery({
    enabled: !!user, staleTime: 2 * 60_000,
    queryKey: ['dataroom-mobility', user?.id, 'knee to wall'],
    queryFn: () => fetchAllRows((from, to) => supabase.from('mobility_assessments')
      .select('assessment_date,knee_to_wall_left_cm,knee_to_wall_right_cm').eq('user_id', user!.id).order('assessment_date').order('id').range(from, to)),
  });
  const sides = KNEES.map(([field, title]) => ({ title, readings: data.flatMap(row => (Number(row[field]) > 0 ? [{ date: row.assessment_date, cm: Number(row[field]) }] : [])) })).filter(side => side.readings.length);
  if (!sides.length) return null;
  return (
    <Section title="Ankle mobility" note="How far the toes can be from the wall while the knee touches it, heel down.">
      <div className="surface-card divide-y divide-border">
        {sides.map(({ title, readings }) => {
          const start = readings[0], latest = readings[readings.length - 1];
          return <Row key={title} title={title} detail={formatDay(latest.date)} value={`${formatNumber(latest.cm, 1)} cm`} valueDetail={readings.length > 1 ? `${formatSigned(latest.cm - start.cm, 1)} cm since ${formatDay(start.date)}` : 'measured once'} />;
        })}
      </div>
    </Section>
  );
}

const EMPTY = 'Log a walk, ride or run on Today and it appears here.';

export default function DataroomActivity() {
  return <DataroomPage title="Activity" empty={EMPTY}>{view => (view.timeline.activities.length ? <ActivitySections {...view} /> : <NothingLogged>{EMPTY}</NothingLogged>)}</DataroomPage>;
}
