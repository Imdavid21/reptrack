/** What was trained in a training block, a week on average, next to the weeks before it. */
import { dayNumber, type BodyTimeline } from '@/lib/avatar/timeline';
import { getBodyPart } from '@/lib/exerciseClassification';
import { FOCUS_MUSCLES } from './nextWorkout';
import { phaseOf, type Period } from './periods';
import { spanDays, sumIn, type Span } from './ranges';

export interface BlockFigure {
  label: string;
  perWeek: number;
  /** In the weeks before the block. Null when the log does not reach back a week. */
  before: number | null;
}

/** Long enough to be ordinary weeks. */
export const WEEKS_BEFORE = 4;

/** Null for a block that lies ahead or before the log, and for one that is over when nobody noted its last day. */
export function trainedIn(timeline: BodyTimeline, block: Period & { focus: string | null }, today: string): { workouts: number; figures: BlockFigure[] } | null {
  const phase = phaseOf(block, today), dayOf = (date: string) => dayNumber(date) - dayNumber(timeline.days[0]);
  const end = phase === 'ended' ? block.endsOn : today;
  if (phase === 'planned' || !end || end > today || dayOf(end) < 0) return null;

  const start = dayOf(block.startsOn);
  const during = { from: Math.max(0, start), to: dayOf(end) }, before = { from: Math.max(0, start - WEEKS_BEFORE * 7), to: start - 1 };
  // Less than a week counts as one. Otherwise a single workout on the first day reads as seven a week.
  const weekly = (count: (span: Span) => number, span: Span) => count(span) / Math.max(1, spanDays(span) / 7);
  const figure = (label: string, count: (span: Span) => number): BlockFigure => ({ label, perWeek: weekly(count, during), before: spanDays(before) < 7 ? null : weekly(count, before) });

  const muscle = FOCUS_MUSCLES.find(name => name.toLowerCase() === block.focus?.trim().toLowerCase());
  const workouts = (span: Span) => sumIn(timeline.workoutCounts, span);
  return {
    workouts: workouts(during),
    figures: [
      figure('Workouts a week', workouts),
      figure('Sets a week', span => sumIn(timeline.domains.training.amounts, span)),
      ...(muscle ? [figure(`Sets for ${muscle.toLowerCase()} a week`, span => setsOf(timeline, muscle, span))] : []),
    ],
  };
}

const setsOf = ({ lifts }: BodyTimeline, muscle: string, { from, to }: Span) =>
  lifts.reduce((sum, { exercise, sets }) => (getBodyPart(exercise) === muscle ? sum + sets.filter(({ day }) => day >= from && day <= to).length : sum), 0);
