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