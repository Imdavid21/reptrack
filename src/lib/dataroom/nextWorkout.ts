/** The next workout under the person's own settings: how many sets of each lift, and what to go for in them. */
import { nextSession, PPL_PROGRAM, type Phase, type PrescriptionExercise, type SessionKey } from '@/lib/adaptivePpl';
import { sessionVolumePlan, decidingSet } from '@/lib/advanced/engine';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { getBodyPart } from '@/lib/exerciseClassification';
import { parseRepRange, suggestProgression } from '@/lib/progression';
import { formatNumber, plural } from './format';
import { findLift, formatHold, liftSessions } from './lifts';
import { formatDate } from './periods';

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

/** Sets of an exercise under the settings, counted the way the plan before a workout counts them. */
export function setsFor({ name, phase, sets }: PrescriptionExercise, { specializationMuscles, sessionVolumeModifier }: PlanSettings): number {
  const isFocus = specializationMuscles.some(muscle => muscle.toLowerCase() === getBodyPart(name).toLowerCase());
  const fewest = phase === 'primary' || phase === 'compound' ? 2 : 1;
  return Math.max(fewest, sessionVolumePlan(sets, sessionVolumeModifier).targetSets + (isFocus ? 1 : 0));
}

export interface NextLift {
  name: string;
  /** What to go for: "30 kg", "+2.5 kg", "21 reps" or "50 s". Null for a lift that was never done. */
  goal: string | null;
  /** "4 × 8-12", or "3 sets" when the goal is the reps themselves. */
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

export function nextWorkout(timeline: BodyTimeline, next: SessionKey, settings: PlanSettings): NextWorkout {
  const key = next === 'recovery' ? nextSession(next) : next;
  const exercises = workingExercises(key).map(exercise => ({ exercise, planned: setsFor(exercise, settings) }));
  return {
    name: PPL_PROGRAM[key].name,
    after: key === next ? null : PPL_PROGRAM[next].name,
    sets: exercises.reduce((sum, { planned }) => sum + planned, 0),
    programmeSets: exercises.reduce((sum, { exercise }) => sum + exercise.sets, 0),
    lifts: exercises.map(({ exercise, planned }) => nextLift(timeline, exercise, planned)),
  };
}

const LONGER_HOLD_S = 5, FIRST_LOAD_KG = 2.5;

function nextLift(timeline: BodyTimeline, { name, reps: range }: PrescriptionExercise, planned: number): NextLift {
  const side = range.endsWith('/side') ? ' a side' : '';
  const inRange = `${planned} × ${range.replace(' sec', ' s').replace('/side', side)}`, onlySets = `${plural(planned, 'set')}${side}`;
  const lift = findLift(timeline, name);
  const sessions = lift ? liftSessions(lift) : [];
  // Without a typed weight there is nothing to add to, so the last session that has one counts.
  const last = sessions.filter(session => session.sets.some(set => set.weight > 0)).at(-1) ?? sessions.at(-1);
  if (!lift || !last) return { name, goal: null, sets: inRange, reason: 'First time, start easy' };

  const target = `${planned}x${range}`, { low, high } = parseRepRange(target);
  const loaded = last.sets.filter(set => set.weight > 0);
  const { weight, reps } = decidingSet(loaded.length ? loaded : last.sets, low) ?? last.best;
  const day = formatDate(timeline.days[last.day], timeline.days[timeline.days.length - 1]);

  if (lift.kind === 'timed') return { name, goal: formatHold(last.best.reps + LONGER_HOLD_S), sets: onlySets, reason: `${formatHold(last.best.reps)} on ${day}, hold ${LONGER_HOLD_S} s longer` };

  if (lift.kind === 'added' && !loaded.length && last.sets.every(set => set.reps >= high)) return { name, goal: `+${FIRST_LOAD_KG} kg`, sets: inRange, reason: `${plural(reps, 'rep')} without weight on ${day}` };

  const did = `${plural(reps, 'rep')} on ${day}`;
  const rule = suggestProgression(name, target, { weight, reps });
  if (!weight) return { name, goal: plural(Number(rule.reps), 'rep'), sets: onlySets, reason: `${did}, ${Number(rule.reps) === reps + 1 ? 'one more' : `aim for ${rule.reps}`}` };
  const next = Number.parseFloat(rule.weight);
  return {
    name, sets: inRange,
    goal: `${lift.kind === 'added' ? '+' : ''}${formatNumber(next, 2)} kg`,
    reason: `${did}, ${next > weight ? `add ${formatNumber(next - weight, 1)} kg` : `aim for ${reps < low ? `at least ${low}` : high}`}`,
  };
}
