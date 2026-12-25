/** Correcting a logged activity: what was typed, what is wrong with it, and the time and energy that follow from it. */
import type { BodyTimeline, LoggedActivity } from '@/lib/avatar/timeline';
import { effectiveWeightAt, estimateActivity, type ActivityEstimate } from '@/lib/energyEngineV3';
import { readNumber } from '@/lib/physique';
import { describeSpeed, formatEstimate } from './activity';
import { formatMinutes, formatNumber } from './format';

export const ACTIVITY_KINDS = ['walking', 'running', 'cycling', 'boxing'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
/** How hard a boxing session was. */
export const INTENSITIES = ['technique', 'normal', 'conditioning', 'sparring'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export interface TypedActivity { kind: ActivityKind | null; km: string; minutes: string; intensity: Intensity }

export interface ActivityEntry {
  kind: ActivityKind;
  /** Null when it is not known, and always for boxing. */
  km: number | null;
  /** Null when only the distance is known. */
  minutes: number | null;
  intensity: Intensity;
}

/** The most one session can be. Above `kmh` on average, the distance or the time is wrong. */
const LIMITS = { walking: { km: 100, kmh: 9 }, running: { km: 100, kmh: 28 }, cycling: { km: 500, kmh: 55 } };
const NOUNS: Record<ActivityKind, string> = { walking: 'walk', running: 'run', cycling: 'ride', boxing: 'boxing session' };
const DAY_MINUTES = 24 * 60;

/** The typed activity, or what is wrong with it. `others` are the types already logged on the day, which holds one activity of each. */
export function readActivity({ kind, km: kmText, minutes: minutesText, intensity }: TypedActivity, others: string[] = []): ActivityEntry | { problem: string } {
  if (!kind) return { problem: 'Choose what it was.' };
  if (others.includes(kind)) return { problem: `This day already has a ${NOUNS[kind]}. Add this one to it, then remove this entry.` };
  const minutes = readNumber(minutesText), km = kind === 'boxing' ? null : readNumber(kmText);
  if (km === null && minutes === null) return { problem: kind === 'boxing' ? 'Enter the time.' : 'Enter a distance or a time.' };
  if ((km !== null && !(km > 0)) || (minutes !== null && !(minutes > 0))) return { problem: 'Enter numbers above 0.' };
  if (minutes > DAY_MINUTES) return { problem: `Enter at most ${formatNumber(DAY_MINUTES)} minutes, a whole day.` };
  if (kind !== 'boxing' && km !== null) {
    if (km > LIMITS[kind].km) return { problem: `Enter at most ${LIMITS[kind].km} km.` };
    const kmh = minutes ? km / minutes * 60 : 0;
    if (kmh > LIMITS[kind].kmh) return { problem: `That is ${formatNumber(Math.round(kmh))} km/h, too fast for a ${NOUNS[kind]}. Check the distance and the time.` };
  }
  return { kind, km, minutes, intensity };
}

/** Time and energy of an entry. A time that is not known is filled in at the usual pace of the person's other activities of the type. */
export function estimateEntry({ kind, km, minutes, intensity }: ActivityEntry, { days, activities, weighIns, weight }: BodyTimeline, { id, day }: LoggedActivity): ActivityEstimate {
  return estimateActivity({
    kind, date: days[day], distanceKm: km, durationMinutes: minutes, boxingIntensity: intensity,
    weight: effectiveWeightAt(weighIns.map(item => ({ date: days[item.day], kg: item.kg })), days[day], weight[day]),
    history: activities.filter(other => other.id !== id).map(other => ({ date: days[other.day], activityType: other.type, distanceKm: other.km, durationMinutes: other.minutes })),
  });
}

/** "17.6 km/h | about 525 kcal", or "about 24 min at your usual pace | about 70 kcal" when no time was entered. */
export function describeEstimate({ kind, km, minutes }: ActivityEntry, { durationMinutes, netKcal, paceSource }: ActivityEstimate): string {
  const pace = km && minutes ? describeSpeed(kind, km / minutes * 60)
    : minutes ? '' : `about ${formatMinutes(durationMinutes)} at ${paceSource === 'generic_fallback' ? 'a common' : 'your usual'} pace`;
  return [pace, formatEstimate(netKcal)].filter(Boolean).join(' | ');
}
