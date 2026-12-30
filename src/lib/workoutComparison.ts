/** Reading one workout against everything that was done before it. */
import { countedLoad, liftKind, setStrength, type LiftKind } from './avatar/timeline';
import { exerciseOf, readNumber, type TimelineRows } from './avatar/timelineRows';
import { formatChange, formatNumber, plural } from './dataroom/format';
import { formatHold, formatSet } from './dataroom/lifts';
import { stripSetSuffix } from './exerciseClassification';
import { getPrTransferability } from './exerciseRelationships';

export interface DoneSet {
  weight: number;
  /** Seconds for a hold. */
  reps: number;
  /** Load of a machine that has no kilos on it, such as "Level 6". */
  setting?: string;
}

/** One exercise of a workout, whichever spellings its sets were logged under. */
export interface DoneLift { name: string; sets: DoneSet[] }
export interface DoneWorkout { id: string; name: string; date: string; minutes: number; lifts: DoneLift[] }

type SetRow = Pick<TimelineRows['exercises'][number], 'actual_weight' | 'actual_reps'>;
/** What is needed to know which workouts came before one. */
export type Start = Pick<TimelineRows['workouts'][number], 'id' | 'date' | 'started_at'>;

const identity = (name: string) => exerciseOf(name).toLowerCase();
export const isSameExercise = (a: string, b: string) => identity(a) === identity(b);
const startOf = (workout: Start) => Date.parse(workout.started_at ?? workout.date);

export function readSet({ actual_weight, actual_reps }: SetRow): DoneSet {
  const setting = typeof actual_weight === 'string' && /^(level|empty)/i.test(actual_weight) ? actual_weight : undefined;
  return { weight: readNumber(actual_weight), reps: readNumber(actual_reps), ...(setting && { setting }) };
}

export function describeSet(kind: LiftKind, set: DoneSet): string {
  if (!set.reps) return set.setting ?? (set.weight ? `${formatNumber(set.weight, 2)} kg` : 'Not logged');
  return set.setting ? `${set.setting} × ${formatNumber(set.reps)}` : formatSet(kind, set);
}

/** The rows of a workout by exercise, in the order they were started. */
export function byExercise<T extends { name: string }>(rows: T[]): { name: string; rows: T[] }[] {
  const lifts = new Map<string, { name: string; rows: T[] }>();
  for (const row of rows) {
    const key = identity(row.name), lift = lifts.get(key);
    if (lift) lift.rows.push(row);
    else lifts.set(key, { name: stripSetSuffix(row.name).trim(), rows: [row] });
  }
  return [...lifts.values()];
}

/** Every workout that was started before this one, the latest first. */
export function workoutsBefore(workout: Start, sessions: TimelineRows['workouts'], sets: TimelineRows['exercises']): DoneWorkout[] {
  const rows = new Map<string, TimelineRows['exercises']>();
  for (const set of sets) {
    const known = rows.get(set.workout_id);
    if (known) known.push(set);
    else rows.set(set.workout_id, [set]);
  }
  return sessions
    .filter(session => session.id !== workout.id && !session.is_skipped && rows.has(session.id) && startOf(session) < startOf(workout))
    .sort((a, b) => startOf(b) - startOf(a))
    .map(session => ({
      id: session.id, name: session.day_name || 'Workout', date: session.date, minutes: Number(session.workout_duration_minutes) || 0,
      lifts: byExercise(rows.get(session.id)!.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))).map(lift => ({ name: lift.name, sets: lift.rows.map(readSet) })),
    }));
}

/**
 * The earlier workout to hold the totals against: the latest one made of mostly the same lifts, or else the one that comes
 * closest. Sessions are renamed over time, so their names do not decide.
 */
export function closestWorkout(names: string[], earlier: DoneWorkout[]): DoneWorkout | null {
  const lifts = new Set(names.map(identity));
  let closest: DoneWorkout | null = null, most = 0;
  for (const workout of earlier) {
    const shared = workout.lifts.filter(lift => lifts.has(identity(lift.name))).length;
    const overlap = 2 * shared / (lifts.size + workout.lifts.length);
    if (overlap >= 0.5) return workout;
    if (overlap > most) { closest = workout; most = overlap; }
  }
  return closest;
}

export interface Baseline extends DoneLift {
  workoutId: string;
  date: string;
  /** The same lift, one whose load can be compared, or one that only trains the same thing and is never judged. */
  kind: 'same' | 'comparable' | 'related';
}

const withoutLoad = (name: string) => identity(name).replace(/^weighted /, '');
/** What stands in for a lift that was never done before, the best stand-in first. */
const SWAPS: { kind: Baseline['kind']; fits: (name: string, other: string) => boolean }[] = [
  { kind: 'comparable', fits: (name, other) => withoutLoad(name) === withoutLoad(other) },
  { kind: 'comparable', fits: (name, other) => getPrTransferability(name, other) === 'comparable' },
  { kind: 'related', fits: (name, other) => getPrTransferability(name, other) === 'context' },
];

/** The last time each lift was done. All exact matches are taken before any swap, and a swap is used only once. */
export function lastTimes(names: string[], earlier: DoneWorkout[]): (Baseline | null)[] {
  const latest = new Map<string, Baseline>();
  for (const { id, date, lifts } of earlier) {
    for (const lift of lifts) if (!latest.has(identity(lift.name))) latest.set(identity(lift.name), { ...lift, workoutId: id, date, kind: 'same' });
  }
  const found = names.map(name => latest.get(identity(name)) ?? null);
  for (const name of names) latest.delete(identity(name));
  for (const { kind, fits } of SWAPS) {
    names.forEach((name, i) => {
      const swap = found[i] ? undefined : [...latest].find(([, other]) => fits(name, other.name));
      if (!swap) return;
      found[i] = { ...swap[1], kind };
      latest.delete(swap[0]);
    });
  }
  return found;
}

export interface Progress { direction: 'up' | 'same' | 'down'; /** "+2 reps", "−5 kg", "+14%", "Same" */ text: string }

export interface LiftReview extends DoneLift {
  kind: LiftKind;
  /** Place of the best set in `sets`, or -1 when none has reps. */
  best: number;
  last: (Baseline & { best: number }) | null;
  /** Its best set against the best set of last time. Null when there is nothing that can be compared. */
  progress: Progress | null;
  /** Better than in every session before, of which there are at least three. */
  isRecord: boolean;
}

/** Reads every lift of a workout against the last time it was done. */
export function reviewLifts(lifts: DoneLift[], earlier: DoneWorkout[], bodyweight: number): LiftReview[] {
  const last = lastTimes(lifts.map(lift => lift.name), earlier);
  return lifts.map((lift, i) => {
    const kind = liftKind(lift.name), baseline = last[i];
    const read = (sets: DoneSet[]) => sets.map(set => ({ ...set, weight: countedLoad(kind, set.weight, bodyweight) }));
    /** Strength decides, and repetitions where strength is the same or not known. */
    const compare = (a: DoneSet, b: DoneSet) => setStrength(kind, a, bodyweight) - setStrength(kind, b, bodyweight) || a.reps - b.reps;
    const bestOf = (sets: DoneSet[]) => sets.reduce((best, set, at) => (set.reps > 0 && (best < 0 || compare(set, sets[best]) > 0) ? at : best), -1);

    const sets = read(lift.sets), best = bestOf(sets);
    const lastSets = baseline && read(baseline.sets), lastBest = lastSets ? bestOf(lastSets) : -1;
    const progress = baseline && baseline.kind !== 'related' && lastSets ? difference(kind, sets[best], lastSets[lastBest], bodyweight) : null;

    const before = earlier.flatMap(workout => workout.lifts.filter(other => identity(other.name) === identity(lift.name)))
      .flatMap(other => { const known = read(other.sets), at = bestOf(known); return at < 0 ? [] : [known[at]]; });
    return {
      ...lift, sets, kind, best, progress,
      last: baseline && lastSets && { ...baseline, sets: lastSets, best: lastBest },
      isRecord: best >= 0 && progress?.direction === 'up' && before.length >= 3 && before.every(set => compare(sets[best], set) > 0),
    };
  });
}

/** How one set differs from another: in repetitions or load when only that changed, otherwise in estimated strength. */
function difference(kind: LiftKind, now: DoneSet | undefined, then: DoneSet | undefined, bodyweight: number): Progress | null {
  if (!now || !then || now.setting !== then.setting) return null;
  const strength = setStrength(kind, now, bodyweight), before = setStrength(kind, then, bodyweight);
  // One of them has a load and the other does not, so there is no common measure.
  if ((strength > 0) !== (before > 0)) return null;
  const as = (amount: number, text: string): Progress => (amount ? { direction: amount > 0 ? 'up' : 'down', text } : { direction: 'same', text: 'Same' });
  const sign = (amount: number) => (amount < 0 ? '−' : '+');
  if (now.weight === then.weight) {
    const more = now.reps - then.reps;
    return as(more, `${sign(more)}${kind === 'timed' ? formatHold(Math.abs(more)) : plural(Math.abs(more), 'rep')}`);
  }
  if (now.reps === then.reps && kind !== 'assisted') {
    const heavier = now.weight - then.weight;
    return as(heavier, `${sign(heavier)}${formatNumber(Math.abs(heavier), 2)} kg`);
  }
  const change = strength / before - 1;
  return as(Math.round(change * 100), formatChange(change));
}

/** Kilos moved in total: load times repetitions. Holds and moves without a load add nothing. */
export const liftedKg = (lifts: DoneLift[], bodyweight: number) => lifts.reduce((sum, lift) => {
  const kind = liftKind(lift.name);
  return kind === 'timed' ? sum : sum + lift.sets.reduce((kg, set) => kg + countedLoad(kind, set.weight, bodyweight) * set.reps, 0);
}, 0);

/** "24 min less than Dec 22", "5 fewer than Dec 22", "Same as Dec 22" */
export function formatDifference(amount: number, then: string, unit = ''): string {
  const by = Math.round(amount);
  if (!by) return `Same as ${then}`;
  const size = `${formatNumber(Math.abs(by))}${unit && ` ${unit}`}`;
  return `${size} ${by > 0 ? 'more' : unit ? 'less' : 'fewer'} than ${then}`;
}

/** The exercises of the earlier workout that this one did not have: most of why its totals differ. */
export const onlyIn = (earlier: DoneWorkout, names: string[]) =>
  earlier.lifts.map(lift => lift.name).filter(name => !names.some(other => isSameExercise(name, other)));

/** "Since last time: 4 up, 1 the same, 3 down. 2 new bests." */
export function summariseLifts(lifts: LiftReview[]): string {
  const count = (direction: Progress['direction']) => lifts.filter(lift => lift.progress?.direction === direction).length;
  const parts = [[count('up'), 'up'], [count('same'), 'the same'], [count('down'), 'down']].flatMap(([n, word]) => (n ? [`${n} ${word}`] : []));
  if (!parts.length) return lifts.some(lift => lift.last) ? 'Nothing here can be measured against last time.' : 'These are new, so there is nothing to compare them with yet.';
  const records = lifts.filter(lift => lift.isRecord).length;
  return `Since last time: ${parts.join(', ')}.${records ? ` ${plural(records, 'new best')}.` : ''}`;
}
