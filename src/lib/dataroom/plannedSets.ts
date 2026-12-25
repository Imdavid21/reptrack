/** What was planned for a workout next to what was done. */
import { liftKind, type LiftKind } from '@/lib/avatar/timeline';
import { byExercise, readSet, type DoneSet } from '@/lib/workoutComparison';

export interface WorkoutRow {
  id: string;
  date: string;
  day_name: string | null;
  is_skipped: boolean | null;
  workout_duration_minutes: number | null;
  completion_percent: number | null;
  energy_inputs: unknown;
  exercises: { name: string; target_reps: string | null; actual_weight: string | null; actual_reps: string | null; completed: boolean | null; sort_order: number | null }[];
}

export interface RepRange { from: number; to: number }

export interface ComparedSet extends DoneSet {
  /** Reps above the planned range, or below it when negative. Null without a range. */
  off: number | null;
  /** Put in during the workout, next to sets that were planned. */
  added: boolean;
}

export interface ComparedLift {
  exercise: string;
  kind: LiftKind;
  planned: RepRange | null;
  sets: ComparedSet[];
}

export interface ComparedWorkout {
  id: string;
  date: string;
  name: string;
  minutes: number;
  lifts: ComparedLift[];
  /** Sets done. */
  sets: number;
  /** Sets in the plan, or null when their number was not kept. */
  planned: number | null;
  /** Part of the plan that was done, 1 for all of it. Null when no plan was kept. */
  share: number | null;
}

/**
 * "8-12" and "8-12/side". A single number is not taken for a plan: a set that was added on the spot, or written down by
 * the assistant, stores the reps that were just done in this place.
 */
export function readRepRange(text: string | null): RepRange | null {
  const found = text?.match(/^\s*(\d+)\s*[-–]\s*(\d+)/);
  return found ? { from: Number(found[1]), to: Number(found[2]) } : null;
}

const repsOff = (reps: number, { from, to }: RepRange) => (reps > to ? reps - to : Math.min(0, reps - from));

/**
 * The plan is kept twice when a workout is finished: as a number of sets, and as the percentage that was done. Correcting
 * the sets later overwrites the number only, so it stands for the plan as long as the two agree.
 */
function readPlan(row: WorkoutRow, sets: number): Pick<ComparedWorkout, 'planned' | 'share'> {
  const { plannedSets, completedSets } = (row.energy_inputs ?? {}) as { plannedSets?: number; completedSets?: number };
  const percent = row.completion_percent;
  if (!plannedSets) return { planned: null, share: percent === null ? null : percent / 100 };
  const agree = percent === null || Math.abs((completedSets ?? 0) / plannedSets * 100 - percent) < 1;
  return agree ? { planned: plannedSets, share: Math.min(1, sets / plannedSets) } : { planned: null, share: null };
}

/** Workouts in the order of the rows. Skipped ones, and those that were opened without doing a set, are left out. */
export function compareWorkouts(rows: WorkoutRow[]): ComparedWorkout[] {
  return rows.flatMap(row => {
    const done = row.exercises.filter(set => set.completed).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    if (row.is_skipped || !done.length) return [];
    const lifts = byExercise(done).map(({ name, rows: sets }): ComparedLift => {
      const ranges = sets.map(set => readRepRange(set.target_reps));
      const planned = ranges.find(range => range !== null) ?? null;
      return {
        exercise: name, kind: liftKind(name), planned,
        sets: sets.map((set, i) => {
          const read = readSet(set), range = ranges[i];
          return { ...read, off: range && repsOff(read.reps, range), added: planned !== null && /^\s*\d+\s*$/.test(set.target_reps ?? '') };
        }),
      };
    });
    return [{ id: row.id, date: row.date, name: row.day_name ?? 'Workout', minutes: Number(row.workout_duration_minutes) || 0, lifts, sets: done.length, ...readPlan(row, done.length) }];
  });
}

export interface PlanTotals {
  /** Workouts with a plan, and those among them that were done in full. */
  workouts: number;
  inFull: number;
  /** Sets in the plans whose size was kept, and how many of them were done. */
  planned: number;
  done: number;
  /** Sets with a planned range of reps, and how many of them were in it, above it and below it. */
  ranged: number;
  inRange: number;
  over: number;
  under: number;
}

export function planTotals(workouts: ComparedWorkout[]): PlanTotals {
  const totals: PlanTotals = { workouts: 0, inFull: 0, planned: 0, done: 0, ranged: 0, inRange: 0, over: 0, under: 0 };
  for (const { share, planned, sets, lifts } of workouts) {
    if (share !== null) totals.workouts++;
    if (share !== null && share >= 1) totals.inFull++;
    if (planned) { totals.planned += planned; totals.done += Math.min(sets, planned); }
    for (const { off } of lifts.flatMap(lift => lift.sets)) {
      if (off === null) continue;
      totals.ranged++;
      totals[off > 0 ? 'over' : off < 0 ? 'under' : 'inRange']++;
    }
  }
  return totals;
}
