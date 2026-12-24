/**
 * Tape readings are stored in centimetre columns, but the form also accepts whatever number is typed, so a check-in
 * can arrive in inches ("waist 34"). No adult measures that little in centimetres, which makes such rows safe to spot.
 */
const TAPE_FIELDS = ['waist_cm', 'chest_cm', 'upper_arm_left_cm', 'upper_arm_right_cm', 'calf_left_cm', 'calf_right_cm'] as const;
type TapeField = (typeof TAPE_FIELDS)[number];

/** Below these an adult reading in cm is not plausible. */
const SMALLEST_CM: Record<TapeField, number> = {
  waist_cm: 50, chest_cm: 60, upper_arm_left_cm: 20, upper_arm_right_cm: 20, calf_left_cm: 25, calf_right_cm: 25,
};

export const CM_PER_INCH = 2.54;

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
