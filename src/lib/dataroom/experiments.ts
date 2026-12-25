/** What an experiment can follow, before it started and since. */
import { dayNumber, type BodyTimeline } from '@/lib/avatar/timeline';
import { dailyAverage } from './energy';
import { formatNumber, withUnit } from './format';
import { daysWith, domainPerDay, spanDays, sumIn, type Span } from './ranges';

export interface Measure {
  /** Saved as the metric of an experiment. */
  name: string;
  /** "a night", "a day" or "a week". */
  per?: string;
  unit?: string;
  digits: number;
  /** Other words for it in experiments that were saved with free text. */
  words: RegExp;
  read: (timeline: BodyTimeline, span: Span) => number | null;
}

/** Null when nothing of the kind had been logged by then, because that is not the same as none. */
const perWeek = (total: number, counts: Uint8Array | Uint16Array, span: Span) => (counts.subarray(0, span.to + 1).some(Boolean) ? total / spanDays(span) * 7 : null);

/** The first whose words fit names an experiment saved with free text, so the order matters. */
export const MEASURES: readonly Measure[] = [
  { name: 'Weight', unit: 'kg', digits: 1, words: /weight/, read: ({ domains, weight }, span) => (daysWith(domains.weight.counts, span) ? weight[span.to] : null) },
  { name: 'Sleep', per: 'a night', unit: 'h', digits: 1, words: /sleep/, read: (timeline, span) => domainPerDay(timeline, 'sleep', span) },
  { name: 'Calories', per: 'a day', unit: 'kcal', digits: 0, words: /calorie|intake/, read: (timeline, span) => dailyAverage(timeline, 'calories', span) },
  { name: 'Protein', per: 'a day', unit: 'g', digits: 0, words: /protein/, read: (timeline, span) => dailyAverage(timeline, 'protein', span) },
  { name: 'Water', per: 'a day', unit: 'L', digits: 1, words: /water/, read: (timeline, span) => dailyAverage(timeline, 'water', span) },
  { name: 'Workouts', per: 'a week', digits: 1, words: /workout|session/, read: ({ workoutCounts }, span) => perWeek(sumIn(workoutCounts, span), workoutCounts, span) },
  { name: 'Sets', per: 'a week', digits: 0, words: /\bsets?\b/, read: ({ domains: { training } }, span) => perWeek(sumIn(training.amounts, span), training.counts, span) },
  { name: 'Volume lifted', per: 'a week', unit: 'kg', digits: 0, words: /volume|tonnage/, read: (timeline, span) => perWeek(weightLifted(timeline, span), timeline.domains.training.counts, span) },
  { name: 'Activity', per: 'a week', unit: 'min', digits: 0, words: /activity|minutes|cardio/, read: ({ domains: { activity } }, span) => perWeek(sumIn(activity.amounts, span), activity.counts, span) },
];

/** Weight times reps over all sets. Help from a machine and holds are no weight that was lifted. */
function weightLifted({ lifts }: BodyTimeline, { from, to }: Span): number {
  let kg = 0;
  for (const { kind, sets } of lifts) {
    if (kind !== 'weight' && kind !== 'added') continue;
    for (const { day, weight, reps } of sets) if (day >= from && day <= to) kg += weight * reps;
  }
  return kg;
}

export const measureOf = (metric: string) => MEASURES.find(({ name }) => name === metric) ?? MEASURES.find(({ words }) => words.test(metric.toLowerCase()));

/** "Sleep a night" */
export const measureLabel = ({ name, per }: Measure) => (per ? `${name} ${per}` : name);
/** "6.4 h" */
export const formatMeasure = ({ unit, digits }: Measure, value: number) => withUnit(formatNumber(value, digits), unit);

/** Days behind one value: enough for a bad night or a heavy week not to decide it. */
const MOST_DAYS = 14;
/** In its first days a change cannot be told from an ordinary good or bad week. */
const FIRST_WEEK = 7;

const dayOf = ({ days }: BodyTimeline, date: string) => dayNumber(date) - dayNumber(days[0]);

/** Weight and sleep are known in the morning. What is counted by day or week still adds up today, so it ends with yesterday. */
const lastDayOf = ({ per }: Measure, today: number) => (per === 'a day' || per === 'a week' ? today - 1 : today);

function readUpTo(measure: Measure, timeline: BodyTimeline, to: number, days = MOST_DAYS): number | null {
  return to < 0 ? null : measure.read(timeline, { from: Math.max(0, to - days + 1), to });
}

/** A measure over the two weeks before something starts on a date that has been reached. Null when nothing was logged in them. */
export const measureBefore = (measure: Measure, timeline: BodyTimeline, startsOn: string) => readUpTo(measure, timeline, lastDayOf(measure, dayOf(timeline, startsOn)));

export interface Comparison {
  before: number | null;
  /** The last two weeks since the start. Null when nothing was logged in them, and during the first week. */
  since: number | null;
  /** Days so far, or until it ended, counting the first. */
  day: number;
  isFirstWeek: boolean;
}

/** An experiment on its last day, or on today while it runs. */
export function compareExperiment(measure: Measure, timeline: BodyTimeline, { startsOn, baseline }: { startsOn: string; baseline: number | null }, until: string): Comparison {
  const start = dayOf(timeline, startsOn), end = dayOf(timeline, until);
  const to = Math.min(end, lastDayOf(measure, timeline.days.length - 1));
  const isFirstWeek = end - start < FIRST_WEEK;
  return {
    before: measureBefore(measure, timeline, startsOn) ?? baseline,
    since: isFirstWeek ? null : readUpTo(measure, timeline, to, Math.min(MOST_DAYS, to - lastDayOf(measure, start))),
    day: end - start + 1, isFirstWeek,
  };
}
