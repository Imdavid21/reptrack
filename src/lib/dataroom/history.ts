/** The log as a list of days, newest first, for looking something up and correcting it. */
import { format } from 'date-fns';
import type { BodyTimeline, LoggedActivity, MeasuredCheckin } from '@/lib/avatar/timeline';
import { localDateKey, parseDateKey } from '@/lib/dateKey';
import { readNumber } from '@/lib/physique';
import { formatEstimate } from './activity';
import { trackOf } from './energy';
import { capitalise, formatFullDay, formatMinutes, formatNumber, plural, withUnit } from './format';
import { workoutPath } from './lifts';

/** A row of the workouts table. */
export interface WorkoutRow { id: string; date: string; day_name: string | null; is_skipped: boolean | null; workout_duration_minutes: number | null; estimated_net_kcal: number | null }

export interface Session {
  id: string;
  name: string;
  sets: number;
  minutes: number;
  /** The energy estimate stored with the workout. */
  kcal: number | null;
  /** An empty one was opened and never used. Like a skipped one, it is listed but not counted. */
  state: 'done' | 'empty' | 'skipped';
}

/** One day with everything recorded on it. */
export interface DayLog {
  date: string;
  sessions: Session[];
  activities: LoggedActivity[];
  /** Protein is null when too few of the foods have a value for it. */
  food: { kcal: number; protein: number | null; foods: number } | null;
  waterLitres: number | null;
  weightKg: number | null;
  sleepHours: number | null;
  checkin: MeasuredCheckin | null;
  /** Days without an entry directly before this one, when they are worth a word. */
  gap: number;
}

/** From this many missing days in a row on, the list says so. */
const LONG_GAP = 3;
const toHundredths = (value: number) => Math.round(value * 100) / 100;

function readSession(row: WorkoutRow, sets: number): Session {
  const minutes = Number(row.workout_duration_minutes) || 0;
  return {
    id: row.id, name: row.day_name?.trim() || 'Workout', sets, minutes, kcal: Number(row.estimated_net_kcal) || null,
    state: row.is_skipped ? 'skipped' : sets || minutes ? 'done' : 'empty',
  };
}

const hasEntry = (log: DayLog) => log.sessions.length > 0 || log.activities.length > 0 || [log.food, log.waterLitres, log.weightKg, log.sleepHours, log.checkin].some(entry => entry !== null);

/** Every day with an entry, newest first. Today is always there, so that something can be added to it. */
export function buildHistory(timeline: BodyTimeline, workouts: WorkoutRow[]): DayLog[] {
  const { days, domains } = timeline, protein = trackOf(timeline, 'protein');
  const logs = days.map((date, day): DayLog => {
    const foods = domains.food.counts[day];
    return {
      date, sessions: [], activities: [], weightKg: null, checkin: null, gap: 0,
      food: foods ? { kcal: domains.food.amounts[day], protein: protein.known[day] ? protein.amounts[day] : null, foods } : null,
      waterLitres: domains.water.counts[day] ? domains.water.amounts[day] : null,
      sleepHours: domains.sleep.counts[day] ? toHundredths(domains.sleep.amounts[day]) : null,
    };
  });

  const sets = new Map<string, number>();
  for (const lift of timeline.lifts) for (const { workoutId } of lift.sets) if (workoutId) sets.set(workoutId, (sets.get(workoutId) ?? 0) + 1);
  const byDate = new Map(logs.map(log => [log.date, log]));
  for (const row of workouts) byDate.get(row.date)?.sessions.push(readSession(row, sets.get(row.id) ?? 0));
  for (const activity of timeline.activities) logs[activity.day].activities.push(activity);
  for (const { day, kg } of timeline.weighIns) logs[day].weightKg = kg;
  for (const checkin of timeline.checkins) logs[checkin.day].checkin = checkin;

  const order = { done: 0, empty: 1, skipped: 2 };
  const history: DayLog[] = [];
  let previous: number | null = null;
  logs.forEach((log, day) => {
    if (!hasEntry(log) && day < days.length - 1) return;
    log.sessions.sort((a, b) => order[a.state] - order[b.state]);
    log.activities.sort((a, b) => b.minutes - a.minutes);
    const missing = previous === null ? 0 : day - previous - 1;
    if (missing >= LONG_GAP) log.gap = missing;
    previous = day;
    history.push(log);
  });
  return history.reverse();
}

/** What the list can be narrowed to. `count` leaves out what is listed without having taken place, such as a skipped workout. */
const KINDS = {
  all: { label: 'All', has: () => true, count: (log: DayLog) => Number(hasEntry(log)), one: 'day logged', many: 'days logged' },
  workouts: { label: 'Workouts', has: (log: DayLog) => log.sessions.length > 0, count: (log: DayLog) => log.sessions.filter(session => session.state === 'done').length, one: 'workout', many: 'workouts' },
  food: { label: 'Food', has: (log: DayLog) => log.food !== null, count: () => 1, one: 'day logged', many: 'days logged' },
  activity: { label: 'Activity', has: (log: DayLog) => log.activities.length > 0, count: (log: DayLog) => log.activities.length, one: 'activity', many: 'activities' },
  body: { label: 'Body', has: (log: DayLog) => log.weightKg !== null || log.checkin !== null, count: (log: DayLog) => Number(log.weightKg !== null), one: 'weigh-in', many: 'weigh-ins' },
  sleep: { label: 'Sleep', has: (log: DayLog) => log.sleepHours !== null, count: () => 1, one: 'night', many: 'nights' },
};
export type Kind = keyof typeof KINDS;

/** Everything, and each kind that was ever logged. */
export const kindsIn = (history: DayLog[]) => (Object.keys(KINDS) as Kind[]).filter(kind => history.some(KINDS[kind].has)).map(value => ({ value, label: KINDS[value].label }));

export interface Month {
  /** "2030-01" */
  key: string;
  title: string;
  logs: DayLog[];
  /** "21 workouts". Empty when nothing in the month counts. */
  count: string;
  /** True for the newest months, until a week of rows is in view. */
  recent: boolean;
}

const ROWS_IN_VIEW = 7;

/** The days that hold a kind of record, by month. */
export function monthsOf(history: DayLog[], kind: Kind): Month[] {
  const { has, count, one, many } = KINDS[kind];
  const months: Month[] = [];
  let rows = 0;
  for (const log of history) {
    if (!has(log)) continue;
    const key = log.date.slice(0, 7);
    if (months.at(-1)?.key !== key) {
      const isThisYear = key.slice(0, 4) === history[0].date.slice(0, 4);
      months.push({ key, title: format(parseDateKey(log.date), isThisYear ? 'MMMM' : 'MMMM yyyy'), logs: [], count: '', recent: rows < ROWS_IN_VIEW });
    }
    months[months.length - 1].logs.push(log);
    rows++;
  }
  for (const month of months) {
    const total = month.logs.reduce((sum, log) => sum + count(log), 0);
    if (total) month.count = plural(total, one, many);
  }
  return months;
}

/** What an editor opens with. A weight or sleep of null is added rather than corrected. */
export type Edit =
  | { what: 'weight' | 'sleep'; date: string; value: number | null }
  | { what: 'measurements'; date: string }
  | { what: 'activity'; date: string; activity: LoggedActivity };

/** One record. It leads to a page or to an editor, or nowhere. */
export interface Entry {
  id: string;
  kind: Exclude<Kind, 'all'> | 'water';
  date: string;
  name: string;
  /** A fact that was not recorded keeps its place, so that facts line up below each other. */
  facts: (string | null)[];
  value?: string;
  to?: string;
  edit?: Edit;
}

const formatKg = (kg: number) => `${formatNumber(kg, 2)} kg`;
const formatSleep = (hours: number) => formatMinutes(hours * 60);
const formatKm = (km: number) => `${formatNumber(km, 2)} km`;
const activityName = (type: string) => type.replace(/_/g, ' ') || 'activity';

const GIRTHS = {
  waist: 'waist', chest: 'chest', armLeft: 'left arm', armRight: 'right arm', forearmLeft: 'left forearm', forearmRight: 'right forearm',
  thighLeft: 'left thigh', thighRight: 'right thigh', calfLeft: 'left calf', calfRight: 'right calf', neck: 'neck', wrist: 'wrist',
};

function describeCheckin({ girths, bodyFatPercent }: MeasuredCheckin): string {
  const sizes = Object.entries(GIRTHS).flatMap(([part, label]) => (girths[part] ? [`${label} ${formatNumber(girths[part], 1)} cm`] : []));
  return capitalise([...sizes, ...(bodyFatPercent ? [`body fat ${withUnit(formatNumber(bodyFatPercent, 1), '%')}`] : [])].join(', '));
}

/** Everything recorded on a day, one record each. */
export function entriesOf(log: DayLog, kind: Kind = 'all'): Entry[] {
  const { date, food, waterLitres, weightKg, sleepHours, checkin } = log;
  const entries: Entry[] = log.sessions.map(({ id, name, sets, minutes, kcal, state }) => (state === 'skipped'
    ? { id, kind: 'workouts', date, name, facts: ['Skipped'] }
    : { id, kind: 'workouts', date, name, facts: [sets ? plural(sets, 'set') : 'No sets', minutes ? formatMinutes(minutes) : null], value: formatEstimate(kcal), to: workoutPath(id) }));
  for (const activity of log.activities) entries.push({ id: activity.id, kind: 'activity', date, name: capitalise(activityName(activity.type)), facts: [activity.km ? formatKm(activity.km) : null, activity.minutes ? formatMinutes(activity.minutes) : null], value: formatEstimate(activity.calories), edit: { what: 'activity', date, activity } });
  if (food) entries.push({ id: `${date} food`, kind: 'food', date, name: 'Food', facts: [food.protein === null ? null : `${formatNumber(food.protein)} g protein`, plural(food.foods, 'food')], value: `${formatNumber(food.kcal)} kcal`, to: `/app/dataroom/nutrition?day=${date}` });
  if (waterLitres !== null) entries.push({ id: `${date} water`, kind: 'water', date, name: 'Water', facts: [], value: `${formatNumber(waterLitres, 2)} L` });
  if (weightKg !== null) entries.push({ id: `${date} weight`, kind: 'body', date, name: 'Weight', facts: [], value: formatKg(weightKg), edit: { what: 'weight', date, value: weightKg } });
  if (sleepHours !== null) entries.push({ id: `${date} sleep`, kind: 'sleep', date, name: 'Sleep', facts: [], value: formatSleep(sleepHours), edit: { what: 'sleep', date, value: sleepHours } });
  if (checkin) entries.push({ id: `${date} measurements`, kind: 'body', date, name: 'Measurements', facts: [describeCheckin(checkin)], edit: { what: 'measurements', date } });
  return kind === 'all' ? entries : entries.filter(entry => entry.kind === kind);
}

/** A day or a record in one line: what it was about, then a few quiet facts. */
export interface Line { name: string; facts: (string | null)[] }

/** "Push A", "Push A twice", "Legs A, Arms" */
function nameSessions(sessions: Session[]): string {
  const times = new Map<string, number>();
  for (const { name } of sessions) times.set(name, (times.get(name) ?? 0) + 1);
  return [...times].map(([name, count]) => (count === 1 ? name : `${name} ${count === 2 ? 'twice' : `${count} times`}`)).join(', ');
}

/** What a closed day says about itself: its training, then food, weight, sleep and activity. */
export function dayLine(log: DayLog): Line {
  const { sessions, activities, food, waterLitres, weightKg, sleepHours, checkin } = log;
  if (!hasEntry(log)) return { name: '', facts: ['Nothing logged yet'] };
  const inState = (state: Session['state']) => sessions.filter(session => session.state === state);
  const done = inState('done'), empty = inState('empty');
  const name = done.length ? nameSessions(done) : empty.length ? `${nameSessions(empty)}, no sets` : sessions.length ? `${nameSessions(sessions)}, skipped` : '';
  const moves = activities.map(({ type, km, minutes }) => `${activityName(type)} ${km ? formatKm(km) : formatMinutes(minutes)}`);
  const facts = [
    food && `${formatNumber(food.kcal)} kcal eaten`,
    weightKg && formatKg(weightKg),
    sleepHours && `${formatSleep(sleepHours)} sleep`,
    capitalise([...moves, ...(checkin ? ['measurements'] : [])].join(', ')) || null,
  ];
  // Water is part of nearly every day, so it is only worth a word when it is all there is.
  return !name && facts.every(fact => fact === null) ? { name, facts: [`${formatNumber(waterLitres, 2)} L water`] } : { name, facts };
}

/** A record in a list of its own kind, where only workouts and activities still need their name. */
export function entryLine({ kind, name, facts, value }: Entry): Line {
  return kind === 'workouts' || kind === 'activity' ? { name, facts: [...facts, value ?? null] } : { name: value ?? name, facts };
}

/** "Today", "Thu, Dec 24" */
export const dayLabel = (date: string) => (date === localDateKey() ? 'Today' : format(parseDateKey(date), 'EEE, MMM d'));

/** "today", "on Thu, Dec 24", and with the year when it is another one */
export function onDay(date: string): string {
  const today = localDateKey();
  return date === today ? 'today' : `on ${date.slice(0, 4) === today.slice(0, 4) ? dayLabel(date) : formatFullDay(date)}`;
}

/** A weight outside of these is a typing mistake. The energy estimates ignore it, too. */
export const WEIGHT_KG = { min: 25, max: 350 };

/** A typed weight to the nearest 0.01 kg, or null when it cannot be one. */
export function readWeight(text: string): number | null {
  const kg = toHundredths(readNumber(text) ?? 0);
  return kg >= WEIGHT_KG.min && kg <= WEIGHT_KG.max ? kg : null;
}

/** Typed hours and minutes as hours to two decimals, or null unless they are above 0 and at most 24 hours. */
export function readSleep(hoursText: string, minutesText: string): number | null {
  const hours = readNumber(hoursText) ?? 0, minutes = readNumber(minutesText) ?? 0;
  const total = toHundredths(hours + minutes / 60);
  return hours >= 0 && minutes >= 0 && total > 0 && total <= 24 ? total : null;
}

/** Stored hours as the hours and minutes they were typed in. */
export function splitHours(value: number): { hours: number; minutes: number } {
  const minutes = Math.round(value * 60);
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}
