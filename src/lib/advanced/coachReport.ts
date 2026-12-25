/**
 * The coach report: what was logged in the last days, as data and as text. Other tools read both files, so field names,
 * headings and the words for a status stay as they are.
 */
import { subDays } from 'date-fns';
import type { AdvancedSettings, GymProfile, TrainingBlock, TrainingExperiment } from '@/hooks/useAdvancedMode';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { phaseOf, type Period } from '@/lib/dataroom/periods';
import { daysWith, domainPerDay, nutrientPerDay, sumIn, type Span } from '@/lib/dataroom/ranges';
import { weightChange, weightOutlook } from '@/lib/dataroom/weight';
import { localDateKey, parseDateKey } from '@/lib/dateKey';
import { progressionAutopilot, weakPointRadar } from './engine';

export interface CoachReportInput {
  timeline: BodyTimeline;
  /** Days covered, today included. */
  days: number;
  settings: AdvancedSettings;
  blocks: TrainingBlock[];
  experiments: TrainingExperiment[];
  gyms: GymProfile[];
}

function round(value: number, digits: number): number;
function round(value: number | null, digits: number): number | null;
function round(value: number | null, digits: number) {
  return value === null ? null : Number(value.toFixed(digits));
}

const DESIRED_KG_PER_WEEK = -0.5;
/** Fewer weigh-ins than this say nothing about a trend. */
const ENOUGH_WEIGH_INS = 4;

function bodyweight(timeline: BodyTimeline, days: number, { from, to }: Span) {
  const samples = timeline.weighIns.filter(({ day }) => day >= from && day <= to).length;
  const latest = timeline.weighIns.length ? round(timeline.weight[to], 2) : null;
  const target = timeline.goal?.weightKg ?? null;
  const weeklyRate = samples >= ENOUGH_WEIGH_INS ? round(weightChange(timeline, days)?.perWeek ?? null, 2) : null;
  const outlook = latest === null || target === null || weeklyRate === null ? null : weightOutlook(latest, target, weeklyRate);
  const weeks = outlook?.state === 'toward' ? round(outlook.weeks, 1) : outlook?.state === 'reached' ? 0 : null;
  const status = !outlook || outlook.state === 'steady' ? 'insufficient' : outlook.state === 'away' ? 'off_course' : outlook.state === 'reached' ? 'reached' : outlook.weeks > 52 ? 'long' : 'on_course';
  const band = weeklyRate === null ? 'learning' : weeklyRate > 0.1 ? 'gaining' : weeklyRate < DESIRED_KG_PER_WEEK * 1.5 ? 'fast' : weeklyRate > DESIRED_KG_PER_WEEK * 0.5 ? 'slow' : 'on_track';
  return { latest, weeklyRate, samples, target, weeks, status, desiredWeeklyRate: DESIRED_KG_PER_WEEK, band };
}

/** Average night over the last seven days and the seven before, whatever the days of the report. */
function recovery(timeline: BodyTimeline) {
  const last = timeline.days.length - 1;
  const week = { from: Math.max(0, last - 6), to: last };
  const current = domainPerDay(timeline, 'sleep', week);
  const previous = domainPerDay(timeline, 'sleep', { from: Math.max(0, last - 13), to: last - 7 });
  return {
    current: round(current, 1), previous: round(previous, 1), delta: current === null || previous === null ? null : round(current - previous, 1),
    nights: daysWith(timeline.domains.sleep.counts, week),
  };
}

export function coachReport({ timeline, days, settings, blocks, experiments, gyms }: CoachReportInput) {
  const to = timeline.days.length - 1, end = timeline.days[to];
  const span = { from: Math.max(0, to - days + 1), to };
  const isInside = ({ day }: { day: number }) => day >= span.from;
  const isRunning = (period: Period) => phaseOf(period, end) === 'running';
  const setsOf = (lifts: BodyTimeline['lifts']) => lifts.flatMap(({ exercise, sets }) => sets.filter(isInside).map(({ day, weight, reps }) => ({ exercise, date: timeline.days[day], weight, reps })));
  const sets = setsOf(timeline.lifts);
  const { food, activity } = timeline.domains;
  return {
    generated_at: new Date().toISOString(),
    range: { days, start: localDateKey(subDays(parseDateKey(end), days - 1)), end },
    advanced: {
      specialization: settings.specializationMuscles,
      session_volume_modifier: settings.sessionVolumeModifier,
      active_block: blocks.find(isRunning) ?? null,
      active_experiments: experiments.filter(isRunning),
      gyms,
    },
    bodyweight: bodyweight(timeline, days, span),
    recovery: recovery(timeline),
    training: {
      workouts: timeline.workouts.filter(isInside).length,
      sets: sets.length,
      // More seconds or less help are no load, so holds and assisted lifts cannot be judged by one.
      progression: progressionAutopilot(setsOf(timeline.lifts.filter(({ kind }) => kind !== 'timed' && kind !== 'assisted'))),
      set_exposure: weakPointRadar(sets, settings.specializationMuscles),
    },
    nutrition: {
      logged_days: daysWith(food.counts, span),
      average_calories_per_logged_day: round(domainPerDay(timeline, 'food', span), 0),
      average_protein_g_per_logged_day: round(nutrientPerDay(timeline, 'protein', span).value, 0),
      completeness_known: false,
    },
    activity: { entries: sumIn(activity.counts, span), duration_minutes: round(sumIn(activity.amounts, span), 0) },
    evidence_rules: {
      nutrition_completeness_is_unknown: true,
      set_exposure_is_not_a_hypertrophy_score: true,
      estimated_progression_uses_logged_load_and_reps: true,
    },
  };
}

export type CoachReport = ReturnType<typeof coachReport>;

export function coachReportText({ range, advanced, bodyweight: weight, recovery: sleep, training, nutrition }: CoachReport): string {
  const progressing = training.progression.filter(lift => lift.state === 'progressing');
  const regressed = training.progression.filter(lift => lift.state === 'regressed');
  const liftLine = (arrow: string) => ({ exercise, latestWeight, latestReps, changePct }: CoachReport['training']['progression'][number]) =>
    `- ${arrow} ${exercise}: ${latestWeight} kg × ${latestReps}${changePct === null ? '' : ` (${changePct > 0 ? '+' : ''}${changePct}%)`}`;
  const known = (value: number | null, unit: string, otherwise = 'not available') => (value === null ? otherwise : `${value} ${unit}`);
  const block = advanced.active_block;
  return [
    '# RepTrack Coach Report',
    '',
    `Range: ${range.start} to ${range.end}`,
    '',
    '## Training',
    `- Workouts: ${training.workouts}`,
    `- Working sets: ${training.sets}`,
    `- Progressing: ${progressing.length}`,
    `- Regressed: ${regressed.length}`,
    ...progressing.slice(0, 10).map(liftLine('↑')),
    ...regressed.slice(0, 10).map(liftLine('↓')),
    '',
    '## Bodyweight',
    `- 7D trend: ${known(weight.latest, 'kg')}`,
    `- Observed rate: ${known(weight.weeklyRate, 'kg/week')}`,
    `- Goal: ${known(weight.target, 'kg', 'not set')}`,
    `- Runway: ${known(weight.weeks, 'weeks', weight.status)}`,
    '',
    '## Recovery',
    `- 7D sleep: ${known(sleep.current, 'h')}`,
    `- Previous 7D: ${known(sleep.previous, 'h')}`,
    '',
    '## Nutrition logs',
    `- Logged days: ${nutrition.logged_days}`,
    `- Avg calories / logged day: ${nutrition.average_calories_per_logged_day ?? '—'}`,
    `- Avg protein / logged day: ${known(nutrition.average_protein_g_per_logged_day, 'g', '—')}`,
    '- Completeness: unknown',
    '',
    '## Advanced',
    `- Block: ${block ? `${block.name}${block.focus ? ` · ${block.focus}` : ''}` : 'none'}`,
    `- Specialization: ${advanced.specialization.join(', ') || 'none'}`,
    `- Active experiments: ${advanced.active_experiments.map(experiment => experiment.name).join(', ') || 'none'}`,
    '',
    'Use the attached JSON for complete machine-readable evidence.',
  ].join('\n');
}
