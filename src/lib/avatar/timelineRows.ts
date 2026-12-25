/** Turns database rows into the avatar's timeline input. Kept apart from the hook so it can be tested without a backend. */
import { stripSetSuffix } from '@/lib/exerciseClassification';
import { getCanonicalName } from '@/lib/exerciseMatching';
import { localDateKey } from '@/lib/dateKey';
import type { TapeReadings } from '@/lib/physique';
import type { TimelineInput } from './timeline';

type Loose = number | string | null;
interface Extras { energy_level: number | null; pullups: number | null; supplements: unknown }
interface LoggedSet { workout_id: string; exercise: string; actual_weight: Loose; actual_reps: Loose; order: number }

export interface TimelineRows {
  metrics: ({ date: string; bodyweight: number | null; sleep_hours: number | null } & Extras)[];
  /** Per-workout habits, the way the app stored energy, pull-ups, supplements and water before daily logs. */
  habits: ({ workout_id: string; water_intake: number | null } & Extras)[];
  checkins: ({ checkin_date: string; body_fat_percentage: number | null } & TapeReadings)[];
  workouts: { id: string; date: string; started_at: string | null; day_name: string | null; is_skipped: boolean | null; workout_duration_minutes: number | null; post_difficulty: number | null; post_satisfaction: number | null }[];
  exercises: { workout_id: string; name: string; actual_weight: Loose; actual_reps: Loose; sort_order: number | null }[];
  /** Sets logged by an earlier version of the app. Sessions that were not copied to `exercises` exist only here. */
  legacySets: { workout_id: string; exercise_name: string; actual_weight: Loose; actual_reps: Loose; set_number: number | null }[];
  activities: { id?: string; date: string; activity_type: string | null; duration_minutes: number | null; distance_km: number | null; calories: number | null }[];
  meals: { date: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null; sugar: number | null; sodium: number | null; potassium: number | null; caffeine: number | null }[];
  water: { timestamp: string; amount: number | null }[];
}

/** First number in a logged value. "Level 5" is a machine setting, not a load, so it reads as no weight. */
export function readNumber(value: Loose): number {
  if (typeof value !== 'string') return Number(value) || 0;
  return /level/i.test(value) ? 0 : Number(value.match(/\d+(\.\d+)?/)?.[0] ?? 0);
}

function countExtras({ energy_level, pullups, supplements }: Extras): number {
  const taken = supplements && typeof supplements === 'object' ? Object.values(supplements).filter(Boolean).length : 0;
  return Number(Number(energy_level) > 0) + Number(Number(pullups) > 0) + taken;
}

/** Undefined when the value was never recorded. */
const recorded = (value: number | null) => (value == null ? undefined : Number(value) || 0);

const names = new Map<string, string>();
/** One name for every spelling of an exercise. Remembered, because the same few names repeat across thousands of sets. */
export function exerciseOf(name: string): string {
  let known = names.get(name);
  if (known === undefined) names.set(name, known = getCanonicalName(stripSetSuffix(name)));
  return known;
}

/** Sets of sessions that never reached `exercises`. Some of those sessions were saved twice, so one per day is kept. */
function uncopiedSets(rows: TimelineRows, dateOf: Map<string, string>): LoggedSet[] {
  const copied = new Set(rows.exercises.map(set => set.workout_id));
  const sessionOf = new Map<string, string>();
  return rows.legacySets.filter(({ workout_id: id }) => {
    const date = dateOf.get(id);
    if (!date || copied.has(id)) return false;
    if (!sessionOf.has(date)) sessionOf.set(date, id);
    return sessionOf.get(date) === id;
  }).map(set => ({ ...set, exercise: exerciseOf(set.exercise_name), order: set.set_number ?? 0 }));
}

/** Sessions that were stored twice: the same start and length, and no set that the other copy does not have. */
function secondCopies(rows: TimelineRows): Set<string> {
  const setsOf = new Map<string, Set<string>>(rows.workouts.map(workout => [workout.id, new Set()]));
  for (const { workout_id, name, actual_weight, actual_reps } of rows.exercises) setsOf.get(workout_id)?.add([name, actual_weight, actual_reps].join());
  const copies = new Set<string>(), kept = new Map<string, Set<string>[]>();
  const most = [...rows.workouts].sort((a, b) => setsOf.get(b.id)!.size - setsOf.get(a.id)!.size);
  for (const { id, date, started_at, workout_duration_minutes: minutes } of most) {
    if (!started_at || !minutes) continue;
    const session = [date, started_at, minutes].join(), sets = setsOf.get(id)!, others = kept.get(session) ?? [];
    if (others.some(other => [...sets].every(set => other.has(set)))) copies.add(id);
    else kept.set(session, [...others, sets]);
  }
  return copies;
}

export function toTimelineInput(rows: TimelineRows): Omit<TimelineInput, 'today'> {
  // Rows arrive in the order of their random ids. Sessions are put in the order they started and sets in the order they were done.
  const started = new Map(rows.workouts.map(workout => [workout.id, Date.parse(workout.started_at ?? workout.date)]));
  const byStart = (a: string, b: string) => (started.get(a) ?? 0) - (started.get(b) ?? 0);
  const copies = secondCopies(rows);
  const workouts = rows.workouts.filter(workout => !workout.is_skipped && !copies.has(workout.id)).sort((a, b) => byStart(a.id, b.id));
  const dateOf = new Map(workouts.map(workout => [workout.id, workout.date]));
  const sets = [...rows.exercises.map(set => ({ ...set, exercise: exerciseOf(set.name), order: set.sort_order ?? 0 })), ...uncopiedSets(rows, dateOf)]
    .filter(set => dateOf.has(set.workout_id))
    .sort((a, b) => byStart(a.workout_id, b.workout_id) || a.order - b.order);
  const hasSets = new Set(sets.map(set => set.workout_id));
  const habits = rows.habits.flatMap(row => {
    const date = dateOf.get(row.workout_id);
    return date ? [{ ...row, date }] : [];
  });
  const water = rows.water.map(row => ({ date: localDateKey(new Date(row.timestamp)), litres: Number(row.amount) || 0 }));
  const waterDays = new Set(water.map(drink => drink.date));

  return {
    metrics: [
      ...rows.metrics.map(row => ({ date: row.date, bodyweight: row.bodyweight, sleepHours: row.sleep_hours, extras: countExtras(row) })),
      ...habits.map(row => ({ date: row.date, bodyweight: null, sleepHours: null, extras: countExtras(row) })),
    ],
    checkins: rows.checkins.map(row => ({ ...row, date: row.checkin_date, bodyFatPercent: row.body_fat_percentage })),
    sets: sets.map(set => ({ date: dateOf.get(set.workout_id) as string, exercise: set.exercise, weight: readNumber(set.actual_weight), reps: readNumber(set.actual_reps), workoutId: set.workout_id })),
    // An empty row is a session that was opened and never used.
    workouts: workouts.filter(row => hasSets.has(row.id) || Number(row.workout_duration_minutes) > 0).map(row => ({
      id: row.id, name: row.day_name ?? '', date: row.date, minutes: Number(row.workout_duration_minutes) || 0, rated: row.post_difficulty != null || row.post_satisfaction != null,
    })),
    activities: rows.activities.map(row => ({ id: row.id, date: row.date, type: row.activity_type ?? '', minutes: Number(row.duration_minutes) || 0, km: Number(row.distance_km) || 0, calories: Number(row.calories) || 0 })),
    meals: rows.meals.map(row => ({
      date: row.date, calories: Number(row.calories) || 0,
      protein: recorded(row.protein), carbs: recorded(row.carbs), fat: recorded(row.fat), fibre: recorded(row.fiber),
      sugar: recorded(row.sugar), sodium: recorded(row.sodium), potassium: recorded(row.potassium), caffeine: recorded(row.caffeine),
    })),
    water: [...water, ...habits.filter(row => Number(row.water_intake) > 0 && !waterDays.has(row.date)).map(row => ({ date: row.date, litres: Number(row.water_intake) }))],
  };
}
