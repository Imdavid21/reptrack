/** Seven days of the log in a few numbers. */
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { dailyAverage } from './energy';
import { domainPerDay, sumIn, type Span } from './ranges';

/** Averages are null when nothing speaks for a usual day. Totals of nothing are 0. */
export interface WeekSummary {
  workouts: number;
  sets: number;
  activeMinutes: number;
  km: number;
  calories: number | null;
  protein: number | null;
  litres: number | null;
  sleepHours: number | null;
}

/** The seven days ending on `day`. */
export function weekAt(timeline: BodyTimeline, day: number): WeekSummary {
  const { domains, workoutCounts, trainingMinutes, distanceKm } = timeline;
  const span: Span = { from: Math.max(0, day - 6), to: day };
  return {
    workouts: sumIn(workoutCounts, span),
    sets: sumIn(domains.training.counts, span),
    activeMinutes: Math.round(sumIn(domains.activity.amounts, span) + sumIn(trainingMinutes, span)),
    km: sumIn(distanceKm, span),
    calories: dailyAverage(timeline, 'calories', span),
    protein: dailyAverage(timeline, 'protein', span),
    litres: dailyAverage(timeline, 'water', span),
    sleepHours: domainPerDay(timeline, 'sleep', span),
  };
}
