import { PPL_PROGRAM, type PrescriptionExercise, type SessionKey } from './adaptivePpl';
import { getCanonicalName } from './exerciseMatching';

/** The lifting rotation in training order (the conditioning slot is not a lifting day). */
export const LIFTING_ORDER: SessionKey[] = ['boxer_push', 'boxer_pull', 'boxer_legs', 'boxer_upper', 'boxer_arms'];
export const WEEK_SCHEDULE = [
  { day: 'Mon', label: 'Push', key: 'boxer_push' },
  { day: 'Tue', label: 'Pull', key: 'boxer_pull' },
  { day: 'Wed', label: 'Legs & Core', key: 'boxer_legs' },
  { day: 'Thu', label: 'Upper Volume', key: 'boxer_upper' },
  { day: 'Fri', label: 'Shoulders, Arms & Core', key: 'boxer_arms' },
  { day: 'Sat', label: 'Boxing & Skipping', key: 'recovery' },
  { day: 'Sun', label: 'Rest', key: null },
] as const;

export const PHASES = [
  { weeks: 'Weeks 1–4', name: 'Base', detail: 'Start at the loads shown and stop every set with 1–2 reps in reserve. Add reps before weight. Week 4 is a deload: drop one set from every exercise.' },
  { weeks: 'Weeks 5–8', name: 'Build', detail: 'Add load wherever every set reached the top of the range. Reassess at week 8: if bodyweight is not trending toward 66.5 kg, cut 100 kcal rather than add cardio. Week 8 is a deload.' },
  { weeks: 'Weeks 9–12', name: 'Sharpen', detail: 'Chase the milestone lifts and keep protein at 180 g. Deload in week 12, then retest the milestone lifts and reassess bodyweight, waist and the target.' },
] as const;

export interface HistorySet { name: string; weight: number; reps: number; date: string }

export interface Baseline {
  /** Suggested starting load in kg (added load for bodyweight movements); null when there is no usable history. */
  startKg: number | null;
  basis: 'history' | 'bodyweight' | 'none';
  last: { weight: number; reps: number; date: string } | null;
  note: string;
}

const BODYWEIGHT_MOVES: Record<string, string[]> = {
  'weighted pull-ups': ['pull-ups'],
  'weighted dips': ['dips', 'tricep dips', 'chest-biased dips'],
};
/** Take only part of the estimated gain when moving a bodyweight movement onto a belt. */
const BODYWEIGHT_CAUTION = 0.85;
const RECENT_DAYS = 120;
const MAX_REPS_FOR_ESTIMATE = 12;
const HIGH_REP_RANGE_MAX = 15;

const canon = (name: string) => getCanonicalName(name).toLowerCase();

export function parseRepRange(reps: string): { min: number; max: number } | null {
  if (/sec|min/i.test(reps)) return null;
  const match = reps.match(/^(\d+)(?:-(\d+))?/);
  if (!match) return null;
  const min = Number(match[1]);
  return { min, max: match[2] ? Number(match[2]) : min };
}
export const epley = (weight: number, reps: number) => weight * (1 + reps / 30);
export const loadForReps = (oneRepMax: number, reps: number, repsInReserve: number) => oneRepMax / (1 + (reps + repsInReserve) / 30);
export function rirNumber(rir?: string): number {
  if (!rir) return 2;
  const numbers = rir.match(/\d+/g)?.map(Number) ?? [2];
  return Math.max(...numbers);
}
export function floorLoad(kg: number, name: string): number {
  const step = /(dumbbell|lateral raise)/i.test(name) ? 1 : 2.5;
  return Math.max(0, Math.floor(kg / step) * step);
}
const dayDiff = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;

function lastSession(rows: HistorySet[]): Baseline['last'] {
  if (!rows.length) return null;
  const date = rows.reduce((latest, row) => (row.date > latest ? row.date : latest), rows[0].date);
  const heaviest = rows.filter(row => row.date === date).sort((a, b) => b.weight - a.weight || b.reps - a.reps)[0];
  return { weight: heaviest.weight, reps: heaviest.reps, date };
}

/** Work out a starting load for one prescribed exercise from the user's own logged sets. */
export function baselineFor(exercise: PrescriptionExercise, history: HistorySet[], bodyweightKg: number | null, today: string): Baseline {
  const range = parseRepRange(exercise.reps);
  const name = canon(exercise.name);
  const proxies = BODYWEIGHT_MOVES[name];
  const names = new Set([name, ...(proxies ?? [])]);
  const all = history.filter(row => names.has(canon(row.name)) && row.reps > 0);
  const recent = all.filter(row => dayDiff(row.date, today) <= RECENT_DAYS);
  const rows = recent.length ? recent : all;
  const last = lastSession(rows);
  const stale = !recent.length && all.length > 0;
  if (!range || !rows.length) {
    return { startKg: null, basis: 'none', last, note: range ? 'No history yet. Start light and stop 2 reps short of failure.' : 'Timed work. Progress the time.' };
  }
  const rir = rirNumber(exercise.rir);
  const staleNote = stale ? ' Older data, so check it feels right.' : '';
  if (proxies) {
    if (!bodyweightKg) return { startKg: null, basis: 'none', last, note: 'Log your bodyweight to size the belt load.' };
    const best = Math.max(...rows.map(row => epley(bodyweightKg + (row.weight || 0), Math.min(row.reps, 15))));
    const added = (loadForReps(best, range.max, rir) - bodyweightKg) * BODYWEIGHT_CAUTION;
    const startKg = added > 0 ? floorLoad(added, exercise.name) : 0;
    return { startKg, basis: 'bodyweight', last, note: `From your bodyweight reps. Start with +${startKg} kg and add load once every set reaches ${range.max}.${staleNote}` };
  }
  const weighted = rows.filter(row => row.weight > 0);
  if (!weighted.length) return { startKg: null, basis: 'none', last, note: 'Bodyweight only so far. Add reps first.' };
  if (range.max > HIGH_REP_RANGE_MAX && last) {
    // Isolation work in high-rep ranges: repeat the heaviest load from the latest session that reached the bottom of the range.
    const qualifying = weighted.filter(row => row.date === last.date && row.reps >= range.min);
    const pool = qualifying.length ? qualifying : weighted.filter(row => row.date === last.date);
    if (pool.length) {
      const startKg = Math.max(...pool.map(row => row.weight));
      return { startKg, basis: 'history', last, note: `Repeat last session's load and aim for ${range.max} reps before adding weight.${staleNote}` };
    }
  }
  const preferred = weighted.filter(row => row.reps <= MAX_REPS_FOR_ESTIMATE);
  const best = Math.max(...(preferred.length ? preferred : weighted).map(row => epley(row.weight, Math.min(row.reps, MAX_REPS_FOR_ESTIMATE))));
  const startKg = floorLoad(loadForReps(best, range.max, rir), exercise.name);
  return { startKg, basis: 'history', last, note: `Aim for ${range.max} reps at this load, then add weight.${staleNote}` };
}

const GROUPS: Array<[string, RegExp]> = [
  ['Chest', /chest/i], ['Back', /\b(lat|lats|back|mid back)\b/i], ['Shoulders', /(delt|shoulder)/i],
  ['Biceps', /biceps/i], ['Triceps', /triceps/i], ['Forearms', /forearm/i], ['Traps', /traps/i],
  ['Quads', /quad/i], ['Hamstrings & glutes', /(hamstring|glute)/i], ['Calves', /calves/i], ['Core & obliques', /(oblique|core)/i],
];
const WORKING = new Set(['primary', 'compound', 'specialization', 'accessory', 'core']);

export function musclesOf(exercise: PrescriptionExercise): string[] {
  const text = `${exercise.focus ?? ''} ${exercise.phase === 'core' ? 'core' : ''}`;
  const hits = GROUPS.filter(([, pattern]) => pattern.test(text)).map(([group]) => group);
  return hits.length ? hits : ['Other'];
}

/** Hard sets per muscle group across the five lifting days (the first group an exercise lists gets the set). */
export function weeklySets(): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const key of LIFTING_ORDER) {
    for (const exercise of PPL_PROGRAM[key].exercises) {
      if (!WORKING.has(exercise.phase)) continue;
      const [group] = musclesOf(exercise);
      totals[group] = (totals[group] ?? 0) + exercise.sets;
    }
  }
  return totals;
}

/** A realistic 12-week target during a deficit: roughly +10% on the starting load, at least one step. */
export function milestoneTarget(startKg: number | null, name: string): number | null {
  if (startKg == null) return null;
  const step = /(dumbbell|lateral raise)/i.test(name) ? 1 : 2.5;
  return Math.max(startKg + step, Math.round((startKg * 1.1) / step) * step);
}

export const MILESTONE_LIFTS = ['Weighted Pull-ups', 'Weighted Dips', 'Incline Dumbbell Press', 'Barbell Row', 'Overhead Press'] as const;
