import { useMemo, useState } from 'react';
import { addWeeks, format } from 'date-fns';
import { DataroomPage, type DataroomView } from '@/components/dataroom/DataroomPage';
import { MetricExplorer, type Metric } from '@/components/dataroom/MetricExplorer';
import { Row, RowList } from '@/components/dataroom/Rows';
import { Columns, Section } from '@/components/dataroom/Section';
import { MeasurementsSheet } from '@/components/health/MeasurementsSheet';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { formatFixed, formatNumber, formatSigned, plural, withUnit } from '@/lib/dataroom/format';
import { dayLabel } from '@/lib/dataroom/records';
import { formatSpan } from '@/lib/dataroom/ranges';
import { weightChange, weightOutlook, type WeightChange } from '@/lib/dataroom/weight';

function BodySections({ timeline, span }: DataroomView) {
  const { days, weight, weighIns, bodyFat, checkins, goal } = timeline;
  const last = days.length - 1;

  const metrics = useMemo<Metric[]>(() => {
    const inRange = weighIns.filter(item => item.day >= span.from && item.day <= span.to);
    const since = (values: ArrayLike<number>, unit: string) => inRange.length > 1 && `${formatSigned(values[last] - values[inRange[0].day], 1)} ${unit} since ${dayLabel(days, inRange[0].day)}`;
    const measured = new Map(checkins.flatMap(checkin => (checkin.bodyFatPercent === null ? [] : [[checkin.day, checkin.bodyFatPercent]])));
    const fatDays = [...new Set([...inRange.map(item => item.day), ...[...measured.keys()].filter(day => day >= span.from)])].sort((a, b) => a - b);
    return [
      {
        label: 'Weight', chart: 'Weight, 7-day average', kind: 'line', unit: 'kg', format: value => formatFixed(value, 1),
        value: weighIns.length ? weight[last] : null,
        context: goal ? `goal ${formatNumber(goal.weightKg, 1)} kg` : '7-day average',
        goal: goal?.weightKg,
        marks: inRange.map(({ day, kg }) => ({ from: day, to: day, value: weight[day], note: `weighed ${formatNumber(kg, 2)} kg` })),
        dots: inRange.map(({ day, kg }) => ({ day, value: kg })),
        summary: since(weight, 'kg') || 'Line: 7-day average. Dots: single weigh-ins.',
      },
      {
        label: 'Body fat', chart: 'Body fat', kind: 'line', unit: '%', format: value => formatFixed(value, 1),
        value: weighIns.length || measured.size ? bodyFat[last] : null,
        context: measured.has(last) ? 'measured today' : 'estimated from weight',
        goal: goal?.bodyFatPercent,
        marks: fatDays.map(day => ({ from: day, to: day, value: bodyFat[day], note: measured.has(day) ? 'measured' : 'estimated' })),
        dots: [...measured].filter(([day]) => day >= span.from).map(([day, value]) => ({ day, value })),
        summary: since(bodyFat, 'points') || 'Estimated from weight between check-ins.',
      },
    ];
  }, [days, weight, weighIns, bodyFat, checkins, goal, span, last]);

  return (
    <>
      <MetricExplorer days={days} span={span} metrics={metrics} />
      <Columns>
        <Pace timeline={timeline} />
        <Measurements timeline={timeline} />
        {weighIns.length > 0 && (
          <Section title="Weigh-ins" link={{ to: '/app/dataroom/history', label: 'Edit in History' }}>
            <RowList name="weigh-ins" items={[...weighIns].reverse()} keyOf={item => String(item.day)} initial={5}>
              {item => <Row title={formatSpan(days, { from: item.day, to: item.day })} value={`${formatNumber(item.kg, 2)} kg`} />}
            </RowList>
          </Section>
        )}
      </Columns>
    </>
  );
}

function Pace({ timeline }: { timeline: BodyTimeline }) {
  const { weight, weighIns, goal, days } = timeline;
  if (!weighIns.length) return null;
  const last = days.length - 1, first = weighIns[0].day;
  const windows = [
    { title: 'Last 4 weeks', change: weightChange(timeline, 28) },
    { title: 'Last 3 months', change: weightChange(timeline, 90) },
    { title: 'Last 6 months', change: weightChange(timeline, 180) },
    { title: `Since ${dayLabel(days, first)}`, change: weightChange(timeline, last - first) },
  ].filter((item): item is { title: string; change: WeightChange } => item.change !== null);
  if (!windows.length) return null;
  const outlook = windows.find(item => item.change.days === 90) ?? windows[windows.length - 1];
  return (
    <Section title="Pace" note={goal && describeOutlook(weight[last], goal.weightKg, outlook.change)}>
      <div className="surface-card divide-y divide-border">
        {windows.map(({ title, change }) => <Row key={title} title={title} value={`${formatSigned(change.kg, 1)} kg`} valueDetail={`${formatSigned(change.perWeek, 2)} kg a week`} />)}
      </div>
    </Section>
  );
}

function describeOutlook(current: number, goalKg: number, recent: WeightChange): string {
  const outlook = weightOutlook(current, goalKg, recent.perWeek);
  const left = `${formatFixed(Math.abs(current - goalKg), 1)} kg`, goal = `${formatNumber(goalKg, 1)} kg`;
  const period = recent.days === 90 ? 'the last 3 months' : `the last ${plural(Math.round(recent.days / 7), 'week')}`;
  if (outlook.state === 'reached') return `You are at your goal of ${goal}.`;
  if (outlook.state === 'steady') return `Steady over ${period}, with ${left} to go to ${goal}.`;
  if (outlook.state === 'away') return `Moving away from ${goal} over ${period}, with ${left} to go.`;
  if (outlook.weeks > 104) return `Moving slowly toward ${goal}, with ${left} to go.`;
  return `At the pace of ${period} you reach ${goal} around ${format(addWeeks(new Date(), outlook.weeks), 'MMM yyyy')}.`;
}

const TAPE = [
  ['waist', 'Waist'], ['chest', 'Chest'], ['armLeft', 'Left arm'], ['armRight', 'Right arm'], ['forearmLeft', 'Left forearm'], ['forearmRight', 'Right forearm'],
  ['thighLeft', 'Left thigh'], ['thighRight', 'Right thigh'], ['calfLeft', 'Left calf'], ['calfRight', 'Right calf'], ['neck', 'Neck'], ['wrist', 'Wrist'],
] as const;

function Measurements({ timeline: { checkins, days } }: { timeline: BodyTimeline }) {
  const [isMeasuring, setIsMeasuring] = useState(false);
  const readings = (unit: string, digits: number, read: (checkin: BodyTimeline['checkins'][number]) => number | null | undefined) => {
    const found = checkins.flatMap(checkin => { const value = read(checkin); return value ? [{ day: checkin.day, value }] : []; });
    const latest = found.at(-1);
    return latest && {
      value: withUnit(formatNumber(latest.value, 1), unit), date: dayLabel(days, latest.day),
      change: found.length > 1 ? `${formatSigned(latest.value - found[0].value, digits)} ${unit === '%' ? 'points' : unit} since ${dayLabel(days, found[0].day)}` : 'measured once',
    };
  };
  const rows = [
    ...TAPE.map(([part, label]) => ({ label, reading: readings('cm', 1, checkin => checkin.girths[part]) })),
    { label: 'Body fat', reading: readings('%', 1, checkin => checkin.bodyFatPercent) },
  ].filter(row => row.reading);
  const inches = checkins.filter(checkin => checkin.convertedFromInches);
  return (
    <Section title="Measurements" className="lg:row-span-2" note={rows.length ? undefined : 'Measure your waist, chest, arms and legs to follow them here. Your 3D body takes its shape from them.'} action={{ label: 'Add measurements', onClick: () => setIsMeasuring(true) }}>
      {rows.length > 0 && (
        <div className="surface-card divide-y divide-border">
          {rows.map(({ label, reading }) => reading && <Row key={label} title={label} detail={reading.date} value={reading.value} valueDetail={reading.change} />)}
        </div>
      )}
      {inches.length > 0 && <p className="type-caption mt-3 text-pretty">{inches.map(checkin => dayLabel(days, checkin.day)).join(' and ')}: the saved sizes only fit a body in inches, so they are shown converted to centimetres.</p>}
      <MeasurementsSheet open={isMeasuring} onOpenChange={setIsMeasuring} />
    </Section>
  );
}

export default function DataroomBody() {
  return <DataroomPage title="Body" empty="Log your weight or measurements on Today and they appear here.">{view => <BodySections {...view} />}</DataroomPage>;
}
