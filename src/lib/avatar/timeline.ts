/**
 * Everything a person has logged, laid out as one value per day, so the avatar can stand at any date and the Dataroom
 * can read any range without asking the server again.
 *
 * Pure functions. Absent data stays absent: a day without a log is `null` or unlogged, never zero.
 */
import { getMuscleSubRegions } from '@/lib/exerciseClassification';
import { sessionExerciseType } from '@/lib/exerciseLibrary';
import { activityMuscleSets, estimateOneRepMax, LANDMARKS } from '@/lib/muscleInsights';
import { toCentimetres, type TapeReadings } from '@/lib/physique';
import { BODY_REGIONS, type BodyRegion } from './bodyMesh';
import type { Girths } from './bodyShape';

export interface TimelineInput {
  /** Local date key of the last day to show. */
  today: string;
  heightCm?: number | null;
  startWeightKg?: number | null;
  goalWeightKg?: number | null;
  age?: number | null;
  gender?: string | null;
  metrics: { date: string; bodyweight: number | null; sleepHours: number | null; extras: number }[];
  checkins: ({ date: string; bodyFatPercent: number | null } & TapeReadings)[];
  sets: { date: string; exercise: string; weight: number; reps: number; workoutId?: string }[];
  workouts: { date: string; minutes: number; rated: boolean; id?: string; name?: string }[];
  activities: { date: string; type: string; minutes: number; km: number; calories?: number; id?: string }[];
  /** A nutrient that was not recorded for a meal is left out, which is not the same as 0. */
  meals: ({ date: string; calories: number } & Partial<Record<Nutrient, number>>)[];
  water: { date: string; litres: number }[];
}

export const NUTRIENTS = ['protein', 'carbs', 'fat', 'fibre', 'sugar', 'sodium', 'potassium', 'caffeine'] as const;
export type Nutrient = (typeof NUTRIENTS)[number];

/** What can be logged, in the order the app lists it. */
export const DOMAINS = ['weight', 'training', 'activity', 'food', 'water', 'sleep', 'checkins'] as const;
export type Domain = (typeof DOMAINS)[number];

export interface DomainTrack {
  /** Records per day: weigh-ins, sets, activities, meals, drinks, nights, check-ins. 0 means nothing was logged. */
  counts: Uint16Array;
  /** Their sum per day, in kg, sets, minutes, kcal, litres, hours or entries. */
  amounts: Float32Array;
}

/** What a set of a lift is measured in: load, load added to the body, help taken off it, repetitions, or seconds held. */
export type LiftKind = 'weight' | 'added' | 'assisted' | 'reps' | 'timed';

/** For a hold, `reps` are seconds. */
export interface LoggedSet { day: number; weight: number; reps: number; workoutId?: string }

export interface LiftTrack {
  exercise: string;
  kind: LiftKind;
  regions: { region: BodyRegion; fraction: number }[];
  /** Best set of each session, oldest first. */
  sessions: { day: number; strength: number; weight: number; reps: number }[];
  /** Every set, oldest first. */
  sets: LoggedSet[];
}

export interface LoggedWorkout { day: number; id?: string; name: string; minutes: number }
export interface LoggedActivity { day: number; id?: string; type: string; minutes: number; km: number; calories: number }

export interface NutrientTrack {
  /** Total per day, in grams or milligrams. */
  amounts: Float32Array;
  /** Meals per day that recorded it. */
  meals: Uint16Array;
}

export interface MeasuredCheckin {
  day: number;
  girths: Partial<Girths>;
  bodyFatPercent: number | null;
  convertedFromInches: boolean;
}

export interface BodyTimeline {
  /** Date keys, one per calendar day. */
  days: string[];
  heightCm: number;
  /** Smoothed weight per day: the mean of the last seven days' weigh-ins, carried across gaps. */
  weight: Float32Array;
  weighIns: { day: number; kg: number }[];
  /** Estimated body fat per day, passing through every measured value. */
  bodyFat: Float32Array;
  bodyFatIsMeasured: boolean;
  goal: { weightKg: number; bodyFatPercent: number } | null;
  checkins: MeasuredCheckin[];
  domains: Record<Domain, DomainTrack>;
  nutrients: Record<Nutrient, NutrientTrack>;
  /** Oldest first. */
  workouts: LoggedWorkout[];
  /** Oldest first. */
  activities: LoggedActivity[];
  distanceKm: Float32Array;
  workoutCounts: Uint8Array;
  trainingMinutes: Float32Array;
  lifts: LiftTrack[];
  /** Hard sets per region summed up to the start of each day: `(day * regions) + region`, one row longer than `days`. */
  muscleTotals: Float64Array;
}

const DAY_MS = 86_400_000;
/** Date keys have no time zone, so they are counted in UTC to keep every day exactly one step long. */
export const dayNumber = (key: string) => Math.round(Date.parse(`${key.slice(0, 10)}T00:00:00Z`) / DAY_MS);
const dateKey = (number: number) => new Date(number * DAY_MS).toISOString().slice(0, 10);

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const REGION_INDEX = new Map<string, number>(BODY_REGIONS.map((region, i) => [region, i]));

/** Share of a weight change that is lean tissue; the rest is fat. */
const LEAN_SHARE = 0.25;

export function buildBodyTimeline(input: TimelineInput): BodyTimeline | null {
  const dates = [input.metrics, input.checkins, input.sets, input.workouts, input.activities, input.meals, input.water]
    .flatMap((rows: { date: string }[]) => rows.map(row => row.date))
    .filter(date => date && date <= input.today);
  if (!dates.length) return null;

  const first = dayNumber(dates.reduce((a, b) => (a < b ? a : b)));
  const count = dayNumber(input.today) - first + 1;
  const days = Array.from({ length: count }, (_, i) => dateKey(first + i));
  /** Day index of a date, or -1 when it falls outside the timeline. */
  const at = (date: string) => {
    const index = dayNumber(date) - first;
    return index >= 0 && index < count ? index : -1;
  };
  const heightCm = Number(input.heightCm) > 0 ? Number(input.heightCm) : 170;

  const domains = Object.fromEntries(DOMAINS.map(domain => [domain, { counts: new Uint16Array(count), amounts: new Float32Array(count) }])) as Record<Domain, DomainTrack>;
  const log = (domain: Domain, date: string, amount: number) => {
    const day = at(date);
    if (day < 0) return -1;
    domains[domain].counts[day]++;
    domains[domain].amounts[day] += amount;
    return day;
  };

  const weighIns = input.metrics
    .filter(row => Number(row.bodyweight) > 0 && at(row.date) >= 0)
    .map(row => ({ day: at(row.date), kg: Number(row.bodyweight) }))
    .sort((a, b) => a.day - b.day);
  for (const row of input.metrics) {
    if (Number(row.bodyweight) > 0) log('weight', row.date, Number(row.bodyweight));
    if (Number(row.sleepHours) > 0) log('sleep', row.date, Number(row.sleepHours));
    for (let i = 0; i < row.extras; i++) log('checkins', row.date, 1);
  }

  const distanceKm = new Float32Array(count), trainingMinutes = new Float32Array(count);
  const workoutCounts = new Uint8Array(count);
  const nutrients = Object.fromEntries(NUTRIENTS.map(nutrient => [nutrient, { amounts: new Float32Array(count), meals: new Uint16Array(count) }])) as Record<Nutrient, NutrientTrack>;
  for (const meal of input.meals) {
    const day = log('food', meal.date, meal.calories);
    if (day < 0) continue;
    for (const nutrient of NUTRIENTS) {
      const amount = meal[nutrient];
      if (amount === undefined) continue;
      nutrients[nutrient].amounts[day] += amount;
      nutrients[nutrient].meals[day]++;
    }
  }
  for (const drink of input.water) log('water', drink.date, drink.litres);
  const workouts: LoggedWorkout[] = [];
  for (const { date, id, name = '', minutes, rated } of input.workouts) {
    const day = at(date);
    if (day < 0) continue;
    workouts.push({ day, id, name, minutes });
    workoutCounts[day]++;
    trainingMinutes[day] += minutes;
    if (rated) log('checkins', date, 1);
  }

  const daily = new Float64Array(count * BODY_REGIONS.length);
  const credit = (day: number, region: string, sets: number) => {
    const r = REGION_INDEX.get(region);
    if (r !== undefined) daily[day * BODY_REGIONS.length + r] += sets;
  };
  const activities: LoggedActivity[] = [];
  for (const activity of input.activities) {
    const day = log('activity', activity.date, activity.minutes);
    if (day < 0) continue;
    activities.push({ day, id: activity.id, type: activity.type, minutes: activity.minutes, km: activity.km, calories: activity.calories ?? 0 });
    distanceKm[day] += activity.km;
    for (const { muscle, sets } of activityMuscleSets({ activity_type: activity.type, duration_minutes: activity.minutes })) credit(day, muscle, sets);
  }

  const weight = weightTrack(weighIns, count, input.startWeightKg);
  const lifts = buildLifts(input.sets, at, weight[count - 1]);
  for (const set of input.sets) log('training', set.date, 1);
  for (const lift of lifts) for (const { day } of lift.sets) for (const { region, fraction } of lift.regions) credit(day, region, fraction);
  const muscleTotals = new Float64Array((count + 1) * BODY_REGIONS.length);
  for (let i = 0; i < daily.length; i++) muscleTotals[i + BODY_REGIONS.length] = muscleTotals[i] + daily[i];

  const checkins = input.checkins.map(row => readCheckin(row, at)).filter((row): row is MeasuredCheckin => row !== null).sort((a, b) => a.day - b.day);
  for (const checkin of checkins) log('checkins', days[checkin.day], 1);

  const measuredFat = checkins.filter(row => row.bodyFatPercent != null).map(row => ({ day: row.day, percent: row.bodyFatPercent as number }));
  const anchors = measuredFat.length ? measuredFat : [{ day: count - 1, percent: typicalBodyFat(weight[count - 1], heightCm, input.age, input.gender) }];
  const fatAt = (kg: number, day: number) => estimateBodyFat(kg, day, anchors, weight);
  const goalWeight = Number(input.goalWeightKg);

  return {
    days, heightCm, weight, weighIns, checkins, domains, nutrients, distanceKm, workoutCounts, trainingMinutes, lifts, muscleTotals,
    workouts: workouts.sort((a, b) => a.day - b.day),
    activities: activities.sort((a, b) => a.day - b.day),
    bodyFat: weight.map((kg, day) => fatAt(kg, day)),
    bodyFatIsMeasured: measuredFat.length > 0,
    goal: goalWeight > 0 ? { weightKg: goalWeight, bodyFatPercent: fatAt(goalWeight, count - 1) } : null,
  };
}

/** Seven-day mean at every weigh-in, joined by straight lines so days without one still have a size. */
function weightTrack(weighIns: { day: number; kg: number }[], count: number, startWeightKg?: number | null): Float32Array {
  const out = new Float32Array(count);
  if (!weighIns.length) return out.fill(Number(startWeightKg) > 0 ? Number(startWeightKg) : 70);
  const points = weighIns.map(({ day }) => {
    const recent = weighIns.filter(other => other.day <= day && other.day > day - 7);
    return { day, kg: recent.reduce((sum, other) => sum + other.kg, 0) / recent.length };
  });
  let next = 0;
  for (let day = 0; day < count; day++) {
    while (next < points.length && points[next].day < day) next++;
    const before = points[next - 1], after = points[next];
    if (!after) out[day] = before.kg;
    else if (!before || after.day === day) out[day] = after.kg;
    else out[day] = before.kg + (after.kg - before.kg) * (day - before.day) / (after.day - before.day);
  }
  return out;
}

/** Body fat for a build, from height and weight alone (Deurenberg 1991). Used only until a value has been logged. */
function typicalBodyFat(weightKg: number, heightCm: number, age?: number | null, gender?: string | null): number {
  const bmi = weightKg / (heightCm / 100) ** 2;
  return clamp(1.2 * bmi + 0.23 * (Number(age) || 30) - (gender === 'female' ? 0 : 10.8) - 5.4, 5, 50);
}

/** Moves from the measured days by assuming a fixed share of every weight change is lean tissue. */
function estimateBodyFat(kg: number, day: number, anchors: { day: number; percent: number }[], weight: Float32Array): number {
  const from = (anchor: { day: number; percent: number }) => {
    const lean = weight[anchor.day] * (1 - anchor.percent / 100) + LEAN_SHARE * (kg - weight[anchor.day]);
    return clamp((1 - lean / kg) * 100, 4, 60);
  };
  const after = anchors.find(anchor => anchor.day >= day);
  const before = [...anchors].reverse().find(anchor => anchor.day <= day);
  if (!before || !after || before === after) return from((before ?? after) as { day: number; percent: number });
  const share = (day - before.day) / (after.day - before.day);
  return from(before) * (1 - share) + from(after) * share;
}

function readCheckin(row: TimelineInput['checkins'][number], at: (date: string) => number): MeasuredCheckin | null {
  const day = at(row.date);
  const tape = toCentimetres(row);
  const read = (value: number | null | undefined) => (Number(value) > 0 ? Number(value) : undefined);
  const girths: Partial<Girths> = {
    waist: read(tape.waist_cm), chest: read(tape.chest_cm),
    armLeft: read(tape.upper_arm_left_cm), armRight: read(tape.upper_arm_right_cm),
    calfLeft: read(tape.calf_left_cm), calfRight: read(tape.calf_right_cm),
  };
  const bodyFatPercent = read(row.bodyFatPercent) ?? null;
  if (day < 0 || (bodyFatPercent === null && Object.values(girths).every(value => value === undefined))) return null;
  return { day, girths, bodyFatPercent, convertedFromInches: tape.convertedFromInches };
}

function buildLifts(sets: TimelineInput['sets'], at: (date: string) => number, bodyweight: number): LiftTrack[] {
  const byExercise = new Map<string, LiftTrack>();
  for (const set of sets) {
    const day = at(set.date);
    if (day < 0 || !set.exercise) continue;
    let lift = byExercise.get(set.exercise);
    if (!lift) {
      const regions = getMuscleSubRegions(set.exercise).filter(({ region }) => REGION_INDEX.has(region)) as LiftTrack['regions'];
      lift = { exercise: set.exercise, kind: liftKind(set.exercise), regions, sessions: [], sets: [] };
      byExercise.set(set.exercise, lift);
    }
    const logged = { day, weight: countedLoad(lift.kind, set.weight, bodyweight), reps: set.reps };
    lift.sets.push({ ...logged, workoutId: set.workoutId });
    const strength = setStrength(lift.kind, logged, bodyweight);
    if (strength <= 0) continue;
    const session = lift.sessions.find(item => item.day === day);
    if (!session) lift.sessions.push({ ...logged, strength });
    else if (strength > session.strength) Object.assign(session, { ...logged, strength });
  }
  for (const lift of byExercise.values()) {
    lift.sets.sort((a, b) => a.day - b.day);
    lift.sessions.sort((a, b) => a.day - b.day);
  }
  return [...byExercise.values()].sort((a, b) => b.sets.length - a.sets.length);
}

export function liftKind(exercise: string): LiftKind {
  if (/\bassisted\b/i.test(exercise)) return 'assisted';
  const type = sessionExerciseType(exercise);
  if (type === 'timed') return 'timed';
  if (type === 'bodyweight') return 'reps';
  return type === 'weighted_bw' && !/cable|machine/i.test(exercise) ? 'added' : 'weight';
}

/** Some people type their own weight as the load of a bodyweight move. Nobody adds that much, so it is not counted twice. */
export const countedLoad = (kind: LiftKind, weight: number, bodyweight: number) =>
  ((kind === 'reps' || kind === 'added') && weight > bodyweight * 0.6 ? 0 : weight);

/**
 * Estimated one-rep max of a set. Bodyweight moves count today's bodyweight on every date, so the figure follows reps
 * and added load rather than falling whenever the person gets lighter. Timed holds have no comparable strength.
 */
export function setStrength(kind: LiftKind, { weight, reps }: Pick<LoggedSet, 'weight' | 'reps'>, bodyweight: number): number {
  if (kind === 'timed') return 0;
  if (kind === 'weight') return estimateOneRepMax(weight, reps);
  return estimateOneRepMax(kind === 'assisted' ? bodyweight - weight : bodyweight + weight, reps);
}

// --- Reading the timeline at a date ------------------------------------------------------------------------------

/** What the thickness of the lines on the body stands for. */
export type InkLayer = 'week' | 'strength' | 'total';

/** Gain in estimated strength drawn at full thickness: twice the starting strength. */
export const FULL_STRENGTH_GAIN = 1;
const BASELINE_DAYS = 28;
const CURRENT_DAYS = 56;

/** Hard sets a region received in the `span` days ending on `day`. */
export function setsInWindow(timeline: BodyTimeline, region: BodyRegion, day: number, span = 7): number {
  const r = BODY_REGIONS.indexOf(region), size = BODY_REGIONS.length;
  const end = Math.min(timeline.days.length, Math.floor(day) + 1);
  return timeline.muscleTotals[end * size + r] - timeline.muscleTotals[Math.max(0, end - span) * size + r];
}

/** Strength of a lift by `day` against its own first four weeks, or null while there is nothing to compare. */
export function liftGain(lift: LiftTrack, day: number): number | null {
  const start = lift.sessions[0]?.day;
  if (start === undefined || day < start + BASELINE_DAYS) return null;
  const best = (from: number, to: number) => lift.sessions.reduce((top, session) => (session.day >= from && session.day <= to ? Math.max(top, session.strength) : top), 0);
  const latest = lift.sessions.reduce((last, session) => (session.day <= day ? session.day : last), start);
  if (latest < start + BASELINE_DAYS) return null;
  // A lift that has been dropped keeps the strength it had when it was last trained.
  return best(Math.max(start + BASELINE_DAYS, latest - CURRENT_DAYS + 1), latest) / best(start, start + BASELINE_DAYS - 1) - 1;
}

export interface RegionLift {
  exercise: string;
  sets: number;
  /** Hard sets this lift gave the region. */
  credit: number;
  gain: number | null;
}

/** Lifts that trained a region up to `day`, the largest contributor first. Without a region, every lift. */
export function liftsAt(timeline: BodyTimeline, day: number, region?: BodyRegion): RegionLift[] {
  const lifts: RegionLift[] = [];
  for (const lift of timeline.lifts) {
    const share = region ? lift.regions.find(item => item.region === region)?.fraction : 1;
    const sets = share ? lift.sets.filter(set => set.day <= day).length : 0;
    if (share && sets) lifts.push({ exercise: lift.exercise, sets, credit: sets * share, gain: liftGain(lift, day) });
  }
  return lifts.sort((a, b) => b.credit - a.credit);
}

/**
 * Strength gain of a set of lifts: the middle one, counting each by its credited sets. A middle value is used because
 * switching equipment can make a single lift jump by several hundred percent.
 */
export function middleGain(lifts: RegionLift[]): number | null {
  const compared = lifts.filter((lift): lift is RegionLift & { gain: number } => lift.gain !== null).sort((a, b) => a.gain - b.gain);
  const half = compared.reduce((sum, lift) => sum + lift.credit, 0) / 2;
  let passed = 0;
  return compared.find(lift => (passed += lift.credit) >= half)?.gain ?? null;
}

/** Line weight per region, 0 to 1, in `BODY_REGIONS` order. */
export function inkAt(timeline: BodyTimeline, layer: InkLayer, day: number): number[] {
  const weeks = Math.max(1, timeline.days.length / 7);
  return BODY_REGIONS.map(region => {
    const target = LANDMARKS[region].mav;
    if (layer === 'strength') return clamp((middleGain(liftsAt(timeline, day, region)) ?? 0) / FULL_STRENGTH_GAIN, 0, 1);
    if (layer === 'total') return clamp(setsInWindow(timeline, region, day, timeline.days.length) / (target * weeks), 0, 1);
    return clamp(setsInWindow(timeline, region, day) / target, 0, 1);
  });
}

/** Share of the everyday domains logged on each day, 0 to 255, for the ring around the feet. */
export function loggedPerDay(timeline: BodyTimeline): Uint8Array {
  const everyday = DOMAINS.filter(domain => domain !== 'checkins');
  return Uint8Array.from(timeline.days, (_, day) => Math.round(everyday.filter(domain => timeline.domains[domain].counts[day] > 0).length / everyday.length * 255));
}

/** Seven days of logging. Averages cover logged days only and are null when there are none; totals of nothing are 0. */
export interface WeekSummary {
  workouts: number;
  sets: number;
  activeMinutes: number;
  km: number;
  calories: number | null;
  protein: number | null;
  litres: number | null;
  sleepHours: number | null;
}

export const sumDays = (values: ArrayLike<number>, from: number, to: number) => {
  let total = 0;
  for (let day = Math.max(0, from); day <= to; day++) total += values[day];
  return total;
};

/** The seven days ending on `day`. */
export function weekAt(timeline: BodyTimeline, day: number): WeekSummary {
  const { domains } = timeline;
  const from = day - 6;
  const perLoggedDay = (amounts: Float32Array, domain: Domain) => {
    let logged = 0;
    for (let i = Math.max(0, from); i <= day; i++) if (domains[domain].counts[i]) logged++;
    return logged ? sumDays(amounts, from, day) / logged : null;
  };
  return {
    workouts: sumDays(timeline.workoutCounts, from, day),
    sets: sumDays(domains.training.counts, from, day),
    activeMinutes: Math.round(sumDays(domains.activity.amounts, from, day) + sumDays(timeline.trainingMinutes, from, day)),
    km: sumDays(timeline.distanceKm, from, day),
    calories: perLoggedDay(domains.food.amounts, 'food'),
    protein: perLoggedDay(timeline.nutrients.protein.amounts, 'food'),
    litres: perLoggedDay(domains.water.amounts, 'water'),
    sleepHours: perLoggedDay(domains.sleep.amounts, 'sleep'),
  };
}

export interface RunningTotals {
  workouts: number;
  activeMinutes: number;
  km: number;
  proteinKg: number;
  litres: number;
  loggedDays: number;
  records: Record<Domain, number>;
}

/** Everything from the first log up to and including `day`. */
export function totalsAt(timeline: BodyTimeline, day: number): RunningTotals {
  const { domains } = timeline;
  let loggedDays = 0;
  for (let i = 0; i <= day; i++) if (DOMAINS.some(domain => domains[domain].counts[i])) loggedDays++;
  return {
    workouts: sumDays(timeline.workoutCounts, 0, day),
    activeMinutes: Math.round(sumDays(domains.activity.amounts, 0, day) + sumDays(timeline.trainingMinutes, 0, day)),
    km: sumDays(timeline.distanceKm, 0, day),
    proteinKg: sumDays(timeline.nutrients.protein.amounts, 0, day) / 1000,
    litres: sumDays(domains.water.amounts, 0, day),
    loggedDays,
    records: Object.fromEntries(DOMAINS.map(domain => [domain, sumDays(domains[domain].counts, 0, day)])) as Record<Domain, number>,
  };
}

export interface LoggedMonth {
  /** First day of the month, as a date key. */
  start: string;
  /** Days of the month inside the timeline. */
  days: number;
  loggedDays: Record<Domain, number>;
  records: Record<Domain, number>;
}

/** How much was logged each month, oldest first. */
export function loggedMonths(timeline: BodyTimeline): LoggedMonth[] {
  const months: LoggedMonth[] = [];
  const none = () => Object.fromEntries(DOMAINS.map(domain => [domain, 0])) as Record<Domain, number>;
  timeline.days.forEach((key, day) => {
    const start = `${key.slice(0, 7)}-01`;
    if (months.at(-1)?.start !== start) months.push({ start, days: 0, loggedDays: none(), records: none() });
    const month = months[months.length - 1];
    month.days++;
    for (const domain of DOMAINS) {
      const count = timeline.domains[domain].counts[day];
      month.records[domain] += count;
      if (count) month.loggedDays[domain]++;
    }
  });
  return months;
}
