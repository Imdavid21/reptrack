import { describe, expect, it } from 'vitest';
import { looksLikeInches, readTape, toCentimetres } from './physique';

describe('tape readings', () => {
  it('leaves centimetre check-ins alone', () => {
    const checkin = { waist_cm: 82, chest_cm: 101, upper_arm_left_cm: 34 };
    expect(toCentimetres(checkin)).toEqual({ ...checkin, convertedFromInches: false });
  });

  it('converts a check-in typed in inches', () => {
    expect(toCentimetres({ waist_cm: 33, chest_cm: 40, upper_arm_left_cm: 13.5, calf_left_cm: null })).toEqual({
      waist_cm: 83.8, chest_cm: 101.6, upper_arm_left_cm: 34.3, calf_left_cm: null, convertedFromInches: true,
    });
  });

  it('does not touch a check-in that mixes a plausible and an implausible reading', () => {
    expect(looksLikeInches({ waist_cm: 82, upper_arm_left_cm: 14 })).toBe(false);
  });

  it('treats empty and zero readings as not measured', () => {
    expect(looksLikeInches({ waist_cm: null, chest_cm: 0 })).toBe(false);
  });

  it('recognises inches from limbs alone', () => {
    expect(looksLikeInches({ calf_left_cm: 15, calf_right_cm: 15 })).toBe(true);
    expect(looksLikeInches({ calf_left_cm: 37 })).toBe(false);
  });
});

describe('typing a tape size', () => {
  it('reads both units and a decimal comma', () => {
    expect(readTape('waist_cm', ' 82,5 ', 'cm')).toEqual({ cm: 82.5 });
    expect(readTape('waist_cm', '32.5', 'in')).toEqual({ cm: 82.6 });
    expect(readTape('waist_cm', '  ', 'cm')).toEqual({ cm: null });
  });

  it('says what is wrong instead of saving it', () => {
    expect(readTape('waist_cm', '33', 'cm').problem).toBe('too small');
    expect(readTape('waist_cm', '82', 'in').problem).toBe('too large');
    expect(readTape('chest_cm', '0', 'cm').problem).toBe('too small');
    expect(readTape('chest_cm', '100cm', 'cm').problem).toBe('not a number');
  });
});
