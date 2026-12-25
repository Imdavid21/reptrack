/** Windows over the timeline. Every page reads the same days, so a stat always equals the sum of the bars below it. */
import type { BodyTimeline, Domain, Nutrient } from '@/lib/avatar/timeline';
import { parseDateKey } from '@/lib/dateKey';
import { format } from 'date-fns';

/** Day indexes into `timeline.days`, both included. */
export interface Span { from: number; to: number }

export const spanDays = ({ from, to }: Span) => to - from + 1;

/**
 * The bars of a chart over the last `rangeDays` days: single days up to a month, whole weeks beyond it. Weeks count back
 * from today, so the newest one is always complete. The oldest may be shorter when logging started inside it.
 */
export function splitRange(dayCount: number, rangeDays: number): Span[] {
  const step = rangeDays > 31 ? 7 : 1;
  const spans: Span[] = [];
  for (let i = Math.round(rangeDays / step) - 1; i >= 0; i--) {
    const to = dayCount - 1 - i * step;
    if (to >= 0) spans.push({ from: Math.max(0, to - step + 1), to });
  }
  return spans;
}

/** The same number of days directly before a span, or null when logging had not started by then. */
export function spanBefore(span: Span): Span | null {
  const from = span.from - spanDays(span);
  return from < 0 ? null : { from, to: span.from - 1 };
}

export function sumIn(values: ArrayLike<number>, { from, to }: Span): number {
  let total = 0;
  for (let day = from; day <= to; day++) total += values[day];
  return total;
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/** Days in the span with at least one record. */
export function daysWith(counts: ArrayLike<number>, { from, to }: Span): number {
  let days = 0;
  for (let day = from; day <= to; day++) if (counts[day]) days++;
  return days;
}

/** Average over the days that were logged, or null when none were. A missing day is never read as zero. */
export function perLoggedDay(amounts: ArrayLike<number>, counts: ArrayLike<number>, span: Span): number | null {
  const days = daysWith(counts, span);
  return days ? sumIn(amounts, span) / days : null;
}

/** Average a day of something logged under a domain. */
export const domainPerDay = ({ domains }: BodyTimeline, domain: Domain, span: Span) => perLoggedDay(domains[domain].amounts, domains[domain].counts, span);

/** A nutrient is only averaged when most meals recorded it; otherwise the total would read far too low. */
export const ENOUGH_MEALS = 0.6;

/** Average a day over logged days, with the share of meals that recorded the nutrient. */
export function nutrientPerDay(timeline: BodyTimeline, nutrient: Nutrient, span: Span): { value: number | null; coverage: number } {
  const { amounts, meals } = timeline.nutrients[nutrient];
  const { counts } = timeline.domains.food;
  const logged = sumIn(counts, span);
  const coverage = logged ? sumIn(meals, span) / logged : 0;
  return { value: coverage >= ENOUGH_MEALS ? perLoggedDay(amounts, counts, span) : null, coverage };
}

/** Less than this and two periods count as the same. */
const SAME = 0.03;

/** "17% more than in the 3 months before", or null when there is nothing to compare with. */
export function comparedWith(value: number | null, before: number | null, period: string): string | null {
  if (value === null || !before) return null;
  const change = value / before - 1;
  if (Math.abs(change) < SAME) return `about the same as in the ${period} before`;
  return `${Math.round(Math.abs(change) * 100)}% ${change > 0 ? 'more' : 'less'} than in the ${period} before`;
}

/** "Dec 19 – 25", "Nov 28 – Dec 4", or "Fri, Dec 25" for a single day. */
export function formatSpan(days: string[], { from, to }: Span): string {
  const start = parseDateKey(days[from]), end = parseDateKey(days[to]);
  if (from === to) return format(start, 'EEE, MMM d');
  return `${format(start, 'MMM d')} – ${format(end, start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear() ? 'd' : 'MMM d')}`;
}
