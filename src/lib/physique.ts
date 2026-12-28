/**
 * Tape readings are stored in centimetre columns, but the form also accepts whatever number is typed, so a check-in
 * can arrive in inches ("waist 34"). No adult measures that little in centimetres, which makes such rows safe to spot.
 */
export const TAPE_FIELDS = [
  'waist_cm', 'chest_cm', 'upper_arm_left_cm', 'upper_arm_right_cm', 'forearm_left_cm', 'forearm_right_cm',
  'thigh_left_cm', 'thigh_right_cm', 'calf_left_cm', 'calf_right_cm', 'neck_cm', 'wrist_cm',
] as const;
export type TapeField = (typeof TAPE_FIELDS)[number];

/** Below these an adult reading in cm is not plausible. */
const SMALLEST_CM: Record<TapeField, number> = {
  waist_cm: 50, chest_cm: 60, upper_arm_left_cm: 20, upper_arm_right_cm: 20, forearm_left_cm: 18, forearm_right_cm: 18,
  thigh_left_cm: 35, thigh_right_cm: 35, calf_left_cm: 25, calf_right_cm: 25, neck_cm: 25, wrist_cm: 11,
};

/** Above these an adult reading in cm is not plausible either, so the unit or the number is wrong. */
const LARGEST_CM: Record<TapeField, number> = {
  waist_cm: 200, chest_cm: 200, upper_arm_left_cm: 70, upper_arm_right_cm: 70, forearm_left_cm: 55, forearm_right_cm: 55,
  thigh_left_cm: 110, thigh_right_cm: 110, calf_left_cm: 70, calf_right_cm: 70, neck_cm: 70, wrist_cm: 30,
};

export const CM_PER_INCH = 2.54;
export type TapeUnit = 'cm' | 'in';

export type TapeReadings = Partial<Record<TapeField, number | null>>;

/** True when every reading in the check-in is too small for centimetres. */
export function looksLikeInches(readings: TapeReadings): boolean {
  const given = TAPE_FIELDS.filter(field => Number(readings[field]) > 0);
  return given.length > 0 && given.every(field => Number(readings[field]) < SMALLEST_CM[field]);
}

/** The check-in in centimetres. Stored rows are left alone; only what the app shows and calculates with changes. */
export function toCentimetres<T extends TapeReadings>(checkin: T): T & { convertedFromInches: boolean } {
  if (!looksLikeInches(checkin)) return { ...checkin, convertedFromInches: false };
  const converted = { ...checkin, convertedFromInches: true };
  for (const field of TAPE_FIELDS) {
    if (Number(checkin[field]) > 0) converted[field] = Math.round(Number(checkin[field]) * CM_PER_INCH * 10) / 10;
  }
  return converted;
}

/** What was typed into a number field: null when it was left empty, NaN when it is not a number. Accepts a decimal comma. */
export function readNumber(text: string): number | null {
  const typed = text.trim().replace(',', '.');
  return typed === '' ? null : Number(typed);
}

/** A tape size typed in either unit, in centimetres, or what is wrong with it. */
export function readTape(field: TapeField, text: string, unit: TapeUnit): { cm: number | null; problem?: 'not a number' | 'too small' | 'too large' } {
  const typed = readNumber(text);
  if (typed === null) return { cm: null };
  if (!Number.isFinite(typed)) return { cm: null, problem: 'not a number' };
  const cm = unit === 'in' ? Math.round(typed * CM_PER_INCH * 10) / 10 : typed;
  if (cm < SMALLEST_CM[field]) return { cm: null, problem: 'too small' };
  if (cm > LARGEST_CM[field]) return { cm: null, problem: 'too large' };
  return { cm };
}
