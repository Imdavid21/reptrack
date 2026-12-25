/**
 * What goes together in a person's own log: a fixed list of comparisons, each between two kinds of days or weeks.
 *
 * What is compared, and where the line between the two sides runs, is settled here in round numbers and never searched
 * for in the data. Looking for the split with the largest difference finds one in pure chance.
 */
import type { BodyRegion } from '@/lib/avatar/bodyMesh';
import type { BodyTimeline, LiftTrack } from '@/lib/avatar/timeline';
import { parseDateKey } from '@/lib/dateKey';
import { formatNumber } from './format';
import type { Goals } from './goals';
import { daysWith } from './ranges';

/** Strength as a share of the usual, kg gained over a week, kcal a day, or hours of sleep. */
export type Outcome = 'lifts' | 'weight' | 'food' | 'sleep';

export type Verdict =
  /** The two sides differ by more than chance explains. */
  | 'clear'
  /** Whatever difference there is, it is too small to matter. */
  | 'same'
  /** A difference that matters is neither shown nor ruled out. */
  | 'open'
  /** One side has too few days or weeks to be compared. */
  | 'thin';

export interface Side {
  label: string;
  /** Days, or weeks for weight. */
  count: number;
  /** Average of the outcome, or null when there is nothing on this side. */
  mean: number | null;
}

/** What has to be logged often enough for a comparison to be made. */
export type Need = 'nights' | 'food' | 'weighIns';

export interface Pattern {
  outcome: Outcome;
  verdict: Verdict;
  /** What was found, or only what was compared when it is open or thin. */
  title: string;
  sides: [Side, Side];
  needs: Need[];
}

/** The smallest number of days or weeks on either side that is compared. */
export const ENOUGH = 8;

/** The smallest difference worth knowing about, and how to say it. */
export const MATTERS: Record<Outcome, { least: number; text: string }> = {
  lifts: { least: 0.05, text: '5% (two reps on a set of eight)' },
  weight: { least: 0.25, text: '250 g a week' },
  food: { least: 250, text: '250 kcal' },
  sleep: { least: 0.5, text: 'half an hour' },
};

export const COMPARISONS = 12;
/**
 * How many standard errors an average may be off: the level of 0.05 / 12, two-sided. At the usual one in twenty, twelve
 * comparisons would show a link that is not there on almost every second page. Dividing that level by their number
 * (Bonferroni) keeps the chance of even one false link on the whole page at one in twenty.
 */
const STRICT = 2.865;

/** The same level for few days: the t value for these degrees of freedom, by Cornish and Fisher's expansion. */
function strictT(freedom: number): number {
  const z = STRICT;
  return z + (z ** 3 + z) / (4 * freedom) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * freedom ** 2) + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * freedom ** 3);
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const average = (values: number[]) => sum(values) / values.length;
const fromAverage = (values: number[]) => values.map(value => value - average(values));
const squares = (values: number[]) => sum(values.map(value => value ** 2));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/** A value on the day it belongs to, or on the Monday of its week. */
interface Dated { day: number; value: number }
interface Point extends Dated { first: boolean }

/** How far apart two days may be and still belong to the same phase. */
const PHASE_DAYS = 42;

/**
 * By how much phases widen the uncertainty of a difference. Two months of eating less that happen to be two months of
 * poor lifts are one coincidence, not sixty. It widens only when both sides of the link come in phases (Bartlett's
 * variance for two series that each resemble their own past). A phase outlasts a week, so the resemblance is averaged
 * over one: the rhythm of a person who trains from Monday to Friday is no phase.
 */
function widenedByPhases(points: Point[]): number {
  const cause = fromAverage(points.map(point => Number(point.first))), effect = fromAverage(points.map(point => point.value));
  const apart = Array.from({ length: PHASE_DAYS + 1 }, () => ({ cause: 0, effect: 0, pairs: 0 }));
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length && points[j].day - points[i].day <= PHASE_DAYS; j++) {
    const pair = apart[points[j].day - points[i].day];
    pair.cause += cause[i] * cause[j];
    pair.effect += effect[i] * effect[j];
    pair.pairs++;
  }
  let alike = 0;
  for (let days = 1; days <= PHASE_DAYS; days++) {
    const week = apart.slice(Math.max(1, days - 3), days + 4), pairs = sum(week.map(item => item.pairs));
    if (pairs) alike += apart[days].cause * sum(week.map(item => item.effect)) / pairs;
  }
  return Math.max(1, 1 + 2 * alike * points.length / (squares(cause) * squares(effect)));
}

/** Compares the two sides by Welch's interval for the difference of two averages, which lets either side vary more. */
export function judge(points: Point[], matters: number): Verdict {
  const sides = [true, false].map(first => points.filter(point => point.first === first).map(point => point.value));
  if (sides.some(side => side.length < ENOUGH)) return 'thin';
  const [a, b] = sides.map(side => squares(fromAverage(side)) / (side.length - 1) / side.length);
  const difference = average(sides[0]) - average(sides[1]);
  let reach = 0;
  if (a + b > 0) {
    const widened = widenedByPhases(points);
    const freedom = (a + b) ** 2 / (a ** 2 / (sides[0].length - 1) + b ** 2 / (sides[1].length - 1)) / widened;
    reach = strictT(freedom) * Math.sqrt((a + b) * widened);
  }
  if (Math.abs(difference) > reach) return 'clear';
  return Math.abs(difference) + reach < matters ? 'same' : 'open';
}

/** Sessions before and after a day that tell what a lift is usually good for around then, and how far off they may be. */
const NEIGHBOURS = 3, NEIGHBOURS_NEEDED = 2, NEIGHBOUR_DAYS = 56;
/** Further off than this is other equipment, another rep range or a typing mistake, not a good or a bad day. */
export const BELIEVABLE = 0.25;

interface LiftOnDay extends Dated {
  /** Days since its main muscle was last trained. */
  rest: number;
}

/**
 * Every lift of every session as a share above or below the same lift just before and just after it. Against the sessions
 * before alone, a person who gets stronger would always be above their usual, most of all in the months they gain fastest.
 */
export function liftsAgainstUsual({ lifts }: Pick<BodyTimeline, 'lifts'>): LiftOnDay[] {
  const trained = new Map<BodyRegion, Set<number>>();
  for (const lift of lifts) for (const region of mainRegions(lift)) {
    trained.set(region, new Set([...trained.get(region) ?? [], ...lift.sets.map(set => set.day)]));
  }
  const lastTrained = (region: BodyRegion, day: number) => Math.max(...[...trained.get(region) ?? []].filter(other => other < day));

  return lifts.flatMap(lift => lift.sessions.flatMap(({ day, strength }, i) => {
    const near = lift.sessions.filter(other => Math.abs(other.day - day) <= NEIGHBOUR_DAYS), at = near.indexOf(lift.sessions[i]);
    // As many before as after, or progress would show up as a difference.
    const reach = Math.min(NEIGHBOURS, at, near.length - 1 - at);
    if (reach < NEIGHBOURS_NEEDED) return [];
    const usual = median([...near.slice(at - reach, at), ...near.slice(at + 1, at + 1 + reach)].map(session => session.strength));
    const value = strength / usual - 1;
    return Math.abs(value) > BELIEVABLE ? [] : [{ day, value, rest: day - Math.max(...mainRegions(lift).map(region => lastTrained(region, day))) }];
  }));
}

/** The muscle a lift trains most, or several when they share it equally. */
function mainRegions({ regions }: LiftTrack): BodyRegion[] {
  const most = Math.max(...regions.map(item => item.fraction));
  return regions.filter(item => item.fraction === most).map(item => item.region);
}

/** One value for each day, the average of its lifts, so that a day with many lifts does not count more. */
function perDay(lifts: Dated[]): Dated[] {
  const days = new Map<number, number[]>();
  for (const { day, value } of lifts) days.set(day, [...days.get(day) ?? [], value]);
  return [...days].map(([day, values]) => ({ day, value: average(values) }));
}

/** Days either side in which something has to have been logged for a day without it to mean that there was none. */
const IN_USE_DAYS = 7;
const FULL_FOOD_DAYS_A_WEEK = 4, WEIGH_INS_AT_AN_END = 2;
const DEFAULT_KCAL = 2000, DEFAULT_PROTEIN = 150, DEFAULT_SLEEP = 8;

/** With less than half of the goal, only a part of the day was logged. */
export const fullDayFrom = (goals: Goals) => (goals.calories ?? DEFAULT_KCAL) / 2;

interface Week { monday: number; kg: number; kcal: number; activeHours: number }

/** What the log says about a day or a week. What it does not say is NaN, which lies on neither side of any line. */
function readLog(timeline: BodyTimeline, goals: Goals) {
  const { domains: { food, sleep, activity }, nutrients: { protein, caffeine }, workoutCounts, workouts, trainingMinutes, days, weighIns } = timeline;
  const today = days.length - 1, enoughFood = fullDayFrom(goals);
  const inUse = (logged: ArrayLike<number>, from: number, to: number) => daysWith(logged, { from: Math.max(0, from), to: Math.min(today, to) }) > 0;
  const orNone = (logged: ArrayLike<number>, amounts: ArrayLike<number>) => (day: number) => {
    if (day < 0) return NaN;
    if (logged[day]) return amounts[day];
    return inUse(logged, day - IN_USE_DAYS, day + IN_USE_DAYS) ? 0 : NaN;
  };
  // Today is not over yet.
  const kcal = (day: number) => (day < today && food.amounts[day] >= enoughFood ? food.amounts[day] : NaN);
  const isFull = (day: number) => !Number.isNaN(kcal(day));
  // Meals store 0 where caffeine was never entered, so only an amount shows that it was being recorded.
  const anyCaffeine = orNone(caffeine.amounts, caffeine.amounts);
  const around = (day: number) => weighIns.filter(item => Math.abs(item.day - day) <= 3).map(item => item.kg);

  /**
   * Whole calendar weeks. The scale at either end is the average of the three days before and after: one reading can be
   * a kilo off with water, so each end needs two.
   */
  const mondays: number[] = [];
  for (let day = (8 - parseDateKey(days[0]).getDay()) % 7; day + 10 <= today; day += 7) mondays.push(day);
  const weeks = mondays.flatMap<Week>(monday => {
    const start = around(monday), end = around(monday + 7);
    if (Math.min(start.length, end.length) < WEIGH_INS_AT_AN_END) return [];
    const week = Array.from({ length: 7 }, (_, i) => monday + i), full = week.filter(isFull);
    const timed = inUse(activity.counts, monday - IN_USE_DAYS, monday + 6 + IN_USE_DAYS) && !workouts.some(({ day, minutes }) => !minutes && week.includes(day));
    return [{
      monday,
      kg: average(end) - average(start),
      kcal: full.length < FULL_FOOD_DAYS_A_WEEK ? NaN : average(full.map(kcal)),
      activeHours: timed ? sum(week.map(day => activity.amounts[day] + trainingMinutes[day])) / 60 : NaN,
    }];
  });

  return {
    kcal,
    protein: (day: number) => (isFull(day) && protein.meals[day] === food.counts[day] ? protein.amounts[day] : NaN),
    caffeine: (day: number) => (isFull(day) ? anyCaffeine(day) : NaN),
    hours: (day: number) => (sleep.counts[day] ? sleep.amounts[day] : NaN),
    activeMinutes: orNone(activity.counts, activity.amounts),
    workouts: orNone(workoutCounts, workoutCounts),
    weeks,
    weeksInAll: mondays.length,
  };
}

interface Question {
  outcome: Outcome;
  needs?: Need[];
  topic: string;
  /** What is found when the first side is higher, when it is lower, and when neither is. */
  higher: string; lower: string; same: string;
  first: [label: string, values: Dated[]];
  second: [label: string, values: Dated[]];
}

function compare({ outcome, needs = [], topic, higher, lower, same, first, second }: Question): Pattern {
  const points = [...first[1].map(item => ({ ...item, first: true })), ...second[1].map(item => ({ ...item, first: false }))].sort((a, b) => a.day - b.day);
  const verdict = judge(points, MATTERS[outcome].least);
  const side = ([label, values]: Question['first']): Side => ({ label, count: values.length, mean: values.length ? average(values.map(item => item.value)) : null });
  const sides: Pattern['sides'] = [side(first), side(second)];
  const found = (sides[0].mean ?? 0) > (sides[1].mean ?? 0) ? higher : lower;
  return { outcome, verdict, title: verdict === 'clear' ? found : verdict === 'same' ? same : topic, sides, needs };
}

/** All comparisons, whether or not they show anything. */
export function findPatterns(timeline: BodyTimeline, goals: Goals): Pattern[] {
  const { kcal, protein, caffeine, hours, activeMinutes, workouts, weeks } = readLog(timeline, goals);
  const daily = (read: (day: number) => number) => timeline.days.map((_, day) => ({ day, value: read(day) })).filter(item => !Number.isNaN(item.value));
  const lifts = liftsAgainstUsual(timeline), lifted = perDay(lifts), eaten = daily(kcal), slept = daily(hours);
  const on = (values: Dated[], test: (day: number) => boolean) => values.filter(({ day }) => test(day));
  const restedFor = (test: (rest: number) => boolean) => perDay(lifts.filter(({ rest }) => test(rest)));
  const scale = (test: (week: Week) => boolean) => weeks.filter(test).map(({ monday, kg }) => ({ day: monday, value: kg }));
  const inARow: number[] = [];
  for (const count of timeline.workoutCounts) inARow.push(count ? (inARow.at(-1) ?? 0) + 1 : 0);

  // The low side is a round number clearly below the goal, so that the two sides are different days and not a coin toss.
  const kcalGoal = goals.calories ?? DEFAULT_KCAL, kcalLow = Math.round(kcalGoal * 0.75 / 100) * 100;
  const proteinGoal = goals.nutrients.protein ?? DEFAULT_PROTEIN, proteinLow = Math.round(proteinGoal * 0.75 / 25) * 25;
  const longNight = goals.sleepHours ?? DEFAULT_SLEEP, shortNight = longNight - 1;
  const kcalText = `${formatNumber(kcalGoal)} kcal`, longText = `${formatNumber(longNight, 1)} h or more`, shortText = `Under ${formatNumber(shortNight, 1)} h`;

  return [
    compare({
      outcome: 'lifts', needs: ['nights'], topic: 'Lifts after a long night',
      higher: 'You lift more after a long night', lower: 'You lift less after a long night', same: 'You lift the same after a short night',
      first: [longText, on(lifted, day => hours(day) >= longNight)],
      second: [shortText, on(lifted, day => hours(day) < shortNight)],
    }),
    compare({
      outcome: 'lifts', needs: ['food'], topic: 'Lifts the day after eating more',
      higher: 'You lift more the day after eating more', lower: 'You lift less the day after eating more', same: 'You lift the same the day after eating less',
      first: [`${kcalText} or more`, on(lifted, day => kcal(day - 1) >= kcalGoal)],
      second: [`Under ${formatNumber(kcalLow)} kcal`, on(lifted, day => kcal(day - 1) < kcalLow)],
    }),
    compare({
      outcome: 'lifts', needs: ['food'], topic: 'Lifts the day after more protein',
      higher: 'You lift more the day after more protein', lower: 'You lift less the day after more protein', same: 'You lift the same the day after less protein',
      first: [`${formatNumber(proteinGoal)} g or more`, on(lifted, day => protein(day - 1) >= proteinGoal)],
      second: [`Under ${formatNumber(proteinLow)} g`, on(lifted, day => protein(day - 1) < proteinLow)],
    }),
    compare({
      outcome: 'lifts', needs: ['food'], topic: 'Lifts with caffeine',
      higher: 'You lift more with caffeine', lower: 'You lift less with caffeine', same: 'You lift the same with and without caffeine',
      first: ['100 mg or more', on(lifted, day => caffeine(day) >= 100)],
      second: ['No caffeine', on(lifted, day => caffeine(day) === 0)],
    }),
    compare({
      outcome: 'lifts', topic: 'Lifts after a day off',
      higher: 'You lift more after a day off', lower: 'You lift less after a day off', same: 'You lift the same on the third day in a row',
      first: ['First day', on(lifted, day => inARow[day] === 1)],
      second: ['Third day or later', on(lifted, day => inARow[day] >= 3)],
    }),
    compare({
      outcome: 'lifts', topic: 'Lifts after a week of rest for the muscle',
      higher: 'Muscles lift more after a week of rest', lower: 'Muscles lift less after a week of rest', same: 'Muscles lift the same after a short rest',
      first: ['A week or more', restedFor(rest => rest >= 7)],
      second: ['4 days or less', restedFor(rest => rest <= 4)],
    }),
    compare({
      outcome: 'lifts', topic: 'Lifts the day after an activity',
      higher: 'You lift more the day after an activity', lower: 'You lift less the day after an activity', same: 'You lift the same the day after an activity',
      first: ['An hour or more', on(lifted, day => activeMinutes(day - 1) >= 60)],
      second: ['No activity', on(lifted, day => activeMinutes(day - 1) === 0)],
    }),
    compare({
      outcome: 'weight', needs: ['food', 'weighIns'], topic: 'Weight in weeks with fewer calories',
      higher: 'The scale ends higher in weeks with fewer calories', lower: 'The scale ends lower in weeks with fewer calories', same: 'The scale moves the same in weeks with fewer calories',
      first: [`Under ${kcalText}`, scale(week => week.kcal < kcalGoal)],
      second: [`${kcalText} or more`, scale(week => week.kcal >= kcalGoal)],
    }),
    compare({
      outcome: 'weight', needs: ['weighIns'], topic: 'Weight in active weeks',
      higher: 'The scale ends higher in active weeks', lower: 'The scale ends lower in active weeks', same: 'The scale moves the same in active weeks',
      first: ['10 h or more', scale(week => week.activeHours >= 10)],
      second: ['Under 10 h', scale(week => week.activeHours < 10)],
    }),
    compare({
      outcome: 'food', needs: ['food'], topic: 'Calories on training days',
      higher: 'You eat more on training days', lower: 'You eat less on training days', same: 'You eat the same on training and rest days',
      first: ['Training day', on(eaten, day => workouts(day) > 0)],
      second: ['Rest day', on(eaten, day => workouts(day) === 0)],
    }),
    compare({
      outcome: 'food', needs: ['nights', 'food'], topic: 'Calories after a short night',
      higher: 'You eat more after a short night', lower: 'You eat less after a short night', same: 'You eat the same after a short night',
      first: [shortText, on(eaten, day => hours(day) < shortNight)],
      second: [longText, on(eaten, day => hours(day) >= longNight)],
    }),
    compare({
      outcome: 'sleep', needs: ['nights'], topic: 'Sleep after a training day',
      higher: 'You sleep longer after a training day', lower: 'You sleep less after a training day', same: 'You sleep the same after training and rest days',
      first: ['Training day', on(slept, day => workouts(day - 1) > 0)],
      second: ['Rest day', on(slept, day => workouts(day - 1) === 0)],
    }),
  ];
}

export interface Logged { need: Need; label: string; count: number; of: number }

/** How much of the time is logged well enough to be compared, the largest gap first. */
export function comparableDays(timeline: BodyTimeline, goals: Goals): Logged[] {
  const { kcal, hours, weeks, weeksInAll } = readLog(timeline, goals);
  const known = (read: (day: number) => number) => timeline.days.filter((_, day) => !Number.isNaN(read(day))).length;
  const logged: Logged[] = [
    { need: 'nights', label: 'Nights', count: known(hours), of: timeline.days.length },
    { need: 'food', label: 'Full days of food', count: known(kcal), of: timeline.days.length - 1 },
    { need: 'weighIns', label: 'Weeks with weigh-ins', count: weeks.length, of: weeksInAll },
  ];
  return logged.filter(item => item.of > 0).sort((a, b) => a.count / a.of - b.count / b.of);
}
