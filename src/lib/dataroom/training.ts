/** Reading training over a range: the workouts, the work each muscle got, how the lifts moved, and the days trained. */
import { BODY_REGIONS, type BodyRegion } from '@/lib/avatar/bodyMesh';
import { dayNumber, setsInWindow, type BodyTimeline, type LiftTrack, type LoggedSet, type LoggedWorkout } from '@/lib/avatar/timeline';
import { LANDMARKS } from '@/lib/muscleInsights';
import { liftChange, liftSessions, type LiftSession } from './lifts';
import { spanDays, type Span } from './ranges';

export const within = ({ from, to }: Span) => ({ day }: { day: number }) => day >= from && day <= to;

/** A log younger than a week counts as one week. Otherwise a single workout on the first day reads as seven a week. */
export const weeksIn = (span: Span) => Math.max(1, spanDays(span) / 7);

/** The weeks of a span, counted back from its last day. The oldest may be shorter. */
export function weeksOf({ from, to }: Span): Span[] {
  const weeks: Span[] = [];
  for (let end = to; end >= from; end -= 7) weeks.unshift({ from: Math.max(from, end - 6), to: end });
  return weeks;
}

export interface TrainedWorkout extends LoggedWorkout { sets: number }

/** Workouts in the span with their number of sets, oldest first. Two on one day stay two. */
export function workoutsIn({ workouts, lifts }: BodyTimeline, span: Span): TrainedWorkout[] {
  const sets = new Map<string | undefined, number>();
  for (const lift of lifts) for (const { workoutId } of lift.sets) sets.set(workoutId, (sets.get(workoutId) ?? 0) + 1);
  return workouts.filter(within(span)).map(workout => ({ ...workout, sets: (workout.id && sets.get(workout.id)) || 0 }));
}

export const setsOf = (workouts: TrainedWorkout[]) => workouts.reduce((sum, { sets }) => sum + sets, 0);

/** Minutes of the workouts that have a time, and how many do. The average leaves the others out. */
export function timeOf(workouts: LoggedWorkout[]): { total: number; timed: number; average: number | null } {
  const timed = workouts.filter(({ minutes }) => minutes > 0);
  const total = timed.reduce((sum, { minutes }) => sum + minutes, 0);
  return { total, timed: timed.length, average: timed.length ? total / timed.length : null };
}

export interface MuscleWork {
  region: BodyRegion;
  /** Sets a week, on average. A set counts once, shared between the parts its lift mainly trains. Activities count as well. */
  perWeek: number;
  /** The part of `perWeek` that came from lifts. */
  fromLifts: number;
  /** Weekly sets to reach. */
  target: number;
  /** Days with a lift for the muscle. */
  days: number;
  /** The last of them up to the end of the span, which may lie before it. */
  lastDay: number | null;
}

export function muscleWork(timeline: BodyTimeline, span: Span): MuscleWork[] {
  const weeks = weeksIn(span), inSpan = within(span);
  return BODY_REGIONS.map(region => {
    const days = new Set<number>();
    let credit = 0, lastDay: number | null = null;
    for (const lift of timeline.lifts) {
      const share = lift.regions.find(item => item.region === region)?.fraction;
      if (!share) continue;
      for (const set of lift.sets) {
        if (set.day <= span.to) lastDay = Math.max(lastDay ?? 0, set.day);
        if (!inSpan(set)) continue;
        credit += share;
        days.add(set.day);
      }
    }
    return { region, perWeek: setsInWindow(timeline, region, span.to, spanDays(span)) / weeks, fromLifts: credit / weeks, target: LANDMARKS[region].mav, days: days.size, lastDay };
  });
}

/** Judged on the figure as it is shown, with one decimal. */
export const reachesTarget = ({ perWeek, target }: MuscleWork) => Math.round(perWeek * 10) / 10 >= target;

export interface TrainedLift {
  lift: LiftTrack;
  /** Its days in the span, oldest first. */
  sessions: LiftSession[];
  sets: number;
  /** The strongest set in the span, or the one with the most repetitions when none can be judged by load. */
  best: LoggedSet;
  /** Null with too few sessions to compare. */
  change: number | null;
}

/** Every lift trained in the span, most sets first. */
export function liftsIn({ lifts }: BodyTimeline, span: Span): TrainedLift[] {
  return lifts.flatMap(lift => {
    const sessions = liftSessions(lift).filter(within(span));
    if (!sessions.length) return [];
    return [{ lift, sessions, sets: sessions.reduce((sum, session) => sum + session.sets.length, 0), best: bestSet(sessions), change: liftChange(sessions, span) }];
  }).sort((a, b) => b.sets - a.sets);
}

/** The estimate behind a score stops rising at 12 repetitions, so of equal weights the longest set is the best one. */
function bestSet(sessions: LiftSession[]): LoggedSet {
  const { best } = sessions.reduce((top, session) => ((session.score ?? 0) > (top.score ?? 0) ? session : top));
  return sessions.flatMap(({ sets }) => sets).reduce((top, set) => (set.weight === top.weight && set.reps > top.reps ? set : top), best);
}

/** A smaller change is ordinary ups and downs. */
const MOVED = 0.05;

/** The lifts that went up or down, the largest change first, and how many could be compared at all. */
export function liftMoves(lifts: TrainedLift[]) {
  const compared = lifts.flatMap(item => (item.change === null ? [] : [{ item, change: item.change }]));
  return {
    compared: compared.length,
    up: compared.filter(({ change }) => change > MOVED).sort((a, b) => b.change - a.change).map(({ item }) => item),
    down: compared.filter(({ change }) => change < -MOVED).sort((a, b) => a.change - b.change).map(({ item }) => item),
  };
}

/** The lifts behind a muscle's sets, the largest contributor first. */
export function liftsFor(region: BodyRegion, lifts: TrainedLift[]): TrainedLift[] {
  const credit = ({ lift, sets }: TrainedLift) => sets * (lift.regions.find(item => item.region === region)?.fraction ?? 0);
  return lifts.filter(item => credit(item) > 0).sort((a, b) => credit(b) - credit(a));
}

export interface TrainingCalendar {
  /** Day index of the Monday that opens the first week. It may lie before the span, and before the log. */
  start: number;
  weeks: number;
  /** The weeks by month. A week belongs to the month in which its last day of the span lies. */
  months: { key: string; weeks: number }[];
  /** Days trained on each weekday, Monday first. */
  weekdays: number[];
  /** Days trained in all. */
  trained: number;
}

export function trainingCalendar({ days, workoutCounts }: BodyTimeline, span: Span): TrainingCalendar {
  // Day number 0 is Jan 1, 1970, a Thursday.
  const start = span.from - (dayNumber(days[span.from]) + 3) % 7;
  const weeks = Math.floor((span.to - start) / 7) + 1;
  const months: TrainingCalendar['months'] = [];
  for (let week = 0; week < weeks; week++) {
    const key = days[Math.min(span.to, start + week * 7 + 6)].slice(0, 7), latest = months.at(-1);
    if (latest?.key === key) latest.weeks++;
    else months.push({ key, weeks: 1 });
  }
  const weekdays = Array.from({ length: 7 }, () => 0);
  for (let day = span.from; day <= span.to; day++) if (workoutCounts[day]) weekdays[(day - start) % 7]++;
  return { start, weeks, months, weekdays, trained: weekdays.reduce((sum, count) => sum + count, 0) };
}
