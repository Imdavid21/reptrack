/** What was eaten, what was burned, and what the scale makes of it. */
import type { BodyTimeline, Nutrient } from '@/lib/avatar/timeline';
import { parseDateKey } from '@/lib/dateKey';
import { KCAL_PER_KG_BODY_MASS } from '@/lib/energyEngineV3';
import { daysWith, spanDays, type Span } from './ranges';

/** A day with less than this is an unfinished log: nearly every adult burns more while lying still. */
export const FULL_DAY_KCAL = 1000;

/** Marks the days with a full food log. Today is never one of them, because it is not over yet. */
export const fullDays = ({ days, domains }: BodyTimeline) =>
  Uint8Array.from(days, (_, day) => Number(day < days.length - 1 && domains.food.amounts[day] >= FULL_DAY_KCAL));

/** One thing that is eaten or drunk, per day. */
export interface Track {
  amounts: ArrayLike<number>;
  /** Marks the days whose total is known. */
  known: Uint8Array;
  /** Marks the days that are complete. */
  complete: Uint8Array;
}

/** Share of a day's foods that need a value for a nutrient. With fewer, their sum would pass for the total and read too low. */
const ENOUGH_FOODS = 0.9;

export function trackOf(timeline: BodyTimeline, what: 'calories' | 'water' | Nutrient): Track {
  const { food, water } = timeline.domains;
  if (what === 'water') {
    const known = Uint8Array.from(water.counts, drinks => Number(drinks > 0));
    return { amounts: water.amounts, known, complete: known.map((isKnown, day) => Number(isKnown && day < known.length - 1)) };
  }
  const { amounts, meals } = what === 'calories' ? { amounts: food.amounts, meals: food.counts } : timeline.nutrients[what];
  const known = Uint8Array.from(food.counts, (foods, day) => Number(foods > 0 && meals[day] >= foods * ENOUGH_FOODS));
  return { amounts, known, complete: fullDays(timeline) };
}

export interface Average {
  /** Amount a day, or null when it cannot be told. */
  value: number | null;
  /** Days it covers: the complete ones whose total is known. */
  days: number;
}

/** Share of the complete days that need a known total, so that they speak for the others. */
const ENOUGH_DAYS = 0.5;

export function averageOf({ amounts, known, complete }: Track, span: Span): Average {
  let total = 0, days = 0;
  for (let day = span.from; day <= span.to; day++) if (known[day] && complete[day]) { total += amounts[day]; days++; }
  return { value: days && days >= daysWith(complete, span) * ENOUGH_DAYS ? total / days : null, days };
}

/** The average a day that every page shows for food and water. */
export const dailyAverage = (timeline: BodyTimeline, what: Parameters<typeof trackOf>[1], span: Span) => averageOf(trackOf(timeline, what), span).value;

/** What is still true of a nutrient that too few foods have a value for: their share, and what they add up to a day at least. */
export function recordedPart(timeline: BodyTimeline, nutrient: Nutrient, { from, to }: Span): { share: number; atLeast: number } {
  const full = fullDays(timeline), { amounts, meals } = timeline.nutrients[nutrient], { counts } = timeline.domains.food;
  let days = 0, foods = 0, withValue = 0, total = 0;
  for (let day = from; day <= to; day++) if (full[day]) { days++; foods += counts[day]; withValue += meals[day]; total += amounts[day]; }
  return { share: foods && withValue / foods, atLeast: days && total / days };
}

/** What a calorie balance would do to weight, next to what the scale showed over the same days. */
export interface PaperAndScale { days: number; paperKg: number; scaleKg: number }

export interface EnergyBalance {
  /** From the first to the last full day. */
  span: Span;
  fullDays: number;
  /** Averages over the full days, in whole kcal. */
  eaten: number;
  burned: number;
  /** Eaten less burned. */
  difference: number;
  /** What the difference comes to on paper, next to the scale. Null when the scale cannot tell. */
  weight: PaperAndScale | null;
  /** Why it cannot: too short a time, no weigh-in near an end, or too many days without a full log. */
  obstacle: 'time' | 'weighIns' | 'logs' | null;
}

/** Fewer full days than this are single days, not a habit. */
const ENOUGH_TO_AVERAGE = 3;
/** Within three weeks, water moves weight more than food does. */
const ENOUGH_TIME = 21;
/** Days between an end of the period and the nearest weigh-in. */
const NEAR = 7;
/** Share of the days that need a full log, so that their average can stand for the days between them. */
const ENOUGH_LOGGED = 2 / 3;

/** Average eaten and burned over the full days of a span, and what the difference means for weight. Null with too few of them. */
export function energyBalance(energy: { date: string; expenditure: number }[], timeline: BodyTimeline, { from, to }: Span): EnergyBalance | null {
  const { days, domains, weight, weighIns } = timeline;
  const full = fullDays(timeline), burnedOn = new Map(energy.map(({ date, expenditure }) => [date, expenditure]));
  const counted: { day: number; eaten: number; burned: number }[] = [];
  for (let day = from; day <= to; day++) {
    const burned = burnedOn.get(days[day]);
    if (full[day] && burned !== undefined) counted.push({ day, eaten: domains.food.amounts[day], burned });
  }
  if (counted.length < ENOUGH_TO_AVERAGE) return null;

  const eaten = Math.round(mean(counted.map(item => item.eaten))), burned = Math.round(mean(counted.map(item => item.burned)));
  const difference = eaten - burned;
  const span = { from: counted[0].day, to: counted[counted.length - 1].day }, length = spanDays(span);
  const weighedNear = (day: number) => weighIns.some(item => Math.abs(item.day - day) <= NEAR);
  const obstacle = length < ENOUGH_TIME ? 'time'
    : !weighedNear(span.from) || !weighedNear(span.to) ? 'weighIns'
    : counted.length < length * ENOUGH_LOGGED ? 'logs'
    : null;
  return {
    span, eaten, burned, difference, obstacle, fullDays: counted.length,
    weight: obstacle ? null : { days: length, paperKg: difference * length / KCAL_PER_KG_BODY_MASS, scaleKg: weight[span.to] - weight[span.from] },
  };
}

/** Calories of the full days in a span by weekday, Monday first. */
export function caloriesByWeekday(timeline: BodyTimeline, { from, to }: Span): number[][] {
  const full = fullDays(timeline), byWeekday: number[][] = [[], [], [], [], [], [], []];
  for (let day = from; day <= to; day++) if (full[day]) byWeekday[(parseDateKey(timeline.days[day]).getDay() + 6) % 7].push(timeline.domains.food.amounts[day]);
  return byWeekday;
}

export interface WeekPattern {
  /** Neighbouring weekdays, 0 for Monday. */
  weekdays: number[];
  /** Their average less that of the other days. */
  difference: number;
}

/**
 * Standard errors by which a part of the week has to differ from the rest. The weekend is where anyone would look first.
 * Any other part is the clearest of many, and the clearest of many looks clear by chance alone.
 */
const CLEAR = { weekend: 2, anywhere: 3 };

/** The part of the week that differs from the rest by more than chance explains, or null. */
export function weekPattern(byWeekday: number[][]): WeekPattern | null {
  const scatter = byWeekday.flatMap(values => values.map(value => (value - mean(values)) ** 2));
  const spread = Math.sqrt(scatter.reduce((sum, value) => sum + value, 0) / (scatter.length - byWeekday.length));
  const parts = [1, 2, 3].flatMap(length => byWeekday.map((_, first) => {
    const weekdays = Array.from({ length }, (_, i) => (first + i) % 7);
    const inside = weekdays.flatMap(weekday => byWeekday[weekday]);
    const outside = byWeekday.flatMap((values, weekday) => (weekdays.includes(weekday) ? [] : values));
    const difference = mean(inside) - mean(outside);
    return { weekdays, difference, clarity: Math.abs(difference) / (spread * Math.sqrt(1 / inside.length + 1 / outside.length)) };
  }));
  const clearest = parts.reduce((best, part) => (part.clarity > best.clarity ? part : best));
  if (clearest.clarity >= CLEAR.anywhere) return clearest;
  return parts.find(({ weekdays, clarity }) => weekdays.join() === '5,6' && clarity >= CLEAR.weekend) ?? null;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
