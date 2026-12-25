/** Personal records from every set ever logged, and the words for one lift: its sessions and its closest variation. */
import type { BodyTimeline, LiftKind, LiftTrack, LoggedSet } from '@/lib/avatar/timeline';
import { getBodyPart } from '@/lib/exerciseClassification';
import { normalizeExerciseName, resolveCanonicalName } from '@/lib/exerciseMatching';
import { getExerciseRelationships } from '@/lib/exerciseRelationships';
import { formatDay, formatFullDay, plural } from './format';
import { formatSet, liftSessions, type LiftSession } from './lifts';
import type { Span } from './ranges';

/** A lift that was only ever done without a load goes by its reps, whatever its name says. */
export const judged = (lift: LiftTrack): LiftTrack => (lift.kind !== 'timed' && lift.sets.every(set => !set.weight) ? { ...lift, kind: 'reps' } : lift);

/**
 * The rule the workout logger celebrates a record by: the heavier load, then more reps with it. Moves without a load go
 * by reps and holds by seconds. Assisted moves log the help, so less of it is better.
 */
function beats(kind: LiftKind, set: LoggedSet, best: LoggedSet): boolean {
  if (kind === 'reps' || kind === 'timed' || set.weight === best.weight) return set.reps > best.reps;
  return kind === 'assisted' ? set.weight < best.weight : set.weight > best.weight;
}

/** The best of some sets, the first of equal ones. Null when none can be judged, such as a loaded lift logged without its load. */
export function topSet(kind: LiftKind, sets: LoggedSet[]): LoggedSet | null {
  return sets
    .filter(set => set.reps > 0 && (set.weight > 0 || kind !== 'weight'))
    .reduce<LoggedSet | null>((top, set) => (!top || beats(kind, set, top) ? set : top), null);
}

/** A set that became the record, and the one it beat. The first record of a lift beat nothing. */
export interface RecordStep { set: LoggedSet; before: LoggedSet | null }

/** How the record of a lift was raised, oldest first. The last one stands. */
export function recordSteps(lift: LiftTrack): RecordStep[] {
  const steps: RecordStep[] = [];
  for (const { sets } of liftSessions(lift)) {
    const set = topSet(lift.kind, sets), before = steps.at(-1)?.set ?? null;
    if (set && (!before || beats(lift.kind, set, before))) steps.push({ set, before });
  }
  return steps;
}

export interface LiftRecord {
  exercise: string;
  kind: LiftKind;
  bodyPart: string;
  sessions: number;
  steps: RecordStep[];
}

/** Every lift that has a record, the most often trained first. */
export function allRecords(timeline: BodyTimeline): LiftRecord[] {
  return timeline.lifts.map(judged)
    .map(lift => ({ exercise: lift.exercise, kind: lift.kind, bodyPart: getBodyPart(lift.exercise), sessions: liftSessions(lift).length, steps: recordSteps(lift) }))
    .filter(record => record.steps.length > 0)
    .sort((a, b) => b.sessions - a.sessions);
}

const inside = ({ day }: { day: number }, { from, to }: Span) => day >= from && day <= to;

export interface RaisedRecord { record: LiftRecord; set: LoggedSet; before: LoggedSet }

/** The last time each record was raised inside a span, newest first. A lift done for the first time raised nothing. */
export function raisedIn(records: LiftRecord[], span: Span): RaisedRecord[] {
  return records.flatMap(record => {
    const step = record.steps.filter(({ set, before }) => before && inside(set, span)).at(-1);
    return step?.before ? [{ record, set: step.set, before: step.before }] : [];
  }).sort((a, b) => b.set.day - a.set.day);
}

/** How many lifts were trained in a span. */
export const trainedIn = ({ lifts }: BodyTimeline, span: Span) => lifts.filter(lift => lift.sets.some(set => inside(set, span))).length;

/** Lifts done for the first time in a span, the newest first. */
export const startedIn = ({ lifts }: BodyTimeline, span: Span) => lifts.filter(lift => inside(lift.sets[0], span)).sort((a, b) => b.sets[0].day - a.sets[0].day).map(lift => lift.exercise);

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Finds a record by words of its name, "db" and "bb" included, by its body part, or by another name such as "RDL". */
export function matchesSearch({ exercise, bodyPart }: Pick<LiftRecord, 'exercise' | 'bodyPart'>, search: string): boolean {
  const words = search.split(/\s+/).map(letters).map(word => (word.length > 3 ? word.replace(/e?s$/, '') : word));
  const full = `${letters(exercise)} ${letters(bodyPart)}`, short = normalizeExerciseName(exercise);
  // One or two letters turn up inside most names, so they only count as an abbreviation.
  return words.every(word => short.includes(word) || (word.length > 2 && full.includes(word))) || resolveCanonicalName(search) === resolveCanonicalName(exercise);
}

/** Reps, or seconds, of a whole session. */
export const sessionTotal = ({ sets }: Pick<LiftSession, 'sets'>) => sets.reduce((sum, set) => sum + set.reps, 0);

/** Average of a session, or null when none is known. A session ticked off without its reps is left out, not counted as none. */
export function averageTotal(sessions: Pick<LiftSession, 'sets'>[]): number | null {
  const totals = sessions.map(sessionTotal).filter(total => total > 0);
  return totals.length ? totals.reduce((sum, total) => sum + total) / totals.length : null;
}

/** Above this many, sets with the same result are counted instead of listed. */
const LISTED = 5;

/** The sets of a session in the order they were done, those at one load together: "50 kg × 12" and "60 kg × 8, 8, 7", or "7 sets of 5 reps". */
export function formatSets(kind: LiftKind, sets: LoggedSet[]): string[] {
  const groups: { weight: number; reps: number[] }[] = [];
  for (const { weight, reps } of sets.filter(set => set.reps > 0)) {
    const group = groups.at(-1);
    if (group?.weight === weight) group.reps.push(reps);
    else groups.push({ weight, reps: [reps] });
  }
  const unread = sets.filter(set => !set.reps).length;
  return [
    ...groups.map(({ weight, reps }) => {
      const say = (count: number) => formatSet(kind, { weight, reps: count });
      if (reps.length > LISTED && reps.every(count => count === reps[0])) return `${reps.length} sets of ${say(reps[0])}`;
      if (kind === 'timed') return reps.map(say).join(', ');
      // Reps are written after a load, and before the word "reps" where there is none.
      return weight && kind !== 'assisted' ? [say(reps[0]), ...reps.slice(1)].join(', ') : [...reps.slice(0, -1), say(reps[reps.length - 1])].join(', ');
    }),
    ...(unread ? [`${plural(unread, 'set')} without ${kind === 'timed' ? 'a time' : 'reps'}`] : []),
  ];
}

const variationsOf = (exercise: string) => getExerciseRelationships(exercise).flatMap(({ kind, name }) => (kind === 'variation' ? [resolveCanonicalName(name)] : []));

/** The logged lift closest to this one: the first of its listed variations, or the most trained lift that lists it as one. */
export function closestVariation({ lifts }: BodyTimeline, { exercise }: LiftTrack): LiftTrack | undefined {
  const self = resolveCanonicalName(exercise);
  const others = new Map(lifts.map(lift => [resolveCanonicalName(lift.exercise), lift]));
  // A listed name can be another name of the lift itself.
  others.delete(self);
  const listed = variationsOf(exercise).find(name => others.has(name));
  return listed ? others.get(listed) : [...others.values()].find(lift => variationsOf(lift.exercise).includes(self));
}

/** "Dec 21", with its year when that is not the current one. */
export function dayLabel(days: string[], day: number): string {
  const isThisYear = days[day].slice(0, 4) === days[days.length - 1].slice(0, 4);
  return (isThisYear ? formatDay : formatFullDay)(days[day]);
}

/** Keeps a value on one line where the text around it wraps. */
export const unbroken = (text: string) => text.replace(/ /g, '\u00a0');

/** "before 60 kg × 10 on Nov 3", the set that a record beat. */
export const describeBefore = (kind: LiftKind, days: string[], before: LoggedSet) => `before ${unbroken(formatSet(kind, before))} on ${unbroken(dayLabel(days, before.day))}`;
