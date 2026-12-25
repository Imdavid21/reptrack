/** What is worth knowing today, in words: a conclusion, the numbers behind it, and the page that shows more. */
import type { DataroomRangeKey } from '@/contexts/DataroomRangeContext';
import { BODY_REGIONS } from '@/lib/avatar/bodyMesh';
import { setsInWindow, type BodyTimeline } from '@/lib/avatar/timeline';
import { LANDMARKS } from '@/lib/muscleInsights';
import { averageOf, energyBalance, trackOf } from './energy';
import { formatChange, formatFixed, formatNumber, formatSigned, joinNames, sentenceCase } from './format';
import type { Goals } from './goals';
import { liftChange, liftSessions } from './lifts';
import { daysWith, splitRange, type Span } from './ranges';
import { weightChange, weightOutlook } from './weight';

export interface Finding {
  title: string;
  detail: string;
  to: string;
  /** The range in which that page shows the same. */
  range: DataroomRangeKey;
}

/** Habits are judged over four weeks and results over three months: long enough that one odd week does not decide. */
const HABIT_DAYS = 28, RESULT_DAYS = 90;
const HABIT_RANGE = '30D', RESULT_RANGE = '3M';

const lastDays = (timeline: BodyTimeline, days: number): Span => ({ from: Math.max(0, timeline.days.length - days), to: timeline.days.length - 1 });

type Energy = Parameters<typeof energyBalance>[0];

/** The findings that apply, those closest to the goal first. Energy is null when what was burned is not known. */
export function findings(timeline: BodyTimeline, goals: Goals, energy: Energy | null): Finding[] {
  return [
    weightAgainstGoal(timeline),
    logAgainstScale(timeline, energy),
    liftsMoving(timeline),
    neglectedMuscles(timeline),
    foodAgainstGoal(timeline, goals),
    nightsMissing(timeline),
  ].filter((finding): finding is Finding => finding !== null);
}

function weightAgainstGoal(timeline: BodyTimeline): Finding | null {
  const { goal, weight } = timeline;
  const change = weightChange(timeline, RESULT_DAYS) ?? weightChange(timeline, HABIT_DAYS);
  if (!goal || !change) return null;
  const current = weight[weight.length - 1], left = current - goal.weightKg;
  const goalText = `your goal of ${formatNumber(goal.weightKg, 1)} kg`;
  const period = change.days === RESULT_DAYS ? '3 months' : '4 weeks';
  const title = {
    reached: 'You are at your goal weight',
    steady: 'Your weight is holding steady',
    away: 'Your weight is moving away from your goal',
    toward: 'Your weight is moving toward your goal',
  }[weightOutlook(current, goal.weightKg, change.perWeek).state];
  const distance = Math.abs(left) < 0.25 ? `at ${goalText}` : `${formatFixed(Math.abs(left), 1)} kg ${left > 0 ? 'above' : 'below'} ${goalText}`;
  const moved = Math.abs(change.kg) < 0.05 ? 'No change' : `${formatSigned(change.kg, 1)} kg`;
  return { title, detail: `${moved} in ${period}, ${distance}.`, to: '/app/dataroom/body', range: change.days === RESULT_DAYS ? RESULT_RANGE : HABIT_RANGE };
}

/** Kilos by which paper and scale may differ before it means something. Water alone moves weight by one or two. */
const LOG_ERROR_KG = 2;

function logAgainstScale(timeline: BodyTimeline, energy: Energy | null): Finding | null {
  const [{ from }] = splitRange(timeline.days.length, RESULT_DAYS);
  const balance = energy && energyBalance(energy, timeline, { from, to: timeline.days.length - 1 })?.weight;
  if (!balance || Math.abs(balance.paperKg - balance.scaleKg) < LOG_ERROR_KG) return null;
  const { paperKg, scaleKg, days } = balance;
  const moved = (kg: number) => `${kg < 0 ? 'lost' : 'gained'} ${formatFixed(Math.abs(kg), 1)} kg`;
  const scale = Math.abs(scaleKg) < 0.05 ? 'The scale shows no change.' : `On the scale you ${moved(scaleKg)}.`;
  return {
    title: 'Your food log and the scale disagree',
    detail: `By the log you would have ${moved(paperKg)} in ${formatNumber(days / 7)} weeks. ${scale}`,
    to: '/app/dataroom/nutrition', range: RESULT_RANGE,
  };
}

/** A lift has moved when its change is larger than this; smaller ones are ordinary ups and downs. */
const MOVED = 0.05;
const ENOUGH_LIFTS = 5;

function liftsMoving(timeline: BodyTimeline): Finding | null {
  // The days of the 3-month charts it links to.
  const span = { from: splitRange(timeline.days.length, RESULT_DAYS)[0].from, to: timeline.days.length - 1 };
  // The timeline lists lifts by how much they were trained, so the first examples are the ones that matter most.
  const changes = timeline.lifts.flatMap(lift => {
    const change = liftChange(liftSessions(lift), span);
    return change === null ? [] : [{ name: lift.exercise, change }];
  });
  if (changes.length < ENOUGH_LIFTS) return null;
  const up = changes.filter(lift => lift.change > MOVED), down = changes.filter(lift => lift.change < -MOVED);
  const named = (lifts: typeof changes) => lifts.map(lift => `${lift.name} ${formatChange(lift.change)}`).join(', ');
  const rising = up.length >= down.length;
  const [main, other] = rising ? [up, down] : [down, up];
  if (main.length < changes.length / 3) return null;
  return {
    title: `${main.length} of ${changes.length} lifts went ${rising ? 'up' : 'down'} in 3 months`,
    detail: `${named(main.slice(0, 2))}.${other.length ? ` ${rising ? 'Down' : 'Up'}: ${named(other.slice(0, 1))}${other.length > 1 ? ` and ${other.length - 1} more` : ''}.` : ''}`,
    to: '/app/dataroom/training', range: RESULT_RANGE,
  };
}

/** Share of the smallest useful amount below which a muscle is called neglected. */
const NEGLECTED = 0.75;

function neglectedMuscles(timeline: BodyTimeline): Finding | null {
  const { from, to } = lastDays(timeline, HABIT_DAYS);
  if (!daysWith(timeline.domains.training.counts, { from, to })) return null;
  const weeks = (to - from + 1) / 7;
  const short = BODY_REGIONS
    .map(region => ({ region, sets: setsInWindow(timeline, region, to, to - from + 1) / weeks, least: LANDMARKS[region]?.mev ?? 0 }))
    .filter(({ sets, least }) => sets < least * NEGLECTED)
    .sort((a, b) => a.sets / a.least - b.sets / b.least);
  if (!short.length) return null;
  const shown = short.slice(0, 3);
  return {
    title: `${sentenceCase(joinNames(shown.map(({ region }) => region)))} ${short.length > shown.length ? `and ${short.length - shown.length} more get` : shown.length > 1 ? 'get' : 'gets'} too little work`,
    detail: `${shown.some(({ sets }) => sets >= 0.05) ? `${joinNames(shown.map(({ sets }) => formatNumber(sets, 1)))} sets a week` : 'No sets'} in the last 4 weeks. Growth takes at least ${joinNames(shown.map(({ least }) => formatNumber(least)))} a week.`,
    to: '/app/dataroom/training', range: HABIT_RANGE,
  };
}

/** Share of a daily goal by which the average may miss it. */
const NEAR_GOAL = 0.1;
/** Full days needed before an average says something about a habit. */
const ENOUGH_DAYS = 10;

function foodAgainstGoal(timeline: BodyTimeline, goals: Goals): Finding | null {
  const span = lastDays(timeline, HABIT_DAYS);
  const average = (what: 'calories' | 'protein') => { const { value, days } = averageOf(trackOf(timeline, what), span); return days < ENOUGH_DAYS ? null : value; };
  const page = { to: '/app/dataroom/nutrition', range: HABIT_RANGE } as const;
  const protein = average('protein'), proteinGoal = goals.nutrients.protein;
  if (protein !== null && proteinGoal && protein < proteinGoal * (1 - NEAR_GOAL)) {
    return { title: `Protein is ${formatNumber(proteinGoal - protein)} g a day short`, detail: `${formatNumber(protein)} g a day in the last 4 weeks, goal ${formatNumber(proteinGoal)} g.`, ...page };
  }
  const calories = average('calories');
  if (calories !== null && goals.calories && Math.abs(calories / goals.calories - 1) > NEAR_GOAL) {
    const apart = calories - goals.calories;
    return { title: `You eat ${formatNumber(Math.abs(apart))} kcal a day ${apart > 0 ? 'more' : 'less'} than planned`, detail: `${formatNumber(calories)} kcal a day in the last 4 weeks, goal ${formatNumber(goals.calories)}.`, ...page };
  }
  return null;
}

function nightsMissing(timeline: BodyTimeline): Finding | null {
  const { counts } = timeline.domains.sleep;
  const span = lastDays(timeline, HABIT_DAYS), nights = daysWith(counts, span), days = span.to - span.from + 1;
  // Only for someone who logs sleep at all.
  if (days < HABIT_DAYS || nights >= days / 2 || !daysWith(counts, lastDays(timeline, RESULT_DAYS))) return null;
  return {
    title: 'Most nights are missing from your log',
    detail: `${nights} of the last ${days} nights have a sleep time. More of them would show how sleep affects your lifts.`,
    to: '/app/dataroom/recovery', range: HABIT_RANGE,
  };
}
