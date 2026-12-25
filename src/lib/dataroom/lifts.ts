/** Reading single lifts: how a set is written, how a session is judged, and how a lift moves over a range. */
import type { BodyTimeline, LiftKind, LiftTrack, LoggedSet } from '@/lib/avatar/timeline';
import { resolveCanonicalName } from '@/lib/exerciseMatching';
import { formatNumber, plural } from './format';
import type { Span } from './ranges';

/** "45 s", "1 min 30 s" */
export function formatHold(seconds: number): string {
  if (seconds < 60) return `${formatNumber(seconds)} s`;
  const rest = Math.round(seconds % 60);
  return `${Math.floor(seconds / 60)} min${rest ? ` ${rest} s` : ''}`;
}

/** "62.5 kg × 8", "+10 kg × 6", "8 reps, 20 kg help", "12 reps", "45 s" */
export function formatSet(kind: LiftKind, { weight, reps }: Pick<LoggedSet, 'weight' | 'reps'>): string {
  if (kind === 'timed') return formatHold(reps);
  if (!weight) return plural(reps, 'rep');
  const load = `${formatNumber(weight, 2)} kg`;
  if (kind === 'assisted') return `${plural(reps, 'rep')}, ${load} help`;
  return `${kind === 'weight' ? '' : '+'}${load} × ${formatNumber(reps)}`;
}

export interface LiftSession {
  day: number;
  /** The workout of its best set. */
  workoutId?: string;
  /** In the order they were logged. */
  sets: LoggedSet[];
  best: LoggedSet;
  /** What `SCORES` says the lift is judged by. Null when the sets have no load to judge. */
  score: number | null;
}

/** The figure a session is judged by. */
export const SCORES: Record<LiftKind, { label: string; format: (value: number) => string; unit?: string }> = {
  weight: { label: 'Estimated 1RM', format: value => formatNumber(value, 1), unit: 'kg' },
  added: { label: 'Estimated 1RM with your body', format: value => formatNumber(value, 1), unit: 'kg' },
  assisted: { label: 'Estimated 1RM', format: value => formatNumber(value, 1), unit: 'kg' },
  reps: { label: 'Most reps', format: value => formatNumber(value), unit: 'reps' },
  timed: { label: 'Longest hold', format: formatHold },
};

/** Every day a lift was trained, oldest first, with its best set. */
export function liftSessions(lift: LiftTrack): LiftSession[] {
  const byDay = new Map<number, LoggedSet[]>();
  for (const set of lift.sets) {
    const sets = byDay.get(set.day);
    if (sets) sets.push(set);
    else byDay.set(set.day, [set]);
  }
  const strongest = new Map(lift.sessions.map(session => [session.day, session]));
  return [...byDay].map(([day, sets]) => {
    const strong = strongest.get(day);
    const byReps = lift.kind === 'timed' || lift.kind === 'reps';
    const best = byReps || !strong
      ? sets.reduce((top, set) => (set.reps > top.reps ? set : top))
      : sets.find(set => set.weight === strong.weight && set.reps === strong.reps) ?? sets[0];
    return { day, workoutId: best.workoutId, sets, best, score: (byReps ? best.reps : strong?.strength) || null };
  });
}

/**
 * Change of a lift inside a range: the best of its last three sessions against the best of its first three, so one tired
 * day does not decide it. Null with fewer than four sessions.
 */
export function liftChange(sessions: LiftSession[], { from, to }: Span): number | null {
  const scores = sessions.flatMap(session => (session.day >= from && session.day <= to && session.score ? [session.score] : []));
  if (scores.length < 4) return null;
  const n = Math.min(3, Math.floor(scores.length / 2));
  return Math.max(...scores.slice(-n)) / Math.max(...scores.slice(0, n)) - 1;
}

/** Finds a lift by any spelling of its name. */
export function findLift(timeline: BodyTimeline, name: string): LiftTrack | undefined {
  const target = resolveCanonicalName(name);
  return timeline.lifts.find(lift => resolveCanonicalName(lift.exercise) === target);
}

export const exercisePath = (name: string) => `/app/dataroom/exercise/${encodeURIComponent(name)}`;
export const workoutPath = (id: string) => `/app/dataroom/workout/${id}`;
