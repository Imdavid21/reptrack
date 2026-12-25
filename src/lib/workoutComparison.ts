import { getCanonicalName } from './exerciseMatching';
import { stripSetSuffix } from './exerciseClassification';
import { getPrTransferability } from './exerciseRelationships';

export interface ExerciseMatch<T> {
  currentName: string;
  current: T[];
  previousName: string | null;
  previous: T[];
  kind: 'same' | 'comparable' | 'related' | 'new';
}

/** Reserve exact identities before matching swaps, so one previous exercise
 * cannot be counted twice or stolen from its exact current counterpart. */
export function matchWorkoutExercises<T>(current: Record<string, T[]>, previous: Record<string, T[]>): ExerciseMatch<T>[] {
  const identity = (name: string) => getCanonicalName(stripSetSuffix(name)).toLowerCase();
  const used = new Set<string>();
  const matches = Object.entries(current).map(([currentName, sets]): ExerciseMatch<T> => {
    const previousName = Object.keys(previous).find(name => !used.has(name) && identity(name) === identity(currentName)) ?? null;
    if (previousName) used.add(previousName);
    return { currentName, current: sets, previousName, previous: previousName ? previous[previousName] : [], kind: previousName ? 'same' : 'new' };
  });
  for (const kind of ['comparable', 'related'] as const) {
    for (const match of matches) {
      if (match.previousName) continue;
      const previousName = Object.keys(previous).find(name => !used.has(name) && getPrTransferability(match.currentName, name) === (kind === 'related' ? 'context' : 'comparable'));
      if (!previousName) continue;
      used.add(previousName);
      match.previousName = previousName;
      match.previous = previous[previousName];
      match.kind = kind;
    }
  }
  return matches;
}

export interface EarlierWorkout {
  id: string;
  dayName: string;
  /** ISO time it was finished. */
  completedAt: string;
  exercises: string[];
}

/** The earlier workout to compare with: most lifts in common, then the same session name, then the most recent.
 * Sessions are renamed over time, so the name alone finds too little. */
export function closestEarlierWorkout(current: EarlierWorkout, workouts: EarlierWorkout[]): string | null {
  const identities = (names: string[]) => new Set(names.map(name => getCanonicalName(stripSetSuffix(name)).toLowerCase()));
  const sessionName = (workout: EarlierWorkout) => workout.dayName.trim().toLowerCase();
  const lifts = identities(current.exercises);
  let closest: { id: string; score: number; time: number } | null = null;
  for (const workout of workouts) {
    const time = Date.parse(workout.completedAt);
    if (workout.id === current.id || !(time < Date.parse(current.completedAt))) continue;
    const shared = [...identities(workout.exercises)].filter(name => lifts.has(name)).length;
    if (!shared) continue;
    const score = shared + (sessionName(workout) === sessionName(current) ? 0.5 : 0);
    if (!closest || score > closest.score || (score === closest.score && time > closest.time)) closest = { id: workout.id, score, time };
  }
  return closest?.id ?? null;
}
