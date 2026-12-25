/** Sleep, days without lifting, and how the last week compares with the weeks before it. */
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { describeGrowth, firstEntry, splitWeeks, weekly } from './activity';
import { formatNumber } from './format';
import { spanDays, sumIn, type Span } from './ranges';

/** Hours of every logged night in the span. The stored track is less precise than what was entered, so it is rounded. */
export function loggedNights({ domains: { sleep } }: BodyTimeline, { from, to }: Span): number[] {
  const nights: number[] = [];
  for (let day = from; day <= to; day++) if (sleep.counts[day]) nights.push(Math.round(sleep.amounts[day] * 100) / 100);
  return nights;
}

/** Each band starts at its own limit in hours, so a night of exactly 8 hours counts as 8. */
const BANDS = [{ label: 'Under 6 h', from: 0 }, { label: '6 to 7 h', from: 6 }, { label: '7 to 8 h', from: 7 }, { label: '8 h or more', from: 8 }];

export function nightsByLength(nights: number[]): { label: string; nights: number }[] {
  return BANDS.map(({ label, from }, i) => ({ label, nights: nights.filter(hours => hours >= from && hours < (BANDS[i + 1]?.from ?? Infinity)).length }));
}

export interface DayKinds {
  lifting: number;
  /** Without a workout, but with a walk, ride or other activity. */
  active: number;
  /** With neither. */
  rest: number;
}

/**
 * Days by what was logged on them, or null when there is no workout to count from. Today is left out until a workout is
 * logged, because the day is not over.
 */
export function dayKinds({ workouts, workoutCounts, domains, days }: BodyTimeline, { from, to }: Span): DayKinds | null {
  if (!workouts.length || workouts[0].day > to) return null;
  const kinds = { lifting: 0, active: 0, rest: 0 };
  for (let day = Math.max(from, workouts[0].day); day <= to; day++) {
    if (workoutCounts[day]) kinds.lifting++;
    else if (day < days.length - 1) kinds[domains.activity.counts[day] ? 'active' : 'rest']++;
  }
  return kinds;
}

/** Days without a workout in an average week, or null while the first workout is less than a week ago. */
export function restPerWeek(timeline: BodyTimeline, { from, to }: Span): number | null {
  const kinds = dayKinds(timeline, { from, to });
  if (!kinds) return null;
  const weeks = spanDays({ from: Math.max(from, timeline.workouts[0].day), to }) / 7;
  return weeks < 1 ? null : (kinds.active + kinds.rest) / weeks;
}

/**
 * How many days without a workout there were earlier: "2.6 a week in the 3 months before". When the range covers the
 * whole log, its newer weeks are held against its older ones. Null when lifting was not logged for long enough.
 */
export function describeRestChange(timeline: BodyTimeline, span: Span, before: Span | null, period: string): string | null {
  const first = timeline.workouts[0]?.day ?? Infinity;
  const average = (part: Span) => formatNumber(restPerWeek(timeline, part) ?? 0, 1);
  if (before) return first <= before.from ? `${average(before)} a week in the ${period} before` : null;
  const split = splitWeeks({ from: Math.max(span.from, first), to: span.to });
  return split && `Last ${split.weeks} weeks: ${average(split.newer)} a week, ${average(split.older)} in the ${split.weeks} before`;
}

/** The longest run of days with a workout, the newest one when several are equally long. */
export function longestRun(workoutCounts: ArrayLike<number>, { from, to }: Span): Span | null {
  let longest: Span | null = null, start = from;
  for (let day = from; day <= to; day++) {
    if (!workoutCounts[day]) start = day + 1;
    else if (!longest || day - start >= longest.to - longest.from) longest = { from: start, to: day };
  }
  return longest;
}

/** The newest day that ended without a workout, or null when every day since the first workout had one. */
export function lastRestDay({ workouts, workoutCounts, days }: BodyTimeline): number | null {
  if (!workouts.length) return null;
  for (let day = days.length - 2; day > workouts[0].day; day--) if (!workoutCounts[day]) return day;
  return null;
}

/**
 * Minutes a week of lifting and of other activity. Each is averaged from its own first entry on, because the two were not
 * always logged together.
 */
export function activeMinutes({ trainingMinutes, domains }: BodyTimeline, span: Span): { lifting: number; other: number } {
  return { lifting: weekly(trainingMinutes, span)?.perWeek ?? 0, other: weekly(domains.activity.amounts, span)?.perWeek ?? 0 };
}

/** How active time moved. Only time in which both kinds were logged is compared, or starting to log walks would read as moving more. */
export function describeActiveGrowth({ trainingMinutes, domains }: BodyTimeline, span: Span, before: Span | null, period: string): string | null {
  const starts = [firstEntry(trainingMinutes), firstEntry(domains.activity.amounts)].filter(Number.isFinite);
  return describeGrowth(trainingMinutes.map((minutes, day) => minutes + domains.activity.amounts[day]), span, before, period, Math.max(...starts));
}

export interface WeekLoad { sets: number; minutes: number; restDays: number }

/** The last seven days, without today while nothing is logged on it, and an average week of the four weeks before them, or null when lifting began within those or paused for all of them. */
export function recentLoad(timeline: BodyTimeline): { week: WeekLoad; usual: WeekLoad } | null {
  const today = timeline.days.length - 1, isActive = timeline.workoutCounts[today] || timeline.domains.activity.counts[today];
  const to = isActive ? today : today - 1, before = { from: to - 34, to: to - 7 };
  if (!timeline.workouts.length || timeline.workouts[0].day > before.from || !sumIn(timeline.workoutCounts, before)) return null;
  const load = (span: Span): WeekLoad => {
    const minutes = activeMinutes(timeline, span);
    return { sets: weekly(timeline.domains.training.counts, span)?.perWeek ?? 0, minutes: minutes.lifting + minutes.other, restDays: restPerWeek(timeline, span) ?? 0 };
  };
  return { week: load({ from: to - 6, to }), usual: load(before) };
}
