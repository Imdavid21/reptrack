/** Walks, rides, runs and other activity outside the gym. */
import type { BodyTimeline, LoggedActivity } from '@/lib/avatar/timeline';
import { capitalise, formatFixed, formatNumber, plural } from './format';
import { comparedWith, spanDays, sumIn, type Span } from './ranges';

export interface Weekly {
  total: number;
  perWeek: number;
  /** The days that were counted. */
  counted: Span;
}

/** Index of the first day with an entry, or Infinity when there is none. */
export function firstEntry(values: ArrayLike<number>): number {
  for (let day = 0; day < values.length; day++) if (values[day]) return day;
  return Infinity;
}

/**
 * Total and average a week of something logged per day, or null when there is none in the span. Counting starts at the
 * first entry ever: before it nothing was logged, which does not mean that nothing was done. Fewer than seven days count
 * as a whole week, so one walk is not read as seven.
 */
export function weekly(values: ArrayLike<number>, span: Span, since = firstEntry(values)): Weekly | null {
  const counted = { from: Math.max(span.from, since), to: span.to };
  const total = sumIn(values, counted);
  return total ? { total, perWeek: total / Math.max(1, spanDays(counted) / 7), counted } : null;
}

/** "12% less", or null without an amount to hold it against. */
export function describeDifference(value: number, usual: number): string | null {
  if (!usual) return null;
  const change = value / usual - 1;
  return Math.abs(change) < 0.03 ? 'about the same' : `${Math.round(Math.abs(change) * 100)}% ${change > 0 ? 'more' : 'less'}`;
}

/** The newest whole weeks of a span and as many before them, or null for less than four of each, which is mostly chance. */
export function splitWeeks({ from, to }: Span): { weeks: number; newer: Span; older: Span } | null {
  const weeks = Math.floor(spanDays({ from, to }) / 14), middle = to - weeks * 7;
  return weeks < 4 ? null : { weeks, newer: { from: middle + 1, to }, older: { from: middle - weeks * 7 + 1, to: middle } };
}

/**
 * How the weekly average moved: "14% more than in the 3 months before". When the range covers the whole log, its newer
 * weeks are held against its older ones. Null when too little was logged to compare with.
 */
export function describeGrowth(values: ArrayLike<number>, span: Span, before: Span | null, period: string, since = firstEntry(values)): string | null {
  const now = weekly(values, span, since);
  // Today is not over. In a single week, an empty today would read as moving less.
  if (!now || (spanDays(span) <= 7 && !values[span.to])) return null;
  if (before) {
    const earlier = weekly(values, before, since);
    const moved = earlier && spanDays(earlier.counted) >= spanDays(before) / 2 ? comparedWith(now.perWeek, earlier.perWeek, period) : null;
    return moved && capitalise(moved);
  }
  const split = splitWeeks(now.counted);
  const moved = split && describeDifference(sumIn(values, split.newer), sumIn(values, split.older));
  return moved && `Last ${split.weeks} weeks: ${moved} ${moved.startsWith('about') ? 'as' : 'than'} the ${split.weeks} before`;
}

/** Estimated energy of the logged activities, per day. */
export function activityEnergy({ activities, days }: BodyTimeline): Float64Array {
  const calories = new Float64Array(days.length);
  for (const activity of activities) calories[activity.day] += activity.calories;
  return calories;
}

/** How an activity was entered, next to what the timeline holds. */
export interface EntryRow { id: string; intensity_band: string | null; intensity_source: string | null; calculation_inputs: unknown }
export type Timing = 'entered' | 'assumed';

/**
 * Where the minutes of each activity come from. When only a distance is entered, the app fills in the time at a usual
 * pace. Older entries do not say which it was and are missing from the result.
 */
export function readTimings(rows: Omit<EntryRow, 'intensity_band'>[]): Map<string, Timing> {
  return new Map(rows.flatMap(row => {
    // Editing an activity updates its inputs only.
    const source = (row.calculation_inputs as { paceSource?: string } | null)?.paceSource ?? row.intensity_source;
    return source ? [[row.id, source === 'actual_timing' ? 'entered' : 'assumed'] as const] : [];
  }));
}

export interface ActivityType {
  type: string;
  sessions: number;
  minutes: number;
  km: number;
  /** The farthest session, or the one that took longest when none has a distance. The newest of equal ones. */
  longest: LoggedActivity;
  /** Average km/h. Only sessions with an entered time count, because an assumed time would return the assumed pace. */
  speed: number | null;
}

/** One entry per type of activity, most time first. `activities` are oldest first. */
export function byType(activities: LoggedActivity[], timings: Map<string, Timing>): ActivityType[] {
  return [...new Set(activities.map(activity => activity.type))].map(type => {
    const all = activities.filter(activity => activity.type === type);
    const sum = (list: LoggedActivity[], read: 'minutes' | 'km') => list.reduce((total, activity) => total + activity[read], 0);
    const km = sum(all, 'km'), size = km ? 'km' : 'minutes';
    const timed = all.filter(activity => activity.id && timings.get(activity.id) === 'entered' && activity.km && activity.minutes);
    return {
      type, km, sessions: all.length, minutes: sum(all, 'minutes'),
      longest: all.reduce((best, activity) => (activity[size] >= best[size] ? activity : best)),
      speed: timed.length ? sum(timed, 'km') / sum(timed, 'minutes') * 60 : null,
    };
  }).sort((a, b) => b.minutes - a.minutes);
}

/** "18.6 km/h", or "8:08 min/km" for a run. */
export function describeSpeed(type: string, speed: number): string {
  if (type !== 'running') return `${formatFixed(speed, 1)} km/h`;
  const seconds = Math.round(3600 / speed);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min/km`;
}

/** "about 525 kcal", or nothing when there is no estimate */
export const formatEstimate = (kcal: number | null) => (Math.round(kcal ?? 0) ? `about ${formatNumber(Math.round(kcal))} kcal` : undefined);

/** "Walking" */
export const activityName = (type: string) => capitalise(type.toLowerCase().replace(/_/g, ' ')) || 'Activity';

/** What a session of a type that covers a distance is called. */
const NOUNS: Record<string, string> = { walking: 'walk', cycling: 'ride', running: 'run' };

/** "5 walks, 2 rides", or "5 walks, 3 more" for more than two types, which would not fit beside a value. */
export function describeSessions(activities: LoggedActivity[]): string {
  const counts = new Map<string, number>();
  for (const { type } of activities) counts.set(type, (counts.get(type) ?? 0) + 1);
  const named = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([type, count]) => ({ count, text: plural(count, NOUNS[type] ?? `${activityName(type).toLowerCase()} session`) }));
  if (named.length < 3) return named.map(({ text }) => text).join(', ');
  return `${named[0].text}, ${activities.length - named[0].count} more`;
}

/** What was done, or how much of it a total distance leaves out. */
export function describeDistances(activities: LoggedActivity[]): string {
  const covering = activities.filter(({ type }) => type in NOUNS), without = covering.filter(({ km }) => !km).length;
  if (!without) return describeSessions(activities);
  return without === covering.length ? `${describeSessions(covering)}, no distance` : `${without} of ${covering.length} without distance`;
}
