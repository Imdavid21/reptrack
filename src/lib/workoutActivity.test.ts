import { describe, it, expect, vi } from 'vitest';
import { saveWorkoutActivity, validWorkoutMinutes } from './workoutActivity';

describe('workout activity identity', () => {
  it('updates the same activity ID when the workout date changes', async () => {
    const update = vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) }));
    const insert = vi.fn();
    const lookup: any = { eq: vi.fn(() => lookup), maybeSingle: vi.fn(async () => ({ data: { id: 'original-burn' }, error: null })) };
    const db = { from: vi.fn(() => ({ select: () => lookup, update, insert })) };
    const payload = { user_id: 'owner', source: 'workout', activity_type: 'workout:c7461d8e-fd48-46e5-a1a4-91b6ee0c7dbe', date: '2026-10-08', duration_minutes: 50, calories: 271 };
    await saveWorkoutActivity(db, payload);
    expect(update).toHaveBeenCalledWith(payload);
    expect(update.mock.results[0].value.eq).toHaveBeenCalledWith('id', 'original-burn');
    expect(insert).not.toHaveBeenCalled();
  });
  it('stores whole calories and minutes, which is all the table accepts', async () => {
    const insert = vi.fn(async () => ({ error: null }));
    const lookup: any = { eq: vi.fn(() => lookup), maybeSingle: vi.fn(async () => ({ data: null, error: null })) };
    const db = { from: vi.fn(() => ({ select: () => lookup, insert })) };
    await saveWorkoutActivity(db, { user_id: 'owner', activity_type: 'workout:a', duration_minutes: 61.4, calories: 412.6 });
    expect(insert).toHaveBeenCalledWith({ user_id: 'owner', activity_type: 'workout:a', duration_minutes: 61, calories: 413 });
  });
  it('rejects nonfinite and excessive durations', () => {
    expect(validWorkoutMinutes(Infinity)).toBe(0);
    expect(validWorkoutMinutes(5736)).toBe(0);
    expect(validWorkoutMinutes(50)).toBe(50);
  });
});