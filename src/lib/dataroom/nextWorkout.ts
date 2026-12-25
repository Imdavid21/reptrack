/** The next workout under the person's own settings: how many sets of each lift, and what to go for in them. */
import { nextSession, PPL_PROGRAM, type Phase, type PrescriptionExercise, type SessionKey } from '@/lib/adaptivePpl';
import { sessionVolumePlan, decidingSet } from '@/lib/advanced/engine';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { getBodyPart } from '@/lib/exerciseClassification';
import { parseRepRange, suggestProgression } from '@/lib/progression';
import { formatNumber, plural } from './format';
import { findLift, formatHold, liftSessions } from './lifts';
import { formatDate } from './periods';
import { median } from './ranges';

export interface PlanSettings { specializationMuscles: string[]; sessionVolumeModifier: number }

/** Sets are whole and no exercise has more than four, so a change of a tenth rounds away. A fifth is one set of three or four. */
export const VOLUMES = [
  { value: 'fewer', label: 'Fewer', modifier: 0.8 },
  { value: 'normal', label: 'Normal', modifier: 1 },
  { value: 'more', label: 'More', modifier: 1.2 },
] as const;
export const volumeOf = (modifier: number) => (Math.abs(modifier - 1) < 0.125 ? 'normal' : modifier < 1 ? 'fewer' : 'more');

/** Every muscle the rotation has exercises for, from the top of the body down. */
export const FOCUS_MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Core', 'Quads', 'Hamstrings', 'Calves'];
export const MOST_FOCUS_MUSCLES = 4;

/** Turns a focus muscle on or off. One too many replaces the one chosen first. */
export const toggleFocus = (muscles: string[], muscle: string) =>
  (muscles.includes(muscle) ? muscles.filter(item => item !== muscle) : [...muscles, muscle].slice(-MOST_FOCUS_MUSCLES));

const fewestSets = ({ phase }: PrescriptionExercise) => (phase === 'primary' || phase === 'compound' ? 2 : 1);

/** Sets of an exercise under the settings. */
export function setsFor(exercise: PrescriptionExercise, { specializationMuscles, sessionVolumeModifier }: PlanSettings): number {
  const isFocus = specializationMuscles.some(muscle => muscle.toLowerCase() === getBodyPart(exercise.name).toLowerCase());
  return Math.max(fewestSets(exercise), sessionVolumePlan(exercise.sets, sessionVolumeModifier).targetSets + (isFocus ? 1 : 0));
}

export interface NextLift {
  name: string;
  /** What to go for: "30 kg", "+2.5 kg", "21 reps" or "50 s". Null for a lift that was never done. */
  goal: string | null;
  /** The weight in it. 0 when the goal is something else. */
  load: number;
  /** "4 × 8–12", or "3 sets" when the goal is the reps themselves. */
  sets: string;
  /** "8 reps on Dec 18, aim for 12" */
  reason: string;
}

export interface NextWorkout {
  name: string;
  /** The day without lifting that comes before it, when that one is next. */
  after: string | null;
  sets: number;
  /** Sets of the programme itself. */
  programmeSets: number;
  lifts: NextLift[];
}

const WORKING_PHASES: Phase[] = ['primary', 'compound', 'specialization', 'accessory', 'core'];
export const workingExercises = (key: SessionKey) => PPL_PROGRAM[key].exercises.filter(({ phase }) => WORKING_PHASES.includes(phase));

export interface PlannedExercise { exercise: PrescriptionExercise; sets: number }

/** The exercises of a session with their sets under the settings. */
export const planSession = (key: SessionKey, settings: PlanSettings): PlannedExercise[] => workingExercises(key).map(exercise => ({ exercise, sets: setsFor(exercise, settings) }));
export const countSets = (plan: { sets: number }[]) => plan.reduce((sum, { sets }) => sum + sets, 0);

export function nextWorkout(timeline: BodyTimeline, next: SessionKey, settings: PlanSettings): NextWorkout {
  const key = next === 'recovery' ? nextSession(next) : next;
  const plan = planSession(key, settings);
  return {
    name: PPL_PROGRAM[key].name,
    after: key === next ? null : PPL_PROGRAM[next].name,
    sets: countSets(plan),
    programmeSets: countSets(workingExercises(key)),
    lifts: plan.map(item => nextLift(timeline, item)),
  };
}

const RECENT_WORKOUTS = 20;

/** Minutes a set takes with warm-up and rest, judged by the last workouts that have a time. Null when fewer than three do. */
export function minutesPerSet({ workouts, trainingMinutes, domains: { training } }: BodyTimeline): number | null {
  const untimed = new Set(workouts.filter(({ minutes }) => !minutes).map(({ day }) => day));
  const timed = [...new Set(workouts.map(({ day }) => day))].filter(day => !untimed.has(day) && training.counts[day]).slice(-RECENT_WORKOUTS);
  return timed.length < 3 ? null : median(timed.map(day => trainingMinutes[day] / training.counts[day]));
}

/** The part of a plan that fits in so many sets. Every exercise gets shorter first, then the last ones go, so the main lifts stay. */
export function shortenPlan(plan: PlannedExercise[], most: number): PlannedExercise[] {
  const sets = plan.map(item => item.sets);
  let over = countSets(plan) - most, kept = plan.length;
  for (; over > 0; over--) {
    const spare = plan.map(({ exercise }, i) => sets[i] - fewestSets(exercise)), highest = Math.max(...spare);
    if (highest <= 0) break;
    sets[spare.lastIndexOf(highest)]--;
  }
  while (over > 0 && kept > 1) over -= sets[--kept];
  return plan.slice(0, kept).map(({ exercise }, i) => ({ exercise, sets: sets[i] }));
}

/** How long a workout may be. The times count sets at the person's own pace. */
export const LENGTHS = [
  { value: '30', label: '30 min' },
  { value: '45', label: '45 min' },
  { value: '60', label: '1 h' },
  { value: 'full', label: 'Full' },
  { value: 'extra', label: 'Extra', name: 'Extra, one more set in each exercise' },
] as const;
export type Length = (typeof LENGTHS)[number]['value'];

export function planOfLength(plan: PlannedExercise[], length: Length, pace: number): PlannedExercise[] {
  if (length === 'full') return plan;
  if (length === 'extra') return plan.map(item => ({ ...item, sets: item.sets + 1 }));
  return shortenPlan(plan, Math.floor(Number(length) / pace));
}

const sideOf = (range: string) => (range.endsWith('/side') ? ' a side' : '');
/** "4 × 8–12", "2 × 30–45 s a side" */
export const describePlanned = ({ exercise: { reps }, sets }: PlannedExercise) => `${sets} × ${reps.replace('-', '–').replace(' sec', ' s').replace('/side', sideOf(reps))}`;

const LONGER_HOLD_S = 5, FIRST_LOAD_KG = 2.5;

export function nextLift(timeline: BodyTimeline, item: PlannedExercise): NextLift {
  const { exercise: { name, reps: range }, sets: planned } = item;
  const inRange = describePlanned(item), onlySets = `${plural(planned, 'set')}${sideOf(range)}`;
  const lift = findLift(timeline, name);
  const sessions = lift ? liftSessions(lift) : [];
  // Without a typed weight there is nothing to add to, so the last session that has one counts.
  const last = sessions.filter(session => session.sets.some(set => set.weight > 0)).at(-1) ?? sessions.at(-1);
  if (!lift || !last) return { name, goal: null, load: 0, sets: inRange, reason: 'First time, start easy' };

  const target = `${planned}x${range}`, { low, high } = parseRepRange(target);
  const loaded = last.sets.filter(set => set.weight > 0);
  const { weight, reps } = decidingSet(loaded.length ? loaded : last.sets, low) ?? last.best;
  const day = formatDate(timeline.days[last.day], timeline.days[timeline.days.length - 1]);

  if (lift.kind === 'timed') return { name, goal: formatHold(last.best.reps + LONGER_HOLD_S), load: 0, sets: onlySets, reason: `${formatHold(last.best.reps)} on ${day}, hold ${LONGER_HOLD_S} s longer` };

  if (lift.kind === 'added' && !loaded.length && last.sets.every(set => set.reps >= high)) return { name, goal: `+${FIRST_LOAD_KG} kg`, load: FIRST_LOAD_KG, sets: inRange, reason: `${plural(reps, 'rep')} without weight on ${day}` };

  const did = `${plural(reps, 'rep')} on ${day}`;
  const rule = suggestProgression(name, target, { weight, reps });
  if (!weight) return { name, goal: plural(Number(rule.reps), 'rep'), load: 0, sets: onlySets, reason: `${did}, ${Number(rule.reps) === reps + 1 ? 'one more' : `aim for ${rule.reps}`}` };
  const next = Number.parseFloat(rule.weight);
  return {
    name, sets: inRange, load: next,
    goal: `${lift.kind === 'added' ? '+' : ''}${formatNumber(next, 2)} kg`,
    reason: `${did}, ${next > weight ? `add ${formatNumber(next - weight, 1)} kg` : `aim for ${reps < low ? `at least ${low}` : high}`}`,
  };
}
