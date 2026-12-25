/** The name and the times of a stored workout, as they are typed when it is corrected. */
import { format } from 'date-fns';
import { parseDateKey } from './dateKey';
import { readNumber } from './physique';
import { MAX_WORKOUT_MINUTES, validWorkoutMinutes } from './workoutActivity';

interface StoredDetails { date: string; day_name: string; started_at: string | null; workout_duration_minutes: number | null; explicit_pause_seconds: number | null }

export interface WorkoutDetails {
  name: string;
  /** Local time, "18:30". Empty when it was never logged. */
  start: string;
  minutes: string;
}

export const readDetails = (workout: StoredDetails): WorkoutDetails => ({
  name: workout.day_name,
  start: workout.started_at ? format(new Date(workout.started_at), 'HH:mm') : '',
  minutes: workout.workout_duration_minutes ? String(Math.round(Number(workout.workout_duration_minutes))) : '',
});

/** Stored as whole minutes. 0 when it is not a possible length. */
const minutesOf = (typed: string) => validWorkoutMinutes(Math.round(readNumber(typed) ?? 0));

/** What is wrong with the typed details, if anything. Only what was never logged may stay empty. */
export function problemWithDetails(typed: WorkoutDetails, before: WorkoutDetails): { field: keyof WorkoutDetails; text: string } | null {
  if (!typed.name.trim()) return { field: 'name', text: 'Give the workout a name.' };
  if (!typed.start && before.start) return { field: 'start', text: 'Enter when it started.' };
  if (typed.minutes.trim() ? !minutesOf(typed.minutes) : before.minutes) return { field: 'minutes', text: `Enter 1 to ${MAX_WORKOUT_MINUTES} minutes.` };
  return null;
}

/** What to write for the details that were changed. The finish follows from the start, the active minutes and the pauses. */
export function changedDetails(workout: StoredDetails, typed: WorkoutDetails) {
  const before = readDetails(workout), name = typed.name.trim();
  const isStartNew = typed.start !== before.start, isLengthNew = typed.minutes !== before.minutes;
  let start = workout.started_at ? new Date(workout.started_at) : null;
  if (isStartNew) {
    const [hours, minutes] = typed.start.split(':').map(Number);
    // A workout that began after midnight can be kept under the day before, so it stays on the day it really started.
    start ??= parseDateKey(workout.date);
    start.setHours(hours, minutes, 0, 0);
  }
  const length = minutesOf(typed.minutes);
  return {
    ...(name !== before.name && { day_name: name }),
    ...(isStartNew && start && { started_at: start.toISOString() }),
    ...(isLengthNew && { workout_duration_minutes: length }),
    ...((isStartNew || isLengthNew) && start && length > 0 && {
      completed_at: new Date(start.getTime() + (length * 60 + Number(workout.explicit_pause_seconds ?? 0)) * 1000).toISOString(),
    }),
  };
}
