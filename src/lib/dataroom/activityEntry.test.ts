import { describe, expect, it } from 'vitest';
import { buildBodyTimeline } from '@/lib/avatar/timeline';
import { describeEstimate, estimateEntry, readActivity, type ActivityEntry, type TypedActivity } from './activityEntry';

const type = (typed: Partial<TypedActivity>, others?: string[]) => readActivity({ kind: 'walking', km: '', minutes: '', intensity: 'normal', ...typed }, others);

describe('reading a typed activity', () => {
  it('needs a distance or a time, and takes both with a decimal comma', () => {
    expect(type({ km: '4,5', minutes: '50' })).toEqual({ kind: 'walking', km: 4.5, minutes: 50, intensity: 'normal' });
    expect(type({ km: '4' })).toMatchObject({ km: 4, minutes: null });
    expect(type({ minutes: '40' })).toMatchObject({ km: null, minutes: 40 });
    expect(type({})).toEqual({ problem: 'Enter a distance or a time.' });
  });

  it('asks for the time of a boxing session and ignores a distance left over from another type', () => {
    expect(type({ kind: 'boxing', km: '4', minutes: '45', intensity: 'sparring' })).toEqual({ kind: 'boxing', km: null, minutes: 45, intensity: 'sparring' });
    expect(type({ kind: 'boxing', km: '4' })).toEqual({ problem: 'Enter the time.' });
  });

  it('refuses what cannot be true', () => {
    expect(type({ km: '-3' })).toEqual({ problem: 'Enter numbers above 0.' });
    expect(type({ km: '0', minutes: '20' })).toEqual({ problem: 'Enter numbers above 0.' });
    expect(type({ km: 'five' })).toEqual({ problem: 'Enter numbers above 0.' });
    expect(type({ minutes: '1441' })).toEqual({ problem: 'Enter at most 1,440 minutes, a whole day.' });
    expect(type({ kind: 'running', km: '101' })).toEqual({ problem: 'Enter at most 100 km.' });
    expect(type({ km: '20', minutes: '12' })).toEqual({ problem: 'That is 100 km/h, too fast for a walk. Check the distance and the time.' });
    expect(type({ kind: 'cycling', km: '20', minutes: '40' })).toMatchObject({ km: 20 });
  });

  it('knows that a day holds one activity of each type', () => {
    expect(type({ km: '4' }, ['cycling'])).toMatchObject({ km: 4 });
    expect(type({ kind: 'cycling', km: '4' }, ['cycling'])).toEqual({ problem: 'This day already has a ride. Add this one to it, then remove this entry.' });
  });

  it('does not guess the type of an activity it does not know', () => {
    expect(type({ kind: null, minutes: '40' })).toEqual({ problem: 'Choose what it was.' });
  });
});

describe('estimate for a corrected activity', () => {
  const walk = (date: string, km: number, minutes: number) => ({ id: `walk ${date}`, date, type: 'walking', km, minutes, calories: 100 });
  const weighIn = (date: string) => ({ date, bodyweight: 80, sleepHours: null, extras: 0 });
  const timeline = buildBodyTimeline({
    today: '2030-01-20', heightCm: 175, startWeightKg: 90,
    metrics: [weighIn('2030-01-01'), weighIn('2030-01-10')], checkins: [], sets: [], workouts: [], meals: [], water: [],
    activities: [walk('2030-01-02', 5, 50), walk('2030-01-04', 3, 30), walk('2030-01-10', 4, 80)],
  });
  const edited = timeline.activities[2];
  const estimate = (entry: Partial<ActivityEntry>) => {
    const full: ActivityEntry = { kind: 'walking', km: null, minutes: null, intensity: 'normal', ...entry };
    return { ...estimateEntry(full, timeline, edited), text: describeEstimate(full, estimateEntry(full, timeline, edited)) };
  };

  it('fills in a missing time at the pace of the other walks, not at that of the entry itself', () => {
    expect(estimate({ km: 6 })).toMatchObject({ durationMinutes: 60, paceSource: 'personal_recent' });
    expect(estimate({ km: 6 }).text).toMatch(/^about 1 h at your usual pace \| about \d+ kcal$/);
    expect(estimate({ kind: 'cycling', km: 20 }).text).toMatch(/^about 1 h at a common pace \| about \d+ kcal$/);
  });

  it('keeps an entered time, uses the weight of that day and says how fast it was', () => {
    expect(estimate({ km: 6, minutes: 72 })).toMatchObject({ durationMinutes: 72, paceSource: 'actual_timing', effectiveWeightKg: 80 });
    expect(estimate({ km: 6, minutes: 72 }).text).toMatch(/^5\.0 km\/h \| about \d+ kcal$/);
    expect(estimate({ minutes: 72 }).text).toMatch(/^about \d+ kcal$/);
  });

  it('burns more in a harder boxing session', () => {
    const boxing = (intensity: ActivityEntry['intensity']) => estimate({ kind: 'boxing', minutes: 40, intensity }).netKcal;
    expect(boxing('technique')).toBeLessThan(boxing('normal'));
    expect(boxing('normal')).toBeLessThan(boxing('sparring'));
  });
});
