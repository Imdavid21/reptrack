import type { BodyTimeline } from '@/lib/avatar/timeline';

export interface WeightChange {
  /** Days covered, today included. */
  days: number;
  kg: number;
  perWeek: number;
}

/** Weight is carried forward from the last weigh-in. After more days than this without one, it says nothing about a pace. */
const STALE_DAYS = 7;

/** Change of the seven-day average over the last `days` days, or null when weighing had not started by then or has stopped since. */
export function weightChange({ weight, weighIns }: BodyTimeline, days: number): WeightChange | null {
  const last = weight.length - 1, start = last - days;
  if (days < 7 || !weighIns.length || start < weighIns[0].day || last - weighIns[weighIns.length - 1].day > STALE_DAYS) return null;
  const kg = weight[last] - weight[start];
  return { days, kg, perWeek: kg / days * 7 };
}

/** Below this a week, weight counts as steady. */
export const STEADY_KG_PER_WEEK = 0.1;

export type WeightOutlook =
  | { state: 'reached' }
  | { state: 'steady' }
  | { state: 'away' }
  /** Weeks until the goal if the pace holds. */
  | { state: 'toward'; weeks: number };

/** Where a pace leads, seen from the goal. It should cover months: over a few weeks, water moves weight more than fat does. */
export function weightOutlook(current: number, goal: number, perWeek: number): WeightOutlook {
  const left = goal - current;
  if (Math.abs(left) < 0.25) return { state: 'reached' };
  if (Math.abs(perWeek) < STEADY_KG_PER_WEEK) return { state: 'steady' };
  return Math.sign(perWeek) === Math.sign(left) ? { state: 'toward', weeks: left / perWeek } : { state: 'away' };
}
