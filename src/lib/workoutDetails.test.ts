import { describe, expect, it } from 'vitest';
import { changedDetails, problemWithDetails, readDetails } from './workoutDetails';

const local = (day: string, time: string) => new Date(`${day}T${time}`).toISOString();
const workout = { date: '2030-05-04', day_name: 'Push', started_at: local('2030-05-04', '18:10:25'), workout_duration_minutes: 60, explicit_pause_seconds: 120 };

describe('correcting a workout', () => {
  it('writes nothing when nothing was changed', () => {
    expect(changedDetails(workout, readDetails(workout))).toEqual({});
    expect(changedDetails(workout, { ...readDetails(workout), name: ' Push ' })).toEqual({});
  });
  it('renames without touching the times', () => {
    expect(changedDetails(workout, { ...readDetails(workout), name: 'Chest and shoulders ' })).toEqual({ day_name: 'Chest and shoulders' });
  });
  it('moves the finish with the length, pauses included, and keeps the exact start', () => {
    expect(changedDetails(workout, { ...readDetails(workout), minutes: '72' })).toEqual({ workout_duration_minutes: 72, completed_at: local('2030-05-04', '19:24:25') });
  });
  it('moves the finish with the start', () => {
    expect(changedDetails(workout, { ...readDetails(workout), start: '11:30' })).toEqual({ started_at: local('2030-05-04', '11:30:00'), completed_at: local('2030-05-04', '12:32:00') });
  });
  it('keeps the day a workout really started on', () => {
    const late = { ...workout, started_at: local('2030-05-05', '00:20:00') };
    expect(changedDetails(late, { ...readDetails(late), start: '00:40' }).started_at).toBe(local('2030-05-05', '00:40:00'));
  });
  it('fills in times that were never logged', () => {
    const bare = { ...workout, started_at: null, workout_duration_minutes: null, explicit_pause_seconds: null };
    expect(readDetails(bare)).toEqual({ name: 'Push', start: '', minutes: '' });
    expect(changedDetails(bare, { name: 'Push', start: '', minutes: '45' })).toEqual({ workout_duration_minutes: 45 });
    expect(changedDetails(bare, { name: 'Push', start: '07:00', minutes: '45' })).toEqual({ started_at: local('2030-05-04', '07:00:00'), workout_duration_minutes: 45, completed_at: local('2030-05-04', '07:45:00') });
  });
});

describe('checking what was typed', () => {
  const before = readDetails(workout);
  it('needs a name, a possible length and whatever was known before', () => {
    expect(problemWithDetails(before, before)).toBeNull();
    expect(problemWithDetails({ ...before, name: ' ' }, before)?.field).toBe('name');
    expect(problemWithDetails({ ...before, start: '' }, before)?.field).toBe('start');
    for (const minutes of ['', '0', '601', 'an hour']) expect(problemWithDetails({ ...before, minutes }, before)?.field).toBe('minutes');
  });
  it('lets times stay empty that were never logged', () => {
    const bare = { name: 'Push', start: '', minutes: '' };
    expect(problemWithDetails(bare, bare)).toBeNull();
  });
});
