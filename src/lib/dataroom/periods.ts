/** Training blocks and experiments: stretches of time the person gave a name. Days are date keys. */
import { dayNumber } from '@/lib/avatar/timeline';
import { formatDay, formatFullDay } from './format';

export interface Period { startsOn: string; endsOn: string | null; status: string }
export type PeriodPhase = 'running' | 'planned' | 'ended';

/** Where a period stands today. Once its last day has passed it is over, whatever status was saved. */
export function phaseOf({ startsOn, endsOn, status }: Period, today: string): PeriodPhase {
  if (status === 'completed' || status === 'cancelled' || (endsOn !== null && endsOn < today)) return 'ended';
  return startsOn > today ? 'planned' : 'running';
}

const ORDER: PeriodPhase[] = ['running', 'planned', 'ended'];

/** Running ones first, then planned ones, then the past, each with the latest start first. */
export function inOrder<T extends Period>(periods: T[], today: string): T[] {
  const rank = (period: T) => ORDER.indexOf(phaseOf(period, today));
  return [...periods].sort((a, b) => rank(a) - rank(b) || b.startsOn.localeCompare(a.startsOn));
}

/** "Oct 4", with the year when it is not this one. */
export const formatDate = (key: string, today: string) => (key.slice(0, 4) === today.slice(0, 4) ? formatDay(key) : formatFullDay(key));

/** "Aug 24 to Oct 4", or "from Aug 24" without an end. */
export function formatPeriod({ startsOn, endsOn }: Period, today: string): string {
  if (!endsOn) return `from ${formatDate(startsOn, today)}`;
  return startsOn === endsOn ? formatDate(startsOn, today) : `${formatDate(startsOn, today)} to ${formatDate(endsOn, today)}`;
}

/** "Week 3 of 6", or "Week 3" without an end. */
export function weekOf({ startsOn, endsOn }: Period, today: string): string {
  const week = Math.floor((dayNumber(today) - dayNumber(startsOn)) / 7) + 1;
  return endsOn ? `Week ${week} of ${Math.ceil((dayNumber(endsOn) - dayNumber(startsOn) + 1) / 7)}` : `Week ${week}`;
}
